import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { MessageSquare } from 'lucide-react';
import { Button } from './components/ui/button.jsx';
import { Field, FieldDescription, FieldError, FieldLabel } from './components/ui/field.jsx';
import { Input } from './components/ui/input.jsx';
import { Notice, NoticeTitle } from './components/ui/notice.jsx';
import { Spinner } from './components/ui/spinner.jsx';
import { cn } from './lib/utils.js';
import { importActionReason, importPermission, importRequestStatus } from './use-canvas-data.js';

export const NEW_SESSION = 'New agents or skills may not be available until you start a new session.';
const READY_NOTE = 'Dude previews the import and asks for your permission in Inbox before changing any file.';
const SHOW_READY = 'Opens Installed on the first imported agent or skill. This changes only the view and requests nothing.';
const FORMS = [
  ['Local file or directory', '<path to the file or directory>'],
  ['GitHub file', 'https://github.com/<owner>/<repo>/blob/<ref>/<file>'],
  ['GitHub directory', 'https://github.com/<owner>/<repo>/tree/<ref>/<directory>'],
  ['Raw GitHub file', 'https://raw.githubusercontent.com/<owner>/<repo>/<ref>/<file>'],
];
const PHASES = {
  preparing: ['Preparing request', 'Checking the source text and the joined session. Nothing is read from the source, and this does not grant permission.'],
  prepared: ['Request prepared', 'Nothing has been sent. This request will not be submitted automatically on reload or return.'],
  submitting: ['Requesting owner action', 'Sending this request to Dude once. Delivery is not yet confirmed.'],
  admitted: ['Admitted; delivery unconfirmed', 'The provider accepted this request, but delivery to Dude is not confirmed. Nothing will be resent.'],
  delivered: ['Delivered to Dude', 'Dude previews the import and asks for your permission in Inbox before changing any file.'],
  waiting_permission: ['Permission requested', 'Review the exact files and respond to this request in Inbox.'],
  waiting_owner: ['Waiting for owner result', 'Dude is working on this request. No file change is confirmed until Dude reports a verified result here.'],
  applied: ['Applied', 'Dude verified the import. When the result arrived, Canvas confirmed each written path was a regular file in a local artifact folder.'],
  declined: ['Declined', 'The permission was declined. This request will not be repeated.'],
  failed: ['Failed', 'Dude did not complete this import. This request will not be repeated.'],
  unavailable: ['Unavailable', 'Dude could not offer this import here. Nothing will be retried automatically.'],
  stale: ['Stale request or result', 'The reviewed source, destination, or plan changed. A new request needs a fresh preview and permission.'],
  uncertain: ['Uncertain', 'Dude could not establish the resulting files. Check the paths below before you request another import.'],
};
// One distinction per kind of file change, never inferred from the outcome word alone.
const FILE_CHANGES = {
  none: ['No change.', 'Dude reports that no files changed.'],
  applied: ['Applied.', 'The files below were written and then verified.'],
  partial: ['Partial change.', 'Dude wrote the files below before the import failed. The import is incomplete.'],
  restored: ['Restored.', 'Dude verified that changed files were restored after a caught failure. This is not a crash-recovery guarantee.'],
  uncertain: ['Uncertain.', 'Dude could not establish the resulting files or their restoration.'],
};
const IN_FLIGHT = ['preparing', 'prepared', 'submitting', 'admitted', 'delivered', 'waiting_owner'];
const INTENTS = { applied: 'success', failed: 'error', unavailable: 'warning', stale: 'warning', uncertain: 'warning' };

/**
 * The same refusals the provider makes of a literal Source, with the reason a
 * person can act on, or '' when the text is acceptable. The typed text is never
 * changed: the provider and the importer stay the real validators, and a local
 * path (a single letter before a colon is a drive) is opaque here.
 */
export function importSourceProblem(raw) {
  const value = raw.trim();
  if (!value) return 'Enter a local path or a GitHub URL.';
  if (/[\p{Cc}\u2028\u2029]/u.test(value)) return 'Remove line breaks, tabs, and other control characters. The source must be a single line.';
  if (typeof value.isWellFormed === 'function' && !value.isWellFormed()) return 'Remove characters that are not valid text.';
  const bytes = new TextEncoder().encode(value).length;
  if (bytes > 2048) return `This source is ${bytes.toLocaleString('en-US')} UTF-8 bytes. The limit is 2,048, and nothing was shortened.`;
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]+):/.exec(value);
  if (!scheme) return '';
  const name = scheme[1].toLowerCase();
  if (name === 'file') return 'Enter the local path itself, without file://.';
  if (name !== 'https') return 'Use an https:// URL. Canvas accepts public GitHub URLs only.';
  const rest = value.slice(scheme[0].length);
  if (!rest.startsWith('//')) return 'Enter the complete https:// GitHub URL.';
  const authority = rest.slice(2).split(/[/?#\\]/)[0];
  if (authority.includes('@')) return 'Remove the user name or password from the URL. Dude never sends a user name or password taken from a source address.';
  if (authority.includes(':')) return 'Remove the port number from the URL.';
  if (!['github.com', 'raw.githubusercontent.com'].includes(authority)) return 'Use a github.com or raw.githubusercontent.com URL.';
  if (value.includes('?')) return 'Remove the query, the part that starts with ?.';
  if (value.includes('#')) return 'Remove the fragment, the part that starts with #.';
  if (/\\|%2f|%5c/i.test(value)) return 'Remove backslashes and encoded slashes (%2F or %5C) from the URL.';
  return '';
}

function PathList({ paths }) {
  return <ul className="dude-path-list">{paths.map(path => <li key={path}><code className="dude-code">{path}</code></li>)}</ul>;
}

function Row({ label, children, paths = false }) {
  return <div className={cn('dude-about-row', paths && 'dude-paths-row')}><dt>{label}</dt><dd>{children}</dd></div>;
}

/**
 * The Add/import view. The typed Source is local to this panel, which Settings
 * keeps mounted through Packs and About changes and discards with Settings. The
 * request's status is not: it comes from the shared hook, bound to its exact
 * receipt, so it outlives both. `show` says whether Applied may offer Show in
 * Installed, and why not; the panel never reads rows or paths itself.
 */
export function ArtifactImport({ id, labelledBy, shown, data, show, onShow, onPermission }) {
  const ids = useId();
  const [source, setSource] = useState('');
  const [problem, setProblem] = useState('');
  const [scrolls, setScrolls] = useState(false);
  const panel = useRef(null), input = useRef(null), statusNode = useRef(null), focusStatus = useRef(false);
  const status = importRequestStatus(data);
  const reason = importActionReason(data);
  const ack = status?.acknowledgment ?? null;
  const permission = status?.phase === 'waiting_permission' ? importPermission(data, status.receipt) : null;
  const phase = status ? PHASES[status.phase] ?? PHASES.unavailable : null;
  const notSent = Boolean(status && !ack && ['unavailable', 'stale'].includes(status.phase) && !status.record?.sendStarted);
  const change = ack ? FILE_CHANGES[ack.outcome === 'applied' ? 'applied' : ack.mutation === 'applied' ? 'partial' : ack.mutation] : null;

  // Like About, the panel is a focus stop only while it has something to scroll.
  useLayoutEffect(() => {
    const node = panel.current;
    if (!shown) return undefined;
    const measure = () => setScrolls(node.scrollHeight > node.clientHeight + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    observer.observe(node.firstElementChild);
    return () => observer.disconnect();
  }, [shown]);
  // A new request moves focus to its status, which replaces the disabled button.
  useLayoutEffect(() => {
    if (!focusStatus.current || !statusNode.current) return;
    focusStatus.current = false;
    statusNode.current.focus({ preventScroll: true });
    statusNode.current.scrollIntoView({ block: 'nearest' });
  });

  const submit = event => {
    event.preventDefault();
    if (reason) return;
    const found = importSourceProblem(source);
    setProblem(found);
    if (found) { input.current?.focus(); return; }
    // The exact trimmed text, never normalized, is both bodies' and the receipt's binding.
    if (data.requestImport(source.trim())) focusStatus.current = true;
  };
  const noteId = `${ids}-note`, titleId = `${ids}-title`, textId = `${ids}-text`, showNote = `${ids}-show`;

  return <div ref={panel} role="tabpanel" id={id} aria-labelledby={labelledBy} hidden={!shown}
    tabIndex={shown && scrolls ? 0 : undefined} className="dude-about-panel" data-import-panel="">
    <div className="dude-import-body">
      <div className="flex flex-col gap-2 min-w-0">
        <h2 className="dude-subheading" data-import-heading="">Import an agent or skill</h2>
        <p className="dude-prose">Imported agents and skills become project files named <code className="dude-code">dude-local-*</code> in{' '}
          <code className="dude-code">.github/agents</code> and <code className="dude-code">.github/skills</code>. They belong to this
          project, appear in Installed, and are not packs. This tab adds no packs: packs are added from Available.</p>
      </div>
      <form className="flex flex-col gap-3 min-w-0" onSubmit={submit} noValidate>
        <Field invalid={Boolean(problem) || undefined} data-invalid={problem ? '' : undefined}>
          <FieldLabel htmlFor={`${ids}-source`}>Source</FieldLabel>
          <Input ref={input} id={`${ids}-source`} className="min-w-0 w-full" value={source} placeholder="Local path or GitHub URL"
            autoComplete="off" autoCapitalize="off" spellCheck={false} aria-invalid={problem ? 'true' : undefined}
            data-import-source="" onChange={event => { setSource(event.target.value); setProblem(''); }} />
          <FieldDescription>One local file or directory path, or a public GitHub file, directory, or raw file URL. Imports read GitHub anonymously, even while you are signed in.</FieldDescription>
          {problem && <FieldError>{problem}</FieldError>}
        </Field>
        <dl className="dude-source-forms" aria-label="Accepted source forms">
          {FORMS.map(([label, form]) => <React.Fragment key={label}><dt>{label}</dt><dd>{form}</dd></React.Fragment>)}
        </dl>
        <div className="flex flex-col items-start gap-1 min-w-0">
          <Button type="submit" variant="default" disabled={Boolean(reason)} aria-describedby={noteId}
            data-import-request="">Request import</Button>
          <span id={noteId} className="dude-eyebrow" data-import-note="">{reason || READY_NOTE}</span>
        </div>
      </form>
      {status && <section className="dude-import-request" aria-labelledby={`${ids}-heading`} data-import-request-status="">
        <h3 id={`${ids}-heading`} className="dude-pack-metadata-heading">Import request</h3>
        <Notice focusRef={statusNode} role="group" narrow intent={INTENTS[status.phase] ?? 'info'}
          icon={IN_FLIGHT.includes(status.phase) ? <Spinner size="xs" aria-hidden="true" />
            : status.phase === 'waiting_permission' ? <MessageSquare className="size-4" aria-hidden="true" /> : undefined}
          aria-labelledby={titleId} aria-describedby={textId}
          data-import-status="" data-import-phase={status.phase}
          actions={permission && <Button variant="default" data-import-permission={permission.requestHandle}
            onClick={() => onPermission(status.receipt)}>Open Inbox</Button>}>
          <div role="status" aria-live="polite" aria-atomic="true" className="flex flex-col gap-1 min-w-0">
            <NoticeTitle id={titleId}>{phase[0]}</NoticeTitle>
            <div id={textId} className="flex flex-col gap-1 min-w-0">
              <span>{status.message || phase[1]}</span>
              {status.phase === 'applied' && <span>{NEW_SESSION}</span>}
            </div>
          </div>
        </Notice>
        {status.phase === 'applied' && ack?.outcome === 'applied' && <div className="flex flex-col items-start gap-1 min-w-0" data-import-show="">
          <Button variant="default" disabled={!show?.key} aria-describedby={showNote}
            onClick={() => show?.key && onShow(show.key)} data-import-show-button="">Show in Installed</Button>
          <span id={showNote} className="dude-eyebrow" role="status" aria-live="polite" data-import-show-note="">
            {show?.key ? SHOW_READY : show?.reason}
          </span>
        </div>}
        <dl className="dude-about-facts">
          <Row label="Requested source"><code className="dude-code">{status.source}</code></Row>
          {status.receipt && <Row label="Receipt"><code className="dude-code">{status.receipt}</code></Row>}
          {ack && <>
            <Row label="Dude's note"><span className="dude-prose">{ack.note}</span></Row>
            <Row label="File changes"><span><span className="font-semibold">{change[0]}</span> {change[1]}</span></Row>
            {ack.written.length > 0 && <Row label={`Written files (${ack.written.length})`} paths><PathList paths={ack.written} /></Row>}
            {ack.uncertain.length > 0 && <Row label={`Uncertain paths (${ack.uncertain.length})`} paths><PathList paths={ack.uncertain} /></Row>}
          </>}
        </dl>
        {(ack || !notSent) && <span className="dude-eyebrow">
          {ack ? 'Checked when Dude reported this result. Canvas does not watch these files afterward.'
            : 'Leaving Settings does not cancel this request, and nothing is sent again automatically.'}
        </span>}
      </section>}
    </div>
  </div>;
}
