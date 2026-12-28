import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Info, Mail, MailOpen, MessageSquare, Search, Shield } from 'lucide-react';
import { hasInteractiveA2uiControls, parseA2uiSurface, validateA2uiSubmission } from '../lib/a2ui.mjs';
import { resolveRequestDisplay } from '../lib/request-display.mjs';
import { A2uiSurface } from './a2ui/surface.jsx';
import { Button } from './components/ui/button.jsx';
import { Checkbox } from './components/ui/checkbox.jsx';
import { Field, FieldDescription, FieldError, FieldLabel } from './components/ui/field.jsx';
import { Input } from './components/ui/input.jsx';
import { Notice as UiNotice } from './components/ui/notice.jsx';
import { RadioGroup, RadioGroupItem } from './components/ui/radio-group.jsx';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from './components/ui/select.jsx';
import { Spinner } from './components/ui/spinner.jsx';
import { Tabs, TabsList, TabsTrigger } from './components/ui/tabs.jsx';
import { Textarea } from './components/ui/textarea.jsx';
import { Toolbar, ToolbarButton } from './components/ui/toolbar.jsx';
import { cn } from './lib/utils.js';
import { authorityKey, lifecycleBlocker, requestKey } from './use-canvas-data.js';

export function Notice({ title, children, intent = 'info', focusRef, ...props }) {
  return <UiNotice intent={intent} title={title} focusRef={focusRef}
    aria-label={focusRef ? 'Response status' : undefined} {...props}>{children}</UiNotice>;
}

export function SelectField({ label, value, options, onChange, disabled = false }) {
  const id = useId();
  const items = [{ value: null, label: 'Choose an option' }, ...options.map(([optionId, text]) => ({ value: optionId, label: text }))];
  return <Field disabled={disabled || undefined} data-disabled={disabled ? '' : undefined}>
    <FieldLabel id={`${id}-label`} htmlFor={`${id}-trigger`}>{label}</FieldLabel>
    <Select items={items} value={value || null} disabled={disabled}
      onValueChange={next => { if (next != null) onChange(next); }}>
      <SelectTrigger id={`${id}-trigger`} aria-labelledby={`${id}-label`} className="min-w-0 w-full">
        <SelectValue placeholder="Choose an option" />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {options.map(([optionId, text]) => <SelectItem key={optionId} value={optionId} label={text} data-option-value={optionId}>
            {text}
          </SelectItem>)}
        </SelectGroup>
      </SelectContent>
    </Select>
  </Field>;
}

const CLASSES = {
  onboarding: 'Getting started', fact: 'Clarification', preview: 'Design review',
  manual_observation: 'Host observation', permission: 'Permission', scope_choice: 'Scope choice',
};
const PHASES = {
  publishing: 'Checking the source', pending: 'Current request', responding: 'Responding',
  awaiting_acknowledgment: 'Awaiting acknowledgment', accepted: 'Accepted', applied: 'Applied',
  permission_acknowledged: 'Permission acknowledged',
  declined: 'Declined', deferred: 'Deferred', source_changed: 'Stale context',
  outside_input_available: 'Outside input received', cancelled: 'Cancelled',
  invalid_input: 'Response not accepted',
  unavailable: 'Unavailable', uncertain: 'Delivery uncertain', capture_intent: 'Capture requested',
  sending: 'Awaiting capture delivery', issued: 'Capture prepared',
};

export function matchesRequestScope(context, scope) {
  return Boolean(context && scope && scope.ideaPath === context.ideaPath
    && (scope.kind === 'idea' || (scope.kind === 'feature' && scope.specPath === context.specPath)));
}

// A contextual shortcut uses the admitted request, not task state or a preview
// path. Partial coverage elsewhere does not hide this owner's current request.
export function currentRequests(context, data) {
  const feed = data.needs;
  if (!context || ['stale', 'unavailable'].includes(context.coverage?.state)
    || !feed || data.issues.needs || feed.coverage.state === 'unavailable'
    || (data.index && data.index.workspaceId !== feed.workspaceId)) return [];
  return feed.requests.filter(record => record.phase === 'pending'
    && matchesRequestScope(context, record.request.scope));
}

// One eligibility rule for Overview, Context and the current preview form.
// The admitted provider request proves canonical artifact ownership; preview_path
// alone, a task mentioning design, and old approvals do not supply entry.
export function previewEligibility(context, data) {
  if (context?.status === 'resolved') {
    return { records: [], reason: 'This closed work item has no canonical design package. Viewing it does not reopen work.' };
  }
  if (!context || context.kind !== 'feature' || context.status !== 'defined' || !context.specPath) {
    return { records: [], reason: context?.status === 'draft'
      ? 'Define this draft explicitly before creating a canonical mock or review storage.'
      : 'Review requires a current, exactly owned definition. Its ownership is not established here.' };
  }
  if (['stale', 'unavailable'].includes(context.coverage?.state)) {
    return { records: [], reason: 'The exact context source is unavailable. Review needs current ownership.' };
  }
  const feed = data.needs;
  if (!feed || data.issues.needs || feed.coverage.state === 'unavailable' || !feed.review?.available
    || (data.index && data.index.workspaceId !== feed.workspaceId)) {
    return { records: [], reason: 'The current preview owner or Review capability is unavailable.' };
  }
  const records = feed.requests.filter(record => record.phase === 'pending'
    && record.request.class === 'preview' && record.request.scope.kind === 'feature'
    && record.request.scope.ideaPath === context.ideaPath && record.request.scope.specPath === context.specPath);
  return {
    records,
    reason: records.length ? null : feed.coverage.state === 'current'
      ? 'No current owner-qualified preview request is waiting for this record.'
      : 'Can’t confirm whether a preview request is waiting because part of the request feed could not be read.',
  };
}

export function scopeLabel(scope) {
  return scope.kind === 'session' ? 'This session · no canonical work item'
    : scope.kind === 'feature' ? scope.specPath : scope.ideaPath;
}

export function ScopeIdentity({ scope, title, browsingLabel }) {
  return <div className="flex flex-col gap-1 min-w-0">
    <span className="font-semibold">{title || scopeLabel(scope)}</span>
    {scope.kind !== 'session' && <span className="dude-code">
      {scope.ideaPath}{scope.kind === 'feature' ? `\n${scope.specPath}` : ''}
    </span>}
    {browsingLabel && <span className="dude-eyebrow">You are browsing {browsingLabel}.
      {' '}Your work selection stays separate from this scope.</span>}
  </div>;
}

function exceedsTextLimit(value, data) {
  return new TextEncoder().encode(value).length > data.needs.limits.textBytes;
}

// The Dude-owned session permission for a Settings import request, in its
// closed operation set (see importPermission). Other owners', scopes', and
// operations' permissions keep their ordinary semantics.
const IMPORT_OPERATIONS = ['import:file', 'import:directory'];
function actionKind(request) {
  if (request?.class !== 'permission' || request.owner !== 'dude' || request.scope?.kind !== 'session') return null;
  if (request.requestRef.startsWith('import:') && IMPORT_OPERATIONS.includes(request.fields?.operation)) return 'import';
  return null;
}

// An import permission is bound only while the provider's live import record
// names it: this exact receipt and permission handle in this provider generation.
function boundImport(record, data) {
  const feed = data.needs, request = record.request;
  return actionKind(request) === 'import' && Boolean(feed?.importRequests?.some(item =>
    request.requestRef === `import:${item.importReceipt}` && item.permissionRequest === record.requestHandle
    && item.receipt.owner === 'dude' && authorityKey(item.receipt) === authorityKey(feed)
    && request.source.kind === 'session' && request.source.revision === feed.providerGeneration));
}

// A canvas_response acknowledges the permission, not the separate
// import_result. Only Add/import establishes an applied import from that result.
function responsePhase(record, phase) {
  return phase === 'applied' && actionKind(record?.request) ? 'permission_acknowledged' : phase;
}

export function ResponseStatus({ record, attempt, capture = false, focusRef }) {
  const receipt = record?.receipt || attempt?.receipt;
  const acknowledgment = receipt?.acknowledgment;
  const prior = acknowledgment && !receipt.current;
  const phase = responsePhase(record, acknowledgment?.outcome || (record?.phase !== 'pending' ? record?.phase : null)
    || attempt?.phase || 'pending');
  const saved = capture && record?.saved && acknowledgment?.outcome === 'applied'
    && receipt.current && receipt.reread?.canonicalIdeaPath;
  const title = saved ? 'Saved' : prior ? `Previously recorded: ${PHASES[phase] || phase}`
    : PHASES[phase] || 'Capture status';
  const intent = prior ? 'warning' : ['applied', 'accepted'].includes(phase) ? 'success'
    : phase === 'invalid_input' ? 'error'
      : ['stale', 'source_changed', 'unavailable', 'uncertain', 'declined', 'cancelled'].includes(phase) ? 'warning' : 'info';
  const copy = {
    pending: 'The current owner is waiting for your response.',
    responding: 'Sending this response. Do not submit it again.',
    awaiting_acknowledgment: 'Sent. Waiting for the owner to accept and apply it.',
    accepted: 'The owner accepted this response. Application is not yet confirmed.',
    applied: 'The owner confirmed application and reread the source.',
    permission_acknowledged: 'The owner acknowledged this permission response. Check Add/import for the verified import result.',
    declined: 'The owner declined this response. A fresh request is needed before responding again.',
    deferred: record?.durable
      ? 'The owner recorded a source-backed deferral. It remains discoverable in the recorded context.'
      : 'This deferral is not confirmed as durable. Nothing was saved as a work item; the session request will not be restored after restart.',
    source_changed: 'The source changed. Your unsent text is retained, but this request cannot accept it.',
    outside_input_available: 'The owner must recognize the outside answer or publish a fresh request. Canvas has not applied it.',
    cancelled: 'The original invocation was cancelled. Your input is retained; it will not be resent.',
    invalid_input: 'The provider did not accept this response. Check the highlighted fields and try again; your draft stays here.',
    capture_intent: 'The selected intent was handed to brainstorm. This did not answer or grant permission for the original request.',
    unavailable: 'Current authority is unavailable. Your input is retained and will not be sent automatically.',
    uncertain: "Delivery couldn't be confirmed. Canvas will not resend it; check with Dude in chat before sending again.",
    sending: 'Sending. Nothing is confirmed as saved yet.',
    issued: 'Capture was prepared. Nothing has been sent or saved.',
  };
  const attemptMessage = !record || ['pending', 'publishing', attempt?.phase].includes(record.phase) ? attempt?.message : null;
  return <Notice title={title} intent={intent} focusRef={focusRef}>
    <div className="flex flex-col gap-1 min-w-0">
      <span>{saved ? 'Dude confirmed it and Canvas read the saved work item back.'
        : prior ? 'This is a recorded past outcome. Its source or provider is no longer current; that does not undo the earlier capture or application.'
          : attemptMessage || copy[phase] || 'Current owner confirmation is required.'}</span>
      {acknowledgment?.note && <p className="dude-prose">{acknowledgment.note}</p>}
      {receipt?.reread?.canonicalIdeaPath && <span className="dude-code">{receipt.reread.canonicalIdeaPath}</span>}
    </div>
  </Notice>;
}


/**
 * 067 base capture (FR-015): one description, Submit, Save, and Cancel. No
 * classification question of any kind. The literal text is sent unchanged;
 * Saved appears only after Dude confirms and Canvas reads the work item back.
 * An uncertain send is never repeated. Disabled actions name the first
 * applicable reason, in the shared fixed order.
 */
export function NewIdea({ value, onChange, onCancel, onInbox, data }) {
  const id = useId(), reasonId = useId();
  const [validation, setValidation] = useState('');
  const feed = data.needs, key = `${authorityKey(feed)}|capture|new`;
  const attempt = data.attempts[key];
  const candidate = feed?.captures.find(item => item.captureReceipt === attempt?.captureReceipt);
  const otherCapture = candidate?.intent !== null && candidate
    && (candidate.intent !== attempt?.intent || candidate.continuation !== attempt?.continuation);
  const capture = otherCapture ? null : candidate;
  const refusedBeforeSend = candidate?.phase === 'unavailable' && candidate.reason === 'idle_required';
  const locked = attempt && !attempt.retryable && !refusedBeforeSend
    && !(otherCapture && candidate.receipt.acknowledgment) && (!capture?.saved || value === attempt.intent);
  const ack = capture?.receipt.acknowledgment;
  const done = Boolean(locked && capture?.saved && ack?.outcome === 'applied' && capture.receipt.current
    && capture.receipt.reread?.canonicalIdeaPath);
  const unconfirmed = Boolean((locked && !done) || feed?.lifecycleActions?.some(item => ['sending', 'uncertain'].includes(item.phase))
    || feed?.captures.some(item => !item.receipt.acknowledgment && item.phase !== 'unavailable'
      && !(item.phase === 'issued' && item.captureReceipt === attempt?.captureReceipt && attempt.retryable)));
  const blocker = lifecycleBlocker(data, unconfirmed);
  const why = blocker ? `${blocker.text} Your draft stays here.` : value.trim() ? '' : 'Describe the work first.';
  const submit = continuation => {
    if (why) return;
    if (exceedsTextLimit(value, data)) {
      setValidation(`This is longer than the ${feed.limits.textBytes.toLocaleString()}-byte limit. Shorten it before sending; nothing was cut or sent.`);
      return;
    }
    setValidation('');
    void data.capture(value, continuation);
  };
  const phase = ack?.outcome || attempt?.phase;
  return <div className="dude-measure" data-base-capture="">
    <Field invalid={Boolean(validation) || undefined} data-invalid={validation ? '' : undefined}>
      <FieldLabel htmlFor={`${id}-idea`} className="text-[length:var(--dude-text-400,16px)] leading-[var(--dude-leading-400,22px)]">
        Describe the work
      </FieldLabel>
      <Textarea id={`${id}-idea`} value={value} className="min-w-0 w-full" rows={7} readOnly={done}
        aria-invalid={validation ? 'true' : undefined}
        placeholder="Describe what you want to build, fix, or change in your own words."
        onChange={event => { onChange(event.target.value); setValidation(''); }} />
      <FieldDescription>Your exact text is carried unchanged to Dude.</FieldDescription>
      {validation && <FieldError>{validation}</FieldError>}
    </Field>
    {done ? <Notice intent="success" title="Saved">
      <div className="flex flex-col gap-1 min-w-0"><span className="dude-code">{capture.receipt.reread.canonicalIdeaPath}</span>
        {ack.note && <p className="dude-prose">Dude's note: {ack.note}</p>}
        <Button className="self-start shrink-0" onClick={() => onChange('')}>Describe more work</Button></div>
    </Notice> : <>
      <div className="flex flex-wrap items-center gap-2 pt-2">
        <Button variant="default" disabled={Boolean(why)} focusableWhenDisabled aria-describedby={why ? reasonId : undefined}
          onClick={() => submit('brainstorm')}>Submit</Button>
        <Button disabled={Boolean(why)} focusableWhenDisabled aria-describedby={why ? reasonId : undefined}
          onClick={() => submit('capture_only')}>Save</Button>
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
      {why && <p id={reasonId} className="dude-why" role="status">{why}{blocker?.inbox
        && <Button size="sm" variant="ghost" onClick={onInbox}>Open Inbox</Button>}</p>}
      {otherCapture ? <Notice title="Another capture used this send" intent="warning">
        Your draft was not the text recorded for it. Nothing will be sent automatically.
      </Notice> : phase === 'responding' ? <Spinner size="xs" label="Sending to your Dude session…" />
        : phase === 'uncertain' ? <Notice intent="warning" title="Delivery uncertain">Canvas couldn't confirm that Dude received your
          description and will not send it again. Your draft stays here; check with Dude in chat.</Notice>
          : ['awaiting_acknowledgment', 'accepted'].includes(phase) ? <Notice title="Sent to Dude">Saved appears only after Dude
            confirms it and Canvas reads the work item back.</Notice>
            : phase && !capture?.saved && <Notice intent="warning" title={PHASES[phase] || 'Not sent'}>{attempt?.message
              || 'Nothing is confirmed as saved. Your draft stays here.'}</Notice>}
    </>}
    <span className="dude-eyebrow">Submit continues with Dude in chat; Save keeps it for later. Cancel keeps your draft in this tab.</span>
  </div>;
}

const CLARIFY = ' clarify';
const A2UI_CLASSES = new Set(['fact', 'scope_choice', 'onboarding', 'manual_observation']);

function sameJsonValue(a, b) {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, index) => sameJsonValue(item, b[index]));
  }
  const keysA = Object.keys(a), keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every(key => Object.hasOwn(b, key) && sameJsonValue(a[key], b[key]));
}

function hasA2uiDraft(value, record) {
  if (!value?.a2uiModel || typeof value.a2uiModel !== 'object' || Array.isArray(value.a2uiModel)) return false;
  const initial = record?.request?.a2ui?.initialDataModel;
  if (initial && typeof initial === 'object' && !Array.isArray(initial)) {
    return !sameJsonValue(value.a2uiModel, initial);
  }
  return Object.keys(value.a2uiModel).length > 0;
}

const CONSENT_ERROR = 'Review the action summary and check the approval box before continuing.';

const drafted = (value, record) => Boolean(value && (
  ['text', 'option', 'captureText', 'deferText'].some(key => value[key]?.trim?.())
  || value.assent
  || hasA2uiDraft(value, record)
));

function YouSentSummary({ summary }) {
  if (!Array.isArray(summary) || summary.length === 0) return null;
  return <section className="dude-rq-sent" aria-label="You sent">
    <h2 className="dude-eyebrow dude-rq-sent-h">You sent</h2>
    <dl className="dude-kv">
      {summary.map((row, index) => <React.Fragment key={`${row.label}-${index}`}>
        <dt>{row.label}</dt>
        <dd>{row.value}</dd>
      </React.Fragment>)}
    </dl>
  </section>;
}

function RequestForm({ record, data, value, onChange, onReview, reviewed, scopeTitle, browsingLabel }) {
  const id = useId();
  const request = record.request, fields = request.fields, cls = request.class;
  const statusFocus = useRef(null);
  const surfaceRef = useRef(null);
  const consentRef = useRef(null);
  const captureRef = useRef(null);
  // A bound import permission moves focus to its live outcome once consumed.
  const action = actionKind(request) !== null;
  const importBound = boundImport(record, data);
  const [error, setError] = useState('');
  const [captureError, setCaptureError] = useState('');
  // The last attempt to send that failed: `{ componentId }` names the clicked button of the form, if it was one.
  const [a2uiAttempt, setA2uiAttempt] = useState(null);
  const attempt = data.attempts[requestKey(data.needs, record)];
  const busy = Boolean(attempt && !attempt.retryable) || record.responding || record.reviewing;
  const current = record.phase === 'pending' && data.needs?.coverage.state !== 'unavailable' && !data.issues.needs;
  const disabled = !current || busy;
  const set = change => { setError(''); setCaptureError(''); onChange({ ...value, ...change }); };
  const tooLong = "The response exceeds the provider's UTF-8 byte limit. Edit it before sending; your text has not been truncated.";
  const parsedA2ui = useMemo(() => {
    if (!A2UI_CLASSES.has(cls) || request.a2ui === undefined || request.a2ui === null) {
      return { present: false, ok: false, surface: null };
    }
    try {
      const surface = parseA2uiSurface(request.a2ui, { allowPartialDegradation: true });
      if (!hasInteractiveA2uiControls(surface)) {
        return { present: true, ok: false, surface: null };
      }
      return { present: true, ok: true, surface };
    } catch {
      return { present: true, ok: false, surface: null };
    }
  }, [cls, request.a2ui]);
  const a2uiModel = parsedA2ui.ok ? (value.a2uiModel ?? parsedA2ui.surface.initialDataModel) : null;
  const liveA2uiValidation = useMemo(() => {
    if (!parsedA2ui.ok || !a2uiAttempt) return null;
    return validateA2uiSubmission(parsedA2ui.surface, a2uiModel, value.text, {
      allowNoteOnly: cls === 'fact', ...a2uiAttempt,
    });
  }, [parsedA2ui, a2uiAttempt, a2uiModel, value.text, cls]);
  const send = response => {
    if (response.text && exceedsTextLimit(response.text, data)) { setError(tooLong); return; }
    setError('');
    // Move before the consumed permission controls become disabled/removed.
    if (action) statusFocus.current?.focus();
    void data.respond(record, response);
  };
  const requireText = text => {
    if (text?.trim()) {
      if (!exceedsTextLimit(text, data)) return true;
      setError(tooLong);
      return false;
    }
    setError('Enter the requested response. Your wording will be sent unchanged.');
    return false;
  };
  const focusFirstInvalid = errors => {
    if (!Array.isArray(errors) || errors.length === 0) return;
    requestAnimationFrame(() => {
      const container = surfaceRef.current;
      if (!container) return;
      for (const entry of errors) {
        if (!entry?.componentId || entry.componentId === 'root') continue;
        const host = [...container.querySelectorAll('[data-a2ui-component-id]')]
          .find(el => el.getAttribute('data-a2ui-component-id') === entry.componentId);
        const target = host?.querySelector(
          'input:not(:disabled), textarea:not(:disabled), select:not(:disabled), button:not(:disabled), [role="radio"]:not([aria-disabled="true"]), [role="checkbox"]:not([aria-disabled="true"]), [role="combobox"]:not([aria-disabled="true"]), [tabindex="0"]:not(:disabled)',
        );
        if (target instanceof HTMLElement) { target.focus(); return; }
      }
      const errTab = container.querySelector('[data-a2ui-tab-has-error="true"]');
      if (errTab instanceof HTMLElement) errTab.focus();
    });
  };
  const submitA2ui = (requestedActionName = 'submit', componentId = undefined) => {
    if (disabled || !parsedA2ui.ok) return;
    const noteText = typeof value.text === 'string' ? value.text : undefined;
    if (noteText && exceedsTextLimit(noteText, data)) { setError(tooLong); return; }
    const validated = validateA2uiSubmission(parsedA2ui.surface, a2uiModel, noteText, {
      allowNoteOnly: cls === 'fact', componentId,
    });
    if (!validated.ok) {
      setA2uiAttempt({ componentId });
      setError(validated.errors[0]?.message || 'Check the highlighted fields before sending.');
      focusFirstInvalid(validated.errors);
      return;
    }
    const actionName = requestedActionName === 'submit'
      || parsedA2ui.surface.submitActions.includes(requestedActionName)
      ? requestedActionName : 'submit';
    setA2uiAttempt(null);
    send({
      class: cls,
      action: 'a2ui_submit',
      surfaceId: parsedA2ui.surface.surfaceId,
      actionName,
      ...(componentId === undefined ? {} : { componentId }),
      dataModel: validated.dataModel,
      ...(noteText && noteText.trim().length > 0 ? { text: noteText } : {}),
      ...(cls === 'manual_observation' ? {
        evidence: value.includeSource && request.source.kind === 'file'
          ? [{ path: request.source.path, revision: request.source.revision }] : [],
      } : {}),
    });
  };
  const submit = event => {
    event.preventDefault();
    if (disabled) return;
    if (parsedA2ui.ok) { submitA2ui('submit'); return; }
    if (cls === 'fact' || cls === 'onboarding') {
      if (fields.input.kind === 'text') {
        if (requireText(value.text)) send({ class: cls, action: 'answer', text: value.text });
      } else if (fields.input.options.some(option => option.id === value.option)) {
        send({ class: cls, action: 'choose', optionId: value.option });
      } else setError('Choose one of the options first.');
    } else if (cls === 'manual_observation') {
      if (requireText(value.text)) send({ class: cls, action: value.result || 'observation', text: value.text,
        evidence: value.includeSource && request.source.kind === 'file'
          ? [{ path: request.source.path, revision: request.source.revision }] : [] });
    } else if (cls === 'permission') {
      if (!value.assent) {
        setError(CONSENT_ERROR);
        consentRef.current?.focus();
      } else send({ class: 'permission', action: 'consent', operation: fields.operation,
        targets: fields.targets, confirmation: fields.confirmation });
    } else if (cls === 'scope_choice') {
      if (value.clarify) {
        if (requireText(value.text)) send({ class: cls, action: 'clarify', text: value.text });
      } else if (fields.options.some(option => option.id === value.option)) {
        send({ class: cls, action: 'choose', optionId: value.option, ...(value.text?.trim() ? { text: value.text } : {}) });
      } else setError('Choose an option or ask for clarification.');
    }
  };
  const field = (label, prop, { placeholder, invalid = false, inputRef } = {}) => <Field
    disabled={disabled || undefined} data-disabled={disabled ? '' : undefined}
    invalid={invalid || undefined} data-invalid={invalid ? '' : undefined}>
    <FieldLabel htmlFor={`${id}-${prop}`}>{label}</FieldLabel>
    <Textarea ref={inputRef} id={`${id}-${prop}`} className="min-w-0 w-full" value={value[prop] || ''} rows={3}
      placeholder={placeholder} aria-invalid={invalid ? 'true' : undefined}
      disabled={disabled} onChange={event => set({ [prop]: event.target.value })} />
  </Field>;
  // The primary response space (FR-024): the owner's own choices, or an honest
  // reserved region where none were supplied. Free text sits in the note below.
  const region = (heading, children, reserved = false) => <section aria-labelledby={`${id}-o`}
    className={cn('dude-response', reserved && 'dude-reserved')}><h2 id={`${id}-o`}>{heading}</h2>{children}</section>;
  const radios = (choices, checked, pick) => <RadioGroup aria-labelledby={`${id}-o`} value={checked || ''} disabled={disabled}
    onValueChange={next => pick(next)}>
    {choices.map(([choice, label]) => <label key={choice}
      className={cn('inline-flex items-start gap-2 max-w-full', disabled ? 'cursor-default text-disabled-foreground' : 'cursor-pointer text-foreground')}>
      <RadioGroupItem value={choice} />
      <span className="min-w-0 flex-1 break-words pt-0.5">{label}</span>
    </label>)}
  </RadioGroup>;
  const checkbox = (suffix, checked, isDisabled, onChecked, labelText) => <div className="inline-flex items-start gap-2 max-w-full">
    <Checkbox id={`${id}-${suffix}`} checked={checked} disabled={isDisabled}
      onCheckedChange={next => onChecked(next === true)} />
    <label htmlFor={`${id}-${suffix}`}
      className={cn('min-w-0 break-words pt-0.5', isDisabled ? 'cursor-default text-disabled-foreground' : 'cursor-pointer text-foreground')}>
      {labelText}
    </label>
  </div>;
  const note = (label, required = false) => {
    const open = value.noteOpen ?? (required || Boolean(value.text));
    return <details className="dude-disclosure" open={open}
      onToggle={event => event.currentTarget.open !== open && set({ noteOpen: event.currentTarget.open })}>
      <summary>{label}</summary>
      <Textarea aria-label={label} className="min-w-0 w-full" value={value.text || ''} rows={4} disabled={disabled}
        onChange={event => set({ text: event.target.value })} />
      <span className="dude-eyebrow">Kept in this tab until you send it.</span>
    </details>;
  };
  const sourceBacked = request.scope.kind !== 'session';
  const captureKey = `${authorityKey(data.needs)}|capture|${record.requestHandle}`;
  const captureAttempt = data.attempts[captureKey];
  const captured = data.needs.captures.find(item => item.captureReceipt === captureAttempt?.captureReceipt
    && item.intent === captureAttempt?.intent && item.continuation === captureAttempt?.continuation);
  const preview = cls === 'preview' ? previewEligibility({
    kind: 'feature', status: 'defined', ...request.scope,
  }, data) : null;
  const owned = `Options from ${request.owner}`;
  const sentSummary = record?.receipt?.summary?.length ? record.receipt.summary
    : attempt?.receipt?.summary?.length ? attempt.receipt.summary : null;
  const a2uiFallbackNotice = <div className="dude-a2ui-fb-notice">
    <Info aria-hidden="true" className="dude-a2ui-degraded-icon" />
    <span>Structured options from {request.owner} could not be displayed. Use the standard options or note below to answer.</span>
  </div>;
  const a2uiFallbackBanner = parsedA2ui.present && !parsedA2ui.ok && <div className="dude-sinput dude-sinput-fallback"
    data-a2ui-fallback="true" role="note">
    <div className="dude-sinput-h"><h2>{owned}</h2></div>
    {a2uiFallbackNotice}
  </div>;
  const a2uiNoteOpen = value.noteOpen ?? Boolean(value.text);
  const a2uiBody = parsedA2ui.ok && <>
    {cls === 'manual_observation' && <>
      <p className="dude-prose">{fields.automationUnavailable}</p>
      <ol className="dude-needs-steps">{fields.steps.map((step, index) => <li key={index}><p className="dude-prose">{step}</p></li>)}</ol>
      <p className="dude-prose">{fields.evidenceRequired}</p>
    </>}
    <section ref={surfaceRef} className="dude-sinput" aria-labelledby={`${id}-o`}>
      <div className="dude-sinput-h"><h2 id={`${id}-o`}>{owned}</h2></div>
      <A2uiSurface
        surface={parsedA2ui.surface}
        dataModel={a2uiModel}
        onChange={nextModel => set({ a2uiModel: nextModel })}
        onAction={(actionName, _context, componentId, { kind }) => submitA2ui(actionName, kind === 'event' ? componentId : undefined)}
        disabled={disabled}
        showValidation={liveA2uiValidation?.ok === false}
        errorsByComponentId={liveA2uiValidation?.errorsByComponentId}
        fallback={a2uiFallbackNotice}
      />
    </section>
    {cls === 'manual_observation' && (request.source.kind === 'file' ? checkbox('source', Boolean(value.includeSource), disabled,
      includeSource => set({ includeSource }),
      `Include the supplied source revision: ${request.source.path} (${request.source.revision})`)
      : <span className="dude-eyebrow">No file revision was supplied. Report your observation; the owner verifies the result.</span>)}
    <details className="dude-disclosure dude-sinote" open={a2uiNoteOpen}
      onToggle={event => event.currentTarget.open !== a2uiNoteOpen && set({ noteOpen: event.currentTarget.open })}>
      <summary>Add a note or custom answer (optional)</summary>
      <div className="dude-sinote-body">
        <Textarea aria-label="Add a note or custom answer (optional)" className="min-w-0 w-full" value={value.text || ''} rows={3}
          disabled={disabled}
          placeholder={cls === 'fact' ? 'Write a custom answer or extra context…' : 'Add extra context alongside your selections…'}
          onChange={event => set({ text: event.target.value })} />
        <span className="dude-eyebrow">{cls === 'fact'
          ? 'A note alone answers this clarification. Kept in this tab until you send it.'
          : 'Sent alongside your selections. Kept in this tab until you send it.'}</span>
      </div>
    </details>
  </>;
  const canSecondary = current && !importBound;
  const consentInvalid = cls === 'permission' && error === CONSENT_ERROR;
  const closePanels = () => set({ declining: false, deferring: false, capturing: false });
  const togglePanel = key => () => set({ declining: false, deferring: false, capturing: false, [key]: !value[key] });
  const secondaryActions = canSecondary && <>
    <Button disabled={disabled} aria-expanded={Boolean(value.deferring)} onClick={togglePanel('deferring')}>Defer</Button>
    {!sourceBacked && <Button variant="ghost" disabled={disabled} aria-expanded={Boolean(value.capturing)}
      onClick={togglePanel('capturing')}>Save as work item</Button>}
  </>;
  const showActions = (cls === 'permission' && current) || (cls !== 'permission' && (cls !== 'preview' || Boolean(secondaryActions)));
  return <div className="flex flex-col gap-3 min-w-0">
    {(attempt || !current || action) && <ResponseStatus record={record} attempt={attempt} focusRef={action ? statusFocus : undefined} />}
    <YouSentSummary summary={sentSummary} />
    <form className="flex flex-col gap-3 min-w-0" noValidate onSubmit={submit}>
      {a2uiBody}
      {a2uiFallbackBanner}
      {!parsedA2ui.ok && (cls === 'fact' || cls === 'onboarding') && (fields.input.kind === 'text' ? <>
        {region('Response', <p className="dude-quiet">No fixed choices were supplied with this request. Write your answer below.</p>, true)}
        {note('Write your answer', true)}
      </> : region(owned, radios(fields.input.options.map(option => [option.id, option.label]), value.option, option => set({ option }))))}
      {!parsedA2ui.ok && cls === 'scope_choice' && <>
        {region(owned, radios([...fields.options.map(option => [option.id, <><b>{option.label}</b><br />
          <span className="dude-quiet">{option.consequence}</span></>]), [CLARIFY, 'Ask for clarification instead']],
        value.clarify ? CLARIFY : value.option, choice => set(choice === CLARIFY ? { clarify: true, noteOpen: true }
          : { clarify: false, option: choice })))}
        {note(value.clarify ? 'What needs clarification?' : 'Add a note (optional)', value.clarify)}
      </>}
      {!parsedA2ui.ok && cls === 'manual_observation' && <>
        <p className="dude-prose">{fields.automationUnavailable}</p>
        <ol className="dude-needs-steps">{fields.steps.map((step, index) => <li key={index}><p className="dude-prose">{step}</p></li>)}</ol>
        <p className="dude-prose">{fields.evidenceRequired}</p>
        {region('Result', <>{radios([['completed', 'Completed the steps'], ['problem', 'Problem'], ['observation', 'Observation']],
          value.result || 'observation', result => set({ result }))}
        {request.source.kind === 'file' ? checkbox('source', Boolean(value.includeSource), disabled,
          includeSource => set({ includeSource }),
          `Include the supplied source revision: ${request.source.path} (${request.source.revision})`)
          : <span className="dude-eyebrow">No file revision was supplied. Report your observation; the owner verifies the result.</span>}</>)}
        {note('What you observed', true)}
      </>}
      {cls === 'permission' && <>
        <section className="dude-sinput dude-needs-scope dude-perm-surface" aria-label="Exact operation">
          <div className="dude-sinput-h">
            <h2>Action summary</h2>
          </div>
          <div className="dude-perm-sec">
            <h3 className="dude-perm-sec-h">What will happen</h3>
            <p className="dude-prose">{fields.consequences}</p>
          </div>
          <div className="dude-perm-sec">
            <h3 className="dude-perm-sec-h">Items affected ({fields.targets.length})</h3>
            <ol className="dude-perm-targets">
              {fields.targets.map((target, index) => <li key={index}>
                <span className="dude-code dude-perm-target-path">{target.target}</span>
              </li>)}
            </ol>
          </div>
          <div className="dude-perm-sec">
            <h3 className="dude-perm-sec-h">Why this is ready</h3>
            <p className="dude-prose">{fields.eligibility}</p>
          </div>
          <details className="dude-disclosure dude-perm-details">
            <summary>
              <ChevronRight aria-hidden="true" className="dude-perm-chev" />
              Technical details
            </summary>
            <div className="dude-perm-details-body">
              <dl className="dude-kv">
                <dt>Scope</dt>
                <dd><ScopeIdentity scope={request.scope} title={scopeTitle} browsingLabel={browsingLabel} /></dd>
                <dt>Operation</dt>
                <dd><code className="dude-code dude-perm-op">{fields.operation}</code></dd>
                <dt>Request</dt>
                <dd><span className="dude-code">{request.requestRef}{'\n'}<span className="dude-quiet">Revision: {request.revision}</span></span></dd>
                <dt>Source</dt>
                <dd><span className="dude-code">{request.source.kind === 'file' ? request.source.path : request.source.kind}{'\n'}<span className="dude-quiet">Revision: {request.source.revision}</span></span></dd>
              </dl>
              <div className="dude-perm-sec">
                <h4 className="dude-perm-sec-h">Target revisions ({fields.targets.length})</h4>
                <ol className="dude-perm-revs">
                  {fields.targets.map((target, index) => <li key={index}>
                    <div className="dude-code font-semibold">{target.target}</div>
                    <div className="dude-code dude-quiet">Revision: {target.revision}</div>
                  </li>)}
                </ol>
              </div>
            </div>
          </details>
        </section>
        <div className="flex flex-col gap-1.5 min-w-0">
          {current && <div className="dude-perm-check" data-invalid={consentInvalid ? 'true' : undefined}>
            <Checkbox ref={consentRef} id={`${id}-assent`} checked={Boolean(value.assent)} disabled={disabled}
              aria-invalid={consentInvalid ? 'true' : undefined}
              onCheckedChange={next => set({ assent: next === true })} />
            <label htmlFor={`${id}-assent`}
              className={cn('min-w-0 flex-1 break-words pt-0.5 font-medium', disabled ? 'cursor-default text-disabled-foreground' : 'cursor-pointer text-foreground')}>
              I have reviewed what will change and approve this action.
            </label>
          </div>}
          <p className="dude-perm-safeguard">
            <span className="dude-perm-safeguard-ic" aria-hidden="true"><Shield /></span>
            <span className="min-w-0 flex-1">The operation owner revalidates safety before running anything. Canvas does not execute this action directly.</span>
          </p>
        </div>
      </>}
      {cls === 'preview' && <>
        <span className="dude-code">{fields.artifact.path}{'\n'}Revision: {fields.artifact.revision}</span>
        <p className="dude-prose">Open the exact canonical mock in Review. Annotations ask the design owner for a revision.
          Approving this revision is a separate response.</p>
        {preview.records.some(item => item.requestHandle === record.requestHandle)
          ? <Button className="self-start shrink-0" data-review-entry={record.requestHandle} disabled={disabled} onClick={onReview}>
            <MessageSquare data-icon="inline-start" aria-hidden="true" />
            Open Review
          </Button>
          : <Notice title="Review unavailable">{preview.reason}</Notice>}
        {!reviewed && <span className="dude-eyebrow">View this exact revision before approving it. A changed source clears that confirmation.</span>}
        {checkbox('approve', Boolean(value.approval && reviewed), disabled || !reviewed,
          approval => set({ approval }), 'I approve the exact revision I reviewed.')}
        <Button className="self-start shrink-0" variant="default" disabled={disabled || !reviewed || !value.approval}
          onClick={() => send({ class: 'preview', action: 'approve', artifactRevision: fields.artifact.revision })}>
          Approve this revision
        </Button>
      </>}
      {current && error && <Notice intent="error" title={consentInvalid ? 'Confirmation required' : 'Response not sent'}>{error}</Notice>}
      {showActions && <div className="flex flex-col gap-1.5 min-w-0">
        <div className="flex flex-wrap items-center gap-2 pt-2">
          {cls === 'permission' ? <>
            <Button type="submit" variant="default" disabled={disabled}>
              <Check data-icon="inline-start" aria-hidden="true" />
              Approve
            </Button>
            <Button disabled={disabled} aria-expanded={Boolean(value.declining && current)}
              onClick={togglePanel('declining')}>Decline</Button>
          </> : cls !== 'preview' && <Button type="submit" variant="default" disabled={disabled}>Send response</Button>}
          {secondaryActions}
        </div>
        {canSecondary && !sourceBacked && <span className="dude-eyebrow">Save as work item keeps this text for later. It does not answer the request or grant permission.</span>}
      </div>}
    </form>
    {value.declining && current && <section className="dude-perm-panel" aria-label="Decline permission">
      {field('Reason for declining (optional)', 'text', { placeholder: 'Optional — add context for why you declined' })}
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={disabled} onClick={() => {
          if (value.text && exceedsTextLimit(value.text, data)) { setError(tooLong); return; }
          send({ class: 'permission', action: 'decline', text: value.text?.trim() ? value.text : 'Declined in Canvas.' });
        }}>Confirm decline</Button>
        <Button variant="ghost" disabled={disabled} onClick={closePanels}>Cancel</Button>
      </div>
    </section>}
    {canSecondary && value.deferring && <section className="dude-perm-panel" aria-label="Deferral">
      <Notice title={sourceBacked ? 'Request a source-backed deferral' : 'This request is not saved'}>
        {sourceBacked ? 'The owner must record and acknowledge the disposition in its existing source. Defer does not duplicate this work item.'
          : 'Defer asks Dude to wait. It does not save anything as a work item or restore this request after a restart.'}
      </Notice>
      {field('Deferral note (optional)', 'deferText', { placeholder: 'Optional context on why to wait.' })}
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={disabled} onClick={() => send({ class: cls, action: 'defer',
          ...(value.deferText?.trim() ? { text: value.deferText } : {}) })}>Request deferral</Button>
        <Button variant="ghost" disabled={disabled} onClick={closePanels}>Cancel</Button>
      </div>
    </section>}
    {canSecondary && value.capturing && !sourceBacked && <section className="dude-perm-panel" aria-label="Save as work item">
      {field('Text to save', 'captureText', {
        placeholder: 'Describe the follow-up idea or note to save for later.',
        invalid: Boolean(captureError),
        inputRef: captureRef,
      })}
      {captureError && <Notice intent="error" title={captureError === tooLong ? 'Response not sent' : 'Text required'}>{captureError}</Notice>}
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={disabled || Boolean(captureAttempt && !captureAttempt.retryable)} onClick={() => {
          if (!value.captureText?.trim()) {
            setCaptureError('Enter the text to save before saving a work item.');
            captureRef.current?.focus();
            return;
          }
          if (exceedsTextLimit(value.captureText, data)) {
            setCaptureError(tooLong);
            captureRef.current?.focus();
            return;
          }
          setCaptureError('');
          void data.capture(value.captureText, 'capture_only', record);
        }}>Save this text</Button>
        <Button variant="ghost" disabled={disabled} onClick={closePanels}>Cancel</Button>
      </div>
    </section>}
    {(captureAttempt || captured) && <ResponseStatus record={captured} attempt={captureAttempt} capture />}
  </div>;
}

/**
 * Inbox (FR-023, FR-024): an email-client list of owner-issued requests.
 * Unread rows are bold with a dot and a spoken "Unread." cue; read rows are
 * regular. Opening a message marks it read. All, Unread, Blocking, and
 * History filter the list; partial or unavailable coverage is said, never
 * shown as an empty inbox.
 */
export function NeedsYou({ data, selected, onSelect, drafts, onDraft, onReview, reviewedKey, scopeTitle, scopeName, browsingLabel,
  onReturn, returnLabel, read, onRead }) {
  const id = useId();
  const [tab, setTab] = useState('all'), [query, setQuery] = useState('');
  const feed = data.needs;
  const records = feed?.requests || [];
  const key = item => requestKey(feed, item);
  const record = records.find(item => key(item) === selected);
  const pending = records.filter(item => item.phase === 'pending');
  const unavailable = !feed || data.issues.needs || feed.coverage.state === 'unavailable';
  const isUnread = item => item.phase === 'pending' && !read.has(key(item));
  const outcome = item => PHASES[responsePhase(item, item.phase)] || item.phase;
  const openKey = record?.phase === 'pending' ? key(record) : null;
  useEffect(() => { if (openKey) onRead([openKey], true); }, [openKey]);
  const back = onReturn && <Button className="self-start shrink-0" onClick={onReturn}>
    <ArrowLeft data-icon="inline-start" aria-hidden="true" />
    {returnLabel}
  </Button>;
  const scopeOf = scope => scopeName?.(scope) || scopeLabel(scope);
  const titleMaxChars = data.needs?.limits?.titleChars ?? 60;
  const displayOf = request => resolveRequestDisplay(request, titleMaxChars);
  if (record) {
    const request = record.request, display = displayOf(request), at = pending.indexOf(record);
    const previous = pending[at - 1], next = at < 0 ? pending[0] : pending[at + 1];
    return <div className="dude-measure">
      {back}
      <Toolbar aria-label="Message actions" className="flex flex-wrap items-center gap-2 min-w-0">
        <ToolbarButton onClick={() => onSelect(null, selected)}>
          <ArrowLeft data-icon="inline-start" aria-hidden="true" />
          Inbox
        </ToolbarButton>
        <ToolbarButton disabled={at < 0} onClick={() => { onRead([selected], false); onSelect(null, selected); }}>
          <Mail data-icon="inline-start" aria-hidden="true" />
          Mark as unread
        </ToolbarButton>
        <span className="grow min-w-0" />
        {at >= 0 && <span className="dude-eyebrow">{at + 1} of {pending.length}</span>}
        <ToolbarButton disabled={!previous} onClick={() => onSelect(key(previous))}>
          <ChevronLeft data-icon="inline-start" aria-hidden="true" />
          Previous
        </ToolbarButton>
        <ToolbarButton disabled={!next} onClick={() => onSelect(key(next))}>
          Next
          <ChevronRight data-icon="inline-end" aria-hidden="true" />
        </ToolbarButton>
      </Toolbar>
      <header className="flex flex-col gap-2 min-w-0">
        <p className="dude-meta"><span>{CLASSES[request.class]}</span><span>{request.blocking ? 'Blocking' : 'Advisory'}</span>
          <span>From {request.owner}</span>{request.class === 'permission' && <span>{scopeOf(request.scope)}</span>}
          {at < 0 && <b>{outcome(record)}</b>}</p>
        <h1 className="dude-title dude-request-title">{display.title}</h1>
      </header>
      {display.body !== null && <p className="dude-prose dude-request-body">{display.body}</p>}
      {(request.whyHuman || request.unblocks) && <details key={`why-${selected}`} className="dude-disclosure dude-request-why">
        <summary>
          <ChevronRight aria-hidden="true" className="dude-perm-chev" />
          Why this needs you
        </summary>
        <div className="dude-intent-quote dude-request-why-body">
          <dl className="dude-kv">
            {request.whyHuman && <><dt>Why human input</dt><dd>{request.whyHuman}</dd></>}
            {request.unblocks && <><dt>Unblocks</dt><dd>{request.unblocks}</dd></>}
          </dl>
        </div>
      </details>}
      {request.class !== 'permission' && <section className="dude-needs-meta flex flex-col gap-1 min-w-0" aria-label="Request scope">
        <ScopeIdentity scope={request.scope} title={scopeTitle} browsingLabel={browsingLabel} />
        <span className="dude-code">Request: {request.requestRef} · Revision: {request.revision}{'\n'}Source: {request.source.kind === 'file'
          ? request.source.path : request.source.kind} · {request.source.revision}</span>
      </section>}
      {unavailable && <Notice intent="warning" title="Current request coverage unavailable">
        {data.issues.needs || 'Canvas cannot reach your Dude session right now.'} Your input stays here.
      </Notice>}
      <RequestForm key={selected} record={record} data={data} value={drafts[selected] || {}} onChange={value => onDraft(selected, value)}
        onReview={() => onReview(record)} reviewed={reviewedKey === selected}
        scopeTitle={scopeTitle} browsingLabel={browsingLabel} />
    </div>;
  }
  const q = query.trim().toLocaleLowerCase();
  const lists = { all: pending, unread: pending.filter(isUnread), blocking: pending.filter(item => item.request.blocking),
    history: records.filter(item => item.phase !== 'pending') };
  const shown = lists[tab].filter(item => {
    if (!q) return true;
    const display = displayOf(item.request);
    return [item.request.owner, display.title, item.request.prompt, CLASSES[item.request.class],
      scopeOf(item.request.scope), item.phase === 'pending' ? '' : outcome(item)].some(text => text?.toLocaleLowerCase().includes(q));
  });
  const empty = tab === 'history' ? q ? 'No receipts match this filter.' : 'No receipts yet. Answers you send appear here with what happened to them.'
    : unavailable ? null : q ? 'No Inbox items match this filter.' : !pending.length ? feed.coverage.state === 'current'
      ? 'Nothing is waiting on you.' : 'No requests could be confirmed. Others may be waiting.'
      : tab === 'unread' ? 'All open items are read.' : 'No blocking items are waiting.';
  const row = item => {
    const k = key(item), r = item.request, display = displayOf(r), unread = isUnread(item), open = item.phase === 'pending';
    const note = open ? null : item.receipt?.acknowledgment?.note;
    return <li key={k} className="dude-mail" data-unread={unread ? 'true' : undefined}>
      <button type="button" className="dude-request-option" data-request-key={k} onClick={() => onSelect(k)}>
        <span className={unread ? 'dude-mail-dot' : undefined} aria-hidden="true" />
        <span className="flex flex-col gap-1 min-w-0">
          <span className={cn('dude-mail-line', unread && 'dude-mail-bold')}>{unread && <span className="dude-visually-hidden">Unread. </span>}
            <span className="dude-mail-from">{r.owner}</span> <span>{display.title}</span></span>
          <span className="dude-meta"><span>{CLASSES[r.class]}</span><span>{scopeOf(r.scope)}</span>
            {open ? r.blocking ? <span className="dude-wait-flag">Blocking</span> : <span>Advisory</span> : <b>{outcome(item)}</b>}
            {(open || item.phase === 'source_changed') && drafted(drafts[k], item) && <span>Draft kept</span>}
            {note && <span>{note}</span>}</span>
        </span>
      </button>
      {open && <Button variant="ghost" size="icon" title={unread ? 'Mark as read' : 'Mark as unread'}
        aria-label={`${unread ? 'Mark as read' : 'Mark as unread'}: ${display.title}`} onClick={() => onRead([k], unread)}>
        {unread ? <MailOpen aria-hidden="true" /> : <Mail aria-hidden="true" />}
      </Button>}
    </li>;
  };
  return <div className="dude-measure">
    {back}
    <h1 className="dude-visually-hidden">Inbox</h1>
    <Tabs value={tab} onValueChange={next => next && setTab(next)} className="gap-0">
      <TabsList aria-label="Inbox filters">
        {[['all', 'All'], ['unread', 'Unread'], ['blocking', 'Blocking'], ['history', 'History']].map(([value, word]) => <TabsTrigger key={value}
          value={value} id={`${id}-${value}`} aria-controls={`${id}-p`}>{word}{(!unavailable || value === 'history')
            && <span className="dude-count"> {lists[value].length}</span>}</TabsTrigger>)}
      </TabsList>
    </Tabs>
    <div className="flex flex-wrap items-center gap-2 min-w-0">
      <Field className="flex-1 min-w-0">
        <FieldLabel htmlFor={`${id}-search`} className="sr-only">Filter inbox</FieldLabel>
        <div className="relative flex items-center min-w-0">
          <Search aria-hidden="true" className="pointer-events-none absolute start-2.5 size-4 text-muted-foreground" />
          <Input id={`${id}-search`} className="ps-8" type="search" value={query} placeholder="Filter inbox…"
            onChange={event => setQuery(event.target.value)} />
        </div>
      </Field>
      <Button disabled={!lists.unread.length} onClick={() => onRead(lists.unread.map(key), true)}>
        <MailOpen data-icon="inline-start" aria-hidden="true" />
        Mark all read
      </Button>
    </div>
    {selected && <Notice title="The previous request is no longer current" intent="warning">
      The session changed, so that request cannot be restored. Nothing was resent.
    </Notice>}
    {tab !== 'history' && (unavailable ? <Notice intent="warning" title="Current request coverage unavailable">
      {data.issues.needs || 'Canvas cannot read your Dude session’s requests right now.'} An empty list here does not mean nothing is waiting.
    </Notice> : feed.coverage.state !== 'current' && <Notice intent="warning" title="Some request coverage is unavailable">
      Part of the request feed could not be read. Items shown are current; others may be waiting.
    </Notice>)}
    <div id={`${id}-p`} role="tabpanel" aria-labelledby={`${id}-${tab}`}>
      {shown.length ? <ul className="dude-catalog-list">{shown.map(row)}</ul> : empty && <p className="dude-quiet">{empty}</p>}
    </div>
  </div>;
}
