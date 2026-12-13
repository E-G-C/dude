import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, Plus, X } from 'lucide-react';
import { Button } from './components/ui/button.jsx';
import { Field, FieldDescription, FieldError, FieldLabel } from './components/ui/field.jsx';
import { Input } from './components/ui/input.jsx';
import { Notice, NoticeTitle } from './components/ui/notice.jsx';
import { Spinner } from './components/ui/spinner.jsx';
import { cn } from './lib/utils.js';

/* ---------------------------------------------------------------- words and labels */

const SOURCES_INTRO = 'Sources are where Dude finds packs. Adding one installs nothing.';
const ADD_NOTE = 'Canvas reads the source once to check its pack catalog before saving it. Nothing is installed.';
const ADD_REASONS = {
  unavailable: 'The current workspace must be available to save a source. Nothing is sent.',
  disconnected: 'Canvas is reconnecting to the workspace. Nothing is saved until the connection is current.',
  config: 'The saved source list could not be read, so it cannot be changed here. Nothing was reset.',
  loading: 'Canvas is reading the saved source list. Add source becomes available when it has been read.',
};
const ADD_FIELD_NOTES = [
  'Public GitHub repositories only. Dude never asks for your GitHub password.',
  'Dude reads the location exactly as entered. One pack is a folder with its own pack.md. A folder of packs has pack folders directly inside it.',
  'Adding a source installs nothing. Installed packs can add agents and instructions, so add only sources you trust; every install asks for your permission first.',
  'Sources are saved with the project in .dude/metadata/pack-sources.md, so they can be committed and shared.',
];
// 096: what Add source's Location and Ref accept, in the approved mock's words.
const LOCATION_HINT = 'A public GitHub repository or GitHub folder, or a folder on this computer, that is one pack or a folder of packs.';
const REF_HINT = 'A branch or tag of a GitHub repository. Defaults to main, or to the ref in a GitHub folder URL. A local folder has no ref.';
const SOURCE_FORMS = [
  ['GitHub repository', 'https://github.com/<owner>/<repo>'],
  ['GitHub folder', 'https://github.com/<owner>/<repo>/tree/<ref>/<folder>'],
  ['Local folder', '<path to one pack or a folder of packs>'],
];
const URL_FORMS = 'Use a repository URL, https://github.com/<owner>/<repo>, or a folder URL, https://github.com/<owner>/<repo>/tree/<ref>/<folder>.';
const SHOW_NOTE = 'Show packs in Available lists this source\'s packs that are not installed.';
const REMOVE_NOTE = 'Remove takes this entry out of the saved list. It installs and uninstalls nothing.';
const READ_ONLY_NOTE = 'Read only. Built-in sources are derived from this installation and cannot be removed or edited here.';
const SAVED_FILE = '.dude/metadata/pack-sources.md';
const DEFAULT_LIMIT = 8;
// 084: Bundle upstream beside a local library, in the approved mock's words.
const UPSTREAM_DESCRIPTION = ' This development bundle has a local library, which stays the default catalog. Reload packs also reads Bundle upstream, and Available lists only its packs that Local library does not have.';
const UPSTREAM_FOUND_NOTE = 'Counts include names you already have installed or that Local library also has. Available lists only the others.';
const UPSTREAM_NONE_LISTED = 'Every pack here is installed or also in Local library.';

const packsWord = count => `${count} ${count === 1 ? 'pack' : 'packs'}`;
/**
 * How long the server reads a source Add names before it stops: a GitHub
 * repository's catalog within 30 seconds, and a folder within 5.
 */
const readingSeconds = location => (/^https:/i.test(location) ? 30 : 5);
/** The written-out type of a source: never an icon or a color alone. */
const sourceType = item => item.type === 'remote' ? 'GitHub' : 'Local folder';
/** Where a source is, in words: `GitHub E-G-C/dude` for Bundle upstream on GitHub, else its written-out type. */
export const sourcePlace = item => item.builtin === 'bundle-upstream' && item.repositoryName
  ? `GitHub ${item.repositoryName}` : sourceType(item);
/** `Local library - Local folder`, `owner/repo - GitHub`, `Bundle upstream - GitHub E-G-C/dude`. */
export const sourceLabel = item => `${item.name} - ${sourcePlace(item)}`;
/**
 * Where a source is, as one string: a folder's path, a repository's address, or
 * a GitHub folder's URL. Bundle upstream's folder is the catalog folder it is
 * read at, not part of its address.
 */
export const whereOf = item => item.type !== 'remote' ? item.location
  : item.folder && !item.builtin ? `${item.repository}/tree/${item.ref}/${item.folder}` : item.repository;
const scopeOf = item => item.scope === 'builtin' ? 'Built in' : 'This project';
/**
 * Bundle upstream beside a local library, which stays the default catalog (084):
 * a Reload reads it as one more source, and Available lists only its packs that
 * Local library does not have.
 */
export const besideLibrary = item => item?.builtin === 'bundle-upstream' && !item.default;

/**
 * What a source row says about its last read, from what the server projected:
 * read with a count, not read yet, or unavailable with the server's own reason.
 * Never a count it does not have.
 */
export function sourceStatus(item) {
  if (item.status === 'read') return { kind: 'read', text: `Read - ${packsWord(item.count)}` };
  if (item.status === 'unavailable') {
    return { kind: 'unavailable', text: `Unavailable - ${item.message || 'The source could not be read.'}`,
      reason: item.message || 'The source could not be read.' };
  }
  return { kind: 'unread', text: 'Not read' };
}

/** The Catalog word of the footer and the coverage notices: honest about partial and unread. */
export function catalogCoverageText(packs) {
  const state = packs?.coverage?.catalog?.state;
  if (state === 'not_read') return 'not read';
  if (state !== 'partial') return state || 'unavailable';
  const items = packs.sources?.items ?? [];
  const attempted = items.filter(item => item.status !== 'not_read').length;
  const failed = items.filter(item => item.status === 'unavailable').length;
  return packs.sources?.state === 'unavailable' ? 'partial (added sources unavailable)'
    : `partial (${failed} of ${attempted} sources unavailable)`;
}

/* ------------------------------------------------- 089: GitHub's refusals of pack reads */

export const GITHUB_RATE_TITLE = 'GitHub rate limit reached';
// Sources' warning while source rows show a rejected sign-in, and Add source's title for the same event.
const SIGN_IN_REJECTED_TITLE = 'GitHub rejected the sign-in';
const SIGN_IN_REJECTED_REASON = "GitHub rejected Dude's sign-in.";
const SIGN_IN_REJECTED_NOTE = 'GitHub rejected the sign-in Dude was using, so Dude signed out. Choose Reload packs to read these sources anonymously.';
// The local-folder route every rate-limit refusal names in full, in both sign-in states.
const LOCAL_ROUTE = "To read packs without GitHub's limit, add a local folder under Settings > Packs > Sources > Add source. The folder can be one pack or a folder of packs.";
const REFUSED = new Set(['rate_limited', 'credential_rejected']);
const refusedAs = (item, reason) => item.status === 'unavailable' && item.reason === reason;

/**
 * The one rate-limit guidance every refused GitHub pack read shows, in the
 * approved words, as text only: the limit, the next step for the allowance the
 * read used (`login` while signed in, null for the anonymous one), and the
 * local-folder route. `what` names the refused read. Nothing is ever retried.
 * @param {string | null} login @param {string} [what]
 */
export function rateLimitText(login, what = 'these reads') {
  return login
    ? `The GitHub allowance for @${login} is used up, so GitHub refused ${what}. Your other GitHub tools share this allowance. Nothing was retried. To continue, try again later. ${LOCAL_ROUTE}`
    : `GitHub's anonymous limit for your network address, 60 requests an hour, is used up, so it refused ${what}. Nothing was retried. To continue, sign in under Settings > Accounts, or try again later. ${LOCAL_ROUTE}`;
}
/** A refused source's or preview's short reason. @param {string | null} login */
export const rateLimitReason = login => (login ? `GitHub's rate limit for @${login} was reached.` : "GitHub's anonymous rate limit was reached.");

/**
 * Source rows with GitHub's refusals in the approved words instead of the
 * reader's own message: a rate limit names the allowance its read used, and a
 * rejected sign-in says so. Every other row, and a list without one, is unchanged.
 * @param {any[] | null | undefined} items @param {string | null} login
 */
export function withRefusals(items, login) {
  if (!items?.some(item => item.status === 'unavailable' && REFUSED.has(item.reason))) return items;
  return items.map(item => refusedAs(item, 'rate_limited') ? { ...item, message: rateLimitReason(login) }
    : refusedAs(item, 'credential_rejected') ? { ...item, message: SIGN_IN_REJECTED_REASON } : item);
}

/** The guidance, once each, for GitHub's refusals among these source rows. @param {any[]} items @param {string | null} login */
export function refusalNotes(items, login) {
  return [...(items.some(item => refusedAs(item, 'rate_limited')) ? [rateLimitText(login)] : []),
    ...(items.some(item => refusedAs(item, 'credential_rejected')) ? [SIGN_IN_REJECTED_NOTE] : [])];
}

/** Why Add source and Remove are unavailable under the normal guards, or null. */
export function sourceWriteReason(data, packs, loading) {
  const feed = data.needs;
  if (!feed || data.issues.needs || feed.coverage.state === 'unavailable') return ADD_REASONS.unavailable;
  if (!data.connected) return ADD_REASONS.disconnected;
  if (!packs?.sources) return loading ? ADD_REASONS.loading : ADD_REASONS.config;
  return packs.sources.state === 'current' ? null : ADD_REASONS.config;
}

/** The name a person would give the location they typed, for the announcement: a GitHub folder is owner/repo/folder. */
function typedName(location) {
  const repository = /^https:\/\/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/i.exec(location);
  if (repository) return `${repository[1]}/${repository[2]}`;
  const folder = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/tree\/[^/]+\/(.+?)\/?$/i.exec(location);
  if (folder) return `${folder[1]}/${folder[2]}/${folder[3]}`;
  return location.replace(/[\\/]+$/, '').split(/[\\/]/).at(-1) || location;
}

/** The installed packs a server refusal named, in the words of the advisory reason. */
export function blockersOf(list) {
  return { installed: list.filter(blocker => blocker.kind === 'installed').map(blocker => blocker.name) };
}
const inUse = uses => Boolean(uses.installed.length);
/** Why Remove is disabled while a source is in use: advisory, since the server decides at the write. */
function inUseReason(uses) {
  return `Cannot remove while in use. Installed from it: ${uses.installed.join(', ')}. Remove those installed packs first.`;
}

/**
 * Whether Show packs in Available can open this source's packs: only a source
 * that was read and still has a row in Available (`uninstalled`, which for
 * Bundle upstream beside a local library leaves out the packs that library also
 * has). Any other state says why, so the disabled control is never a dead end.
 */
function showPacksState(item, shown) {
  const status = sourceStatus(item);
  if (status.kind === 'unread') return { ok: false, why: 'Not read yet - choose Reload packs.' };
  if (status.kind === 'unavailable') return { ok: false, why: 'Unavailable - its packs are not listed.' };
  if (!item.count) return { ok: false, why: 'This source has no packs.' };
  if (!item.uninstalled) {
    return { ok: false, why: besideLibrary(item) ? UPSTREAM_NONE_LISTED : 'All packs from this source are installed.' };
  }
  if (!shown) return { ok: false, why: 'Available is not current. Choose Reload packs.' };
  return { ok: true };
}

/* ----------------------------------------------------------------- Add: input checks */

// The same refusals the route makes of the typed text, with the reason a person
// can act on. The typed text is never changed, and the server remains the validator.
function locationProblem(raw) {
  const value = raw.trim();
  if (!value) return 'Enter a GitHub repository URL or a local folder.';
  if (/[\p{Cc}\u2028\u2029]/u.test(value)) return 'Remove line breaks, tabs, and other control characters. The location must be a single line.';
  if (typeof value.isWellFormed === 'function' && !value.isWellFormed()) return 'Remove characters that are not valid text.';
  const bytes = new TextEncoder().encode(value).length;
  if (bytes > 2048) return `This location is ${bytes.toLocaleString('en-US')} UTF-8 bytes. The limit is 2,048, and nothing was shortened.`;
  if (/^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+:/.test(value) || /^ssh:/i.test(value)) return 'SSH addresses are not supported. Use an https://github.com/<owner>/<repo> URL.';
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]+):/.exec(value);
  if (!scheme) return '';
  const name = scheme[1].toLowerCase();
  if (name === 'file') return 'Enter the folder path itself, without file://.';
  if (name !== 'https') return name === 'http' ? 'Use an https:// URL. http:// is not supported.' : 'Use an https://github.com/<owner>/<repo> URL. Other transports are not supported.';
  const rest = value.slice(scheme[0].length);
  if (!rest.startsWith('//')) return 'Enter the complete https:// GitHub URL.';
  const authority = rest.slice(2).split(/[/?#\\]/)[0];
  if (authority.includes('@')) return 'Remove the user name or password from the URL. Dude never sends a user name or password taken from a source address.';
  if (authority.includes(':')) return 'Remove the port number from the URL.';
  if (authority.toLowerCase() !== 'github.com') return 'Use a github.com repository URL. Other hosts are not supported.';
  if (/\\|%2f|%5c/i.test(value)) return 'Remove backslashes and encoded slashes (%2F or %5C) from the URL.';
  if (value.includes('?')) return 'Remove the query, the part that starts with ?.';
  if (value.includes('#')) return 'Remove the fragment, the part that starts with #.';
  const path = rest.slice(2 + authority.length).split('/').filter(Boolean);
  // A repository, or a folder in one at a ref. A file link or a bare tree/<ref> is refused.
  if (path.length === 2 || (path.length >= 5 && path[2] === 'tree')) return '';
  return URL_FORMS;
}
function refProblem(ref, location) {
  if (!ref) return '';
  if (!/^https:/i.test(location.trim())) return 'A local folder has no ref. Clear this field.';
  if (ref.length > 128) return 'A ref can have at most 128 characters.';
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(ref)) return 'Start the ref with a letter or digit, and use only letters, digits, periods, underscores, slashes, and hyphens.';
  if (ref.includes('..')) return 'A ref cannot contain two periods in a row (..).';
  return '';
}

/**
 * How the route's refusal of an Add is shown. Every one leaves the saved list
 * unchanged and stays inside the dialog with what was typed. The two that need a
 * fresh read offer it as an action, never a replay of the write. `login` is the
 * allowance the server's read used (089), which words a rate limit.
 */
function refusalOf({ code, message }, sources, key, location, login = null) {
  const nothing = 'Nothing was saved.';
  switch (code) {
    case 'invalid_location': case 'credentials': return { field: 'location', message };
    case 'invalid_ref': case 'ref_not_applicable': return { field: 'ref', message };
    case 'local_missing': return { intent: 'error', title: 'Folder not found',
      text: `No folder was found at this location. Check the path to the pack or folder of packs. ${nothing}` };
    case 'local_layout': case 'missing_catalog': return { intent: 'error', title: 'No packs found',
      text: `Dude found no pack.md at this location or in the folders directly inside it. Enter the pack's own folder, or the folder that holds the packs. ${nothing}` };
    case 'bad_metadata': return { intent: 'error', title: 'A pack\'s metadata could not be read', text: `${message} ${nothing}` };
    case 'unreachable': return { intent: 'error', title: 'Could not read the repository',
      text: `It may be private, may not exist, or could not be reached. Dude reads public GitHub repositories only, even while you are signed in. ${nothing}` };
    // 089: GitHub refused the read: its rate limit, the sign-in it used, or a sign-out that stopped it.
    case 'rate_limited': return { intent: 'warning', title: GITHUB_RATE_TITLE, text: `${rateLimitText(login, 'the read')} ${nothing}` };
    case 'credential_rejected': return { intent: 'warning', title: SIGN_IN_REJECTED_TITLE,
      text: `GitHub rejected the sign-in Dude was using, so Dude signed out. ${nothing} Add the source again to read it anonymously.` };
    case 'cancelled': return { intent: 'warning', title: 'The source was not added', text: message || `The read stopped. ${nothing}` };
    case 'own_library': return { intent: 'warning', title: 'Already listed',
      text: 'This is this workspace\'s own library, already listed as Local library. Built-in sources are not added twice.' };
    case 'duplicate': {
      const existing = sources?.items.find(item => item.key === key);
      return { intent: 'warning', title: 'Already listed', text: !existing ? `This source is already configured. ${nothing}`
        : existing.scope === 'builtin' ? `This is the ${existing.name}, a built-in source that bundle upgrade manages. Built-in sources are not added twice.`
          : `${existing.name} is already added to this project. A source is identified by its repository or folder, so a different ref is not a second source. ${nothing}` };
    }
    case 'limit': return { intent: 'warning', title: 'Source limit reached',
      text: `This project has ${sources?.limit ?? DEFAULT_LIMIT} of ${sources?.limit ?? DEFAULT_LIMIT} sources. Remove one before adding another. ${nothing}` };
    case 'timeout': return { intent: 'error', title: 'Reading timed out',
      text: `Reading took longer than ${readingSeconds(location)} seconds, so it was stopped. ${nothing} Try again when the source responds faster.` };
    case 'cleanup_unconfirmed': return { intent: 'error', title: 'Reading could not be stopped cleanly', text: `${message} ${nothing}` };
    case 'sources_changed': return { intent: 'warning', title: 'The source list changed', reload: true,
      text: `Another tab or person changed the saved source list after Canvas last read it. ${nothing} Choose Reload packs to read the current list, then add the source again.` };
    case 'sources_unavailable': return { intent: 'error', title: 'Saved sources unavailable', text: `${message} ${ADD_REASONS.config}` };
    case 'workspace_changed': case 'identity_mismatch': return { intent: 'error', title: 'The workspace changed',
      text: `${message} ${nothing} Reload packs, then add the source again.` };
    case 'write_failed': return { intent: 'error', title: 'The source could not be saved', text: `${message} ${nothing}` };
    case 'connection_lost': return { intent: 'warning', title: 'The response was lost', lost: true,
      text: 'Canvas cannot tell whether the source was saved. Read again to check the saved list before adding it again. Nothing is retried automatically.' };
    default: return { intent: 'error', title: 'The source was not added', text: `${message || 'The provider could not complete this operation.'} ${nothing}` };
  }
}

/* ------------------------------------------------------------------ shared pieces */

// A native modal keeps focus inside, but a wrap makes Tab behave the same in
// every host, as the pack action dialog does; inputs are stops too.
function trapFocus(event, dialog) {
  if (event.key !== 'Tab') return;
  const stops = [...dialog.querySelectorAll('button:not(:disabled):not([tabindex="-1"]), input:not(:disabled):not([tabindex="-1"]), summary, [tabindex="0"]:not(:disabled):not([aria-disabled="true"])')]
    .filter(node => !node.disabled && node.getAttribute('aria-disabled') !== 'true' && node.getClientRects().length);
  if (!stops.length) { event.preventDefault(); return; }
  const first = stops[0], last = stops.at(-1);
  if (!stops.includes(document.activeElement)) { event.preventDefault(); (event.shiftKey ? last : first).focus(); }
  else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}

/**
 * Backdrop dismissal needs a full press and release on the backdrop. A press that
 * began inside the dialog, such as selecting text in an input and releasing
 * outside, must never close it or lose what was typed. `blocked` is true while a
 * source is being read.
 */
function backdropHandlers(dialog, blocked, dismiss) {
  const outside = event => {
    const box = dialog.current.getBoundingClientRect();
    return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
  };
  const pressed = { current: false };
  return {
    onPointerDown: event => { pressed.current = event.target === dialog.current && outside(event); },
    onClick: event => {
      const started = pressed.current;
      pressed.current = false;
      if (started && !blocked && event.target === dialog.current && outside(event)) dismiss();
    },
  };
}

function Glyph({ kind }) {
  return kind === 'read' ? <CheckCircle2 className="dude-source-glyph" aria-hidden="true" />
    : kind === 'unavailable' ? <AlertTriangle className="dude-source-glyph dude-source-glyph-warn" aria-hidden="true" />
      : <Info className="dude-source-glyph" aria-hidden="true" />;
}

function CellLabel({ children }) {
  return <span className="dude-pack-cell-label">{children}</span>;
}

// A location wraps between path segments instead of inside one when it can.
function Breakable({ text }) {
  const parts = text.split(/(?<=[/\\])/);
  return <>{parts.map((part, index) => <React.Fragment key={index}>{index > 0 && <wbr />}{part}</React.Fragment>)}</>;
}

function SourceCell({ item }) {
  return <span className="dude-source-stack"><span className="font-semibold">{item.name}</span>
    <span className="dude-pack-row-note">{sourceType(item)}</span></span>;
}
function WhereCell({ item }) {
  const ref = item.type === 'remote' ? item.ref : null;
  return <span className="dude-source-stack"><span><CellLabel>Location</CellLabel>{' '}<code className="dude-source-where"><Breakable text={whereOf(item)} /></code>
    {ref && <code className="dude-source-where dude-source-ref">Ref {ref}</code>}</span></span>;
}
function StatusCell({ item }) {
  const status = sourceStatus(item);
  return <><CellLabel>Status</CellLabel>{' '}<span className="dude-source-status"><Glyph kind={status.kind} />
    <span>{status.text}</span></span></>;
}
function ScopeCell({ item }) {
  return <><CellLabel>Scope</CellLabel>{' '}<span>{scopeOf(item)}</span></>;
}
const SOURCE_COLUMNS = [
  { columnId: 'source', header: 'Source', renderCell: item => <SourceCell item={item} /> },
  { columnId: 'where', header: 'Location and ref', renderCell: item => <WhereCell item={item} /> },
  { columnId: 'status', header: 'Status', renderCell: item => <StatusCell item={item} /> },
  { columnId: 'scope', header: 'Scope', renderCell: item => <ScopeCell item={item} /> },
];
const sourceRowLabel = item => {
  const ref = item.type === 'remote' ? item.ref : null;
  return `${item.name}. ${sourceType(item)}. ${whereOf(item)}${ref ? `, ref ${ref}` : ''}. ${sourceStatus(item).text}. ${scopeOf(item)}.`;
};

/**
 * One Notice for an outcome: its title and words are one live announcement,
 * and a source's outcome is never conveyed by color or an icon alone.
 */
function Outcome({ barRef, intent, title, text, children, actions, reading = false, ...rest }) {
  const ids = useId();
  return <Notice focusRef={barRef} role="group" intent={intent} className="dude-source-outcome"
    icon={reading ? <Spinner size="xs" aria-hidden="true" /> : undefined}
    aria-labelledby={`${ids}-title`} aria-describedby={`${ids}-text`} actions={actions} {...rest}>
    <div role="status" aria-live="polite" aria-atomic="true" className="flex flex-col gap-1 min-w-0">
      <NoticeTitle id={`${ids}-title`}>{title}</NoticeTitle>
      <div id={`${ids}-text`} className="flex flex-col gap-1 min-w-0"><span>{text}</span>{children}</div>
    </div>
  </Notice>;
}

/* --------------------------------------------------------------------- Add source */

/**
 * The form, mounted only while the dialog is open, so what was typed lives and
 * dies with the dialog. Every refusal stays here with the typed Location and Ref.
 */
function AddSourceForm({ data, packs, reason, onReading, onSaved, onReload, locationRef, ids }) {
  const [location, setLocation] = useState(''), [ref, setRef] = useState('');
  const [errors, setErrors] = useState({ location: '', ref: '' });
  const [status, setStatus] = useState(null);
  const refInput = useRef(null), bar = useRef(null);
  const reading = status?.phase === 'reading';
  const sources = packs?.sources;
  // The saved list revision the last submit used: a lost response is compared to it after a fresh read.
  const submittedRevision = useRef(null);
  useLayoutEffect(() => { if (status) bar.current?.focus({ preventScroll: true }); }, [status]);

  const submit = async event => {
    event.preventDefault();
    if (reason || reading || status?.phase === 'rereading') return;
    const where = location.trim(), tracked = ref.trim();
    const problems = { location: locationProblem(where), ref: refProblem(tracked, where) };
    setErrors(problems);
    if (problems.location || problems.ref) { (problems.location ? locationRef : refInput).current?.focus(); return; }
    submittedRevision.current = sources?.sourcesRevision ?? null;
    setStatus({ phase: 'reading', intent: 'info', title: 'Reading the source',
      text: `Checking that its pack catalog can be read. Nothing is installed, and nothing is saved until the read succeeds. Reading stops after ${readingSeconds(where)} seconds.` });
    onReading(true);
    const result = await data.addSource({ location: where, ref: tracked });
    onReading(false);
    if (result.ok) { onSaved({ ...result, location: where, name: typedName(where) }); return; }
    // 089: a rate limit is worded for the allowance the server's read used.
    const refused = refusalOf(result, sources, result.key, where, result.githubLogin ?? null);
    if (refused.field) { setStatus(null); setErrors({ location: '', ref: '', [refused.field]: refused.message });
      (refused.field === 'ref' ? refInput : locationRef).current?.focus(); return; }
    setStatus({ phase: 'refused', ...refused });
  };
  // Both recovery actions read current state through an explicit Reload; neither replays the save.
  const reread = async lost => {
    setStatus(previous => ({ ...previous, phase: 'rereading', actions: undefined }));
    const committed = await onReload();
    if (!committed) {
      setStatus({ phase: 'refused', intent: 'error', title: 'The saved sources could not be read again',
        text: 'Pack information could not be read. Nothing was saved or changed. Choose Reload packs to try again.' });
      return;
    }
    const changed = committed.sources?.sourcesRevision !== submittedRevision.current;
    setStatus({ phase: 'info', intent: 'info', title: lost ? 'Read again' : 'Reloaded',
      text: lost ? (changed ? 'The saved source list was read again, and it has changed since this request. Check the Sources table for this source before adding it again. Nothing is retried automatically.'
        : 'The saved source list was read again and has not changed, so this source was not added. You can add it again.')
        : 'Pack sources were read again. Add the source again if it is still missing.' });
  };
  const clear = which => { setErrors(previous => ({ ...previous, [which]: '' })); };

  const actions = status?.phase === 'refused' && (status.reload || status.lost)
    ? <Button variant="default" onClick={() => reread(Boolean(status.lost))}>{status.lost ? 'Read again' : 'Reload packs'}</Button> : null;

  return <form id={ids.form} className="flex flex-col gap-3 min-w-0" onSubmit={submit} noValidate data-source-form="">
    {status && <Outcome barRef={bar} intent={status.phase === 'rereading' ? 'info' : status.intent} reading={status.phase === 'reading' || status.phase === 'rereading'}
      title={status.phase === 'rereading' ? 'Reading pack sources' : status.title}
      text={status.phase === 'rereading' ? 'Reading the saved source list again. Nothing is saved or replayed.' : status.text}
      actions={actions} data-source-add-status="" data-source-add-phase={status.phase} />}
    <Field invalid={Boolean(errors.location) || undefined} data-invalid={errors.location ? '' : undefined}>
      <FieldLabel htmlFor={`${ids.form}-location`}>Location</FieldLabel>
      <Input ref={locationRef} id={`${ids.form}-location`} className="min-w-0 w-full" value={location}
        placeholder="GitHub repository URL or local folder" autoComplete="off" autoCapitalize="off" spellCheck={false}
        readOnly={reading} aria-invalid={errors.location ? 'true' : undefined} data-source-location=""
        onChange={event => { setLocation(event.target.value); clear('location'); }} />
      <FieldDescription>{LOCATION_HINT}</FieldDescription>
      {errors.location && <FieldError>{errors.location}</FieldError>}
    </Field>
    <dl className="dude-source-forms" aria-label="Accepted source forms">
      {SOURCE_FORMS.map(([term, form]) => <React.Fragment key={term}><dt>{term}</dt><dd><Breakable text={form} /></dd></React.Fragment>)}
    </dl>
    <Field invalid={Boolean(errors.ref) || undefined} data-invalid={errors.ref ? '' : undefined}>
      <FieldLabel htmlFor={`${ids.form}-ref`}>Ref (optional)</FieldLabel>
      <Input ref={refInput} id={`${ids.form}-ref`} className="min-w-0 w-full dude-short-control" value={ref} placeholder="main"
        autoComplete="off" autoCapitalize="off" spellCheck={false} readOnly={reading}
        aria-invalid={errors.ref ? 'true' : undefined} data-source-ref=""
        onChange={event => { setRef(event.target.value); clear('ref'); }} />
      <FieldDescription>{REF_HINT}</FieldDescription>
      {errors.ref && <FieldError>{errors.ref}</FieldError>}
    </Field>
  </form>;
}

function AddSourceDialog({ open, reading, reason, onClose, ...form }) {
  const ids = useId();
  const dialog = useRef(null), locationRef = useRef(null);
  const names = { heading: `${ids}-heading`, note: `${ids}-note`, form: `${ids}-form` };
  const sources = form.packs?.sources;
  useLayoutEffect(() => {
    const node = dialog.current;
    if (open && !node.open) { node.showModal(); locationRef.current?.focus({ preventScroll: true }); }
    else if (!open && node.open) node.close();
  }, [open]);
  const dismiss = () => { if (!reading) onClose(); };
  return <dialog ref={dialog} className="dude-pack-dialog" aria-labelledby={names.heading}
    aria-describedby={names.note} data-source-add-dialog=""
    onCancel={event => { event.preventDefault(); dismiss(); }}
    onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(); }
      else trapFocus(event, dialog.current);
    }}
    {...backdropHandlers(dialog, reading, dismiss)}>
    {open && <>
      <header className="dude-pack-detail-header">
        <div className="flex-1 min-w-0"><span className="dude-eyebrow">Pack sources</span>
          <h2 id={names.heading} className="dude-subheading">Add source</h2></div>
        <Button variant="subtle" size="icon-sm" aria-label="Close without adding" aria-describedby={names.note}
          disabled={reading} data-source-add-close="" onClick={dismiss}>
          <X aria-hidden="true" />
        </Button>
      </header>
      <div className="dude-pack-detail-body" tabIndex={0} role="region" aria-label="Add source form">
        <AddSourceForm {...form} reason={reason} locationRef={locationRef} ids={names} />
        <span id={names.note} className="dude-eyebrow" data-source-add-note="">{reason || ADD_NOTE}</span>
        <ul className="dude-form-notes">
          {ADD_FIELD_NOTES.map(note => <li key={note}>{note}</li>)}
          <li>{`You can add up to ${sources?.limit ?? DEFAULT_LIMIT} sources. ${sources?.state === 'current'
            ? `${sources.items.filter(item => item.scope === 'project').length} added.` : 'The saved list could not be read.'}`}</li>
        </ul>
      </div>
      <footer className="dude-pack-detail-footer dude-source-dialog-footer">
        <Button disabled={reading} aria-describedby={names.note} data-source-add-cancel="" onClick={dismiss}>Cancel</Button>
        <Button type="submit" form={names.form} variant="default" disabled={Boolean(reason) || reading}
          aria-describedby={names.note} data-source-add-submit="">Add source</Button>
      </footer>
    </>}
  </dialog>;
}

/* ---------------------------------------------------------------------- the panel */

/**
 * A warning above the Sources table for what GitHub refused in the last Reload
 * (089), in the mock's note position, title and words only.
 */
function RefusalNote({ title, text, ...rest }) {
  return <div className="dude-github-rate-note" {...rest}>
    <Notice intent="warning" narrow title={title}>
      <div>{text}</div>
    </Notice>
  </div>;
}

/**
 * The Sources view: built-ins, then the sources this project added, in the
 * Installed/Available table pattern, with no filters and no pager. The
 * server's opaque keys are the row identity, selection and focus-return keys,
 * so two folders with one name stay two rows. Add source opens a native
 * modal; selection, details and removal belong to Settings, which owns the one
 * shared details pane. Above the table, after any refusal GitHub gave the last
 * Reload, one line says where the session's GitHub sign-in is managed (089);
 * its Settings > Accounts calls `onAccounts`, which opens that section and
 * starts nothing.
 */
export function SourcesPanel({ id, labelledBy, shown, data, packs, loading, rows, selectedKey, onSelect, note, onNote,
  onAdded, noteRef, scrollRef, headingRef, addRef, onAccounts }) {
  const ids = useId();
  const [adding, setAdding] = useState(false), [reading, setReading] = useState(false);
  const returnFocus = useRef(false);
  const sources = packs?.sources;
  const reason = sourceWriteReason(data, packs, loading);
  const added = rows.filter(item => item.scope === 'project');
  const unreadable = sources?.state === 'unavailable';
  const unread = packs?.coverage?.catalog?.state === 'not_read';
  const limit = sources?.limit ?? DEFAULT_LIMIT;
  // 089: what GitHub refused in the last Reload, with the allowance that read used,
  // stays until the next one. A sign-in change rereads nothing and clears nothing.
  const login = packs?.discovery?.githubLogin ?? null;
  const rateLimited = rows.some(item => refusedAs(item, 'rate_limited'));
  const rejected = rows.some(item => refusedAs(item, 'credential_rejected'));

  // Closing returns focus to the trigger once the modal has gone and Add source is enabled again.
  useLayoutEffect(() => {
    if (adding || !returnFocus.current) return;
    returnFocus.current = false;
    const trigger = addRef.current;
    if (trigger?.isConnected && !trigger.disabled && trigger.getClientRects().length) trigger.focus({ preventScroll: true });
    else headingRef.current?.focus({ preventScroll: true });
  }, [adding, addRef, headingRef]);

  const close = () => { returnFocus.current = true; setAdding(false); setReading(false); };
  const saved = result => {
    onNote({ intent: 'success', title: 'Added',
      text: `${result.name} was saved with this project. Found ${packsWord(result.count)}. Nothing was installed; its packs now appear under Available.` });
    close();
    onAdded(result);
  };

  return <>
    <div role="tabpanel" id={id} aria-labelledby={labelledBy} hidden={!shown} className="dude-pack-panel" data-sources-panel="">
      <div className="dude-pack-toolbar dude-sources-toolbar" data-sources-toolbar="">
        <Button ref={addRef} variant="default" disabled={Boolean(reason)} aria-haspopup="dialog"
          aria-describedby={`${ids}-note`} data-sources-add="" onClick={() => setAdding(true)}>
          <Plus data-icon="inline-start" aria-hidden="true" />
          Add source
        </Button>
        <span id={`${ids}-note`} className="dude-eyebrow" data-sources-note="">{reason || SOURCES_INTRO}</span>
      </div>
      <h2 ref={headingRef} className="dude-visually-hidden" tabIndex={-1}>Pack sources</h2>
      <div ref={scrollRef} className="dude-pack-scroll" data-sources-scroll="" aria-busy={loading}>
        {note && <div className="dude-source-note">
          <Outcome barRef={noteRef} intent={note.intent} title={note.title} text={note.text} data-source-status=""
            data-source-status-title={note.title} />
        </div>}
        {unreadable && <div className="dude-pack-read-notice" role="status" data-sources-coverage="">
          <span className="font-semibold">Added sources are unavailable</span>
          <span>The saved source list, {SAVED_FILE}, could not be read. It is not treated as empty, and nothing was reset.
            {sources.message ? ` ${sources.message}.` : ''} Fix or restore the file, then choose Reload packs.</span>
        </div>}
        {!unreadable && unread && <div className="dude-pack-read-notice" role="status" data-sources-coverage="">
          <span className="font-semibold">Catalog: not read</span>
          <span>Nothing is read until you choose Reload packs, so no source shows a pack count yet.</span>
        </div>}
        {rateLimited && <RefusalNote title={GITHUB_RATE_TITLE} text={rateLimitText(login)} data-sources-rate-limit="" />}
        {rejected && <RefusalNote title={SIGN_IN_REJECTED_TITLE} text={SIGN_IN_REJECTED_NOTE} data-sources-rejected="" />}
        <p className="dude-sources-accounts" data-sources-accounts-note="">GitHub sign-in is managed in <span role="button" tabIndex={0}
          className="dude-link dude-padded-link cursor-pointer" onClick={onAccounts}
          onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onAccounts(); } }}
          data-sources-accounts=""><span className="dude-padded-link-target">Settings &gt; Accounts</span></span>.</p>
        {shown && (rows.length ? <div role="grid" aria-label="Pack sources" className="min-w-0">
          <div role="rowgroup" className="dude-pack-table-header">
            <div role="row">
              {SOURCE_COLUMNS.map(col => <div key={col.columnId} role="columnheader"
                className={cn('dude-pack-cell', `dude-source-col-${col.columnId}`)}>
                {col.header}
              </div>)}
            </div>
          </div>
          <div role="rowgroup">
            {rows.map((item, rowIndex) => <div key={item.key} role="row" tabIndex={0} data-source-row={item.key}
              aria-label={sourceRowLabel(item)} aria-selected={selectedKey === item.key}
              className={cn('dude-pack-row', selectedKey === item.key && 'dude-work-selected')}
              onClick={() => onSelect(item.key)}
              onKeyDown={event => {
                if (event.target !== event.currentTarget) return;
                if (event.key === 'Enter') { event.preventDefault(); onSelect(item.key); }
                else if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
                  event.preventDefault();
                  const all = [...event.currentTarget.parentElement.querySelectorAll('[role="row"]')];
                  const next = event.key === 'Home' ? 0 : event.key === 'End' ? all.length - 1
                    : Math.max(0, Math.min(all.length - 1, rowIndex + (event.key === 'ArrowDown' ? 1 : -1)));
                  all[next]?.focus();
                }
              }}>
              {SOURCE_COLUMNS.map(col => <div key={col.columnId} role="gridcell"
                className={cn('dude-pack-cell', `dude-source-col-${col.columnId}`)}>
                {col.renderCell(item)}
              </div>)}
            </div>)}
          </div>
        </div> : <div className="dude-empty" data-sources-empty="">
          <span className="font-semibold">{loading ? 'Pack sources loading' : 'Pack sources unavailable'}</span>
          <span>This is not a confirmed empty list.</span>
        </div>)}
        {shown && !unreadable && rows.length > 0 && !added.length && <div className="dude-empty" data-sources-no-added="">
          <span className="font-semibold">No sources added yet</span>
          <span>Choose Add source to add a public GitHub repository or a local folder. Nothing is listed here until you do.</span>
        </div>}
      </div>
      <div className="dude-sources-foot">
        <p className="dude-pack-metrics m-0" data-sources-count="">
          {rows.length ? `${rows.length} ${rows.length === 1 ? 'source' : 'sources'} · ${rows.length - added.length} built in · ${
            unreadable ? 'added sources unavailable' : `${added.length} of ${limit} added`}` : 'Count unavailable'}
        </p>
      </div>
    </div>
    <AddSourceDialog open={adding} reading={reading} reason={reason} data={data} packs={packs} onReading={setReading}
      onSaved={saved} onClose={close} onReload={() => data.reloadPacks()} />
  </>;
}

/* ---------------------------------------------------------------- source details */

const PACKS_FOUND_NOTE = 'Counts include names you already have installed. Available lists only names that are not installed.';

/**
 * The details after the heading, in the one order every details view keeps
 * (FR-075): a coverage notice when present, the description, the actions with
 * their reason or a read-only note, then the facts. Nothing follows the facts: a
 * source has no provenance, files, or documents, and no link to its repository.
 */
export function SourceBody({ item, sources, shown, uses, reason: writeReason, onShow, onRemove, removeRef, reasonRef }) {
  const ids = useId();
  const status = sourceStatus(item), show = showPacksState(item, shown), builtin = item.scope === 'builtin';
  const blocked = builtin ? null : writeReason || (inUse(uses) ? inUseReason(uses) : null);
  const reasons = [...new Set([show.ok ? '' : show.why, blocked || ''].filter(Boolean))];
  const open = item.uninstalled, beside = besideLibrary(item);
  const installed = item.installedNames;
  const unlisted = sources?.unmatched?.unlisted ?? 0, unknown = sources?.unmatched?.unknown ?? 0;
  const ref = item.type === 'remote' ? item.ref : null;
  return <>
    {(status.kind === 'unread' || status.kind === 'unavailable') && <div className="dude-pack-read-notice" data-source-notice="">
      <span className="font-semibold">{status.kind === 'unread' ? 'Status: not read' : 'Status: unavailable'}</span>
      <span>{status.kind === 'unread' ? 'Choose Reload packs to read this source. Until then its packs are unknown.'
        : `This source could not be read: ${status.reason} Its packs are not listed under Available.`}</span>
    </div>}
    <p className="dude-prose" data-source-description="">
      {item.builtin === 'local-library' ? <>The folder <code className="dude-code">{item.location}</code> in this development bundle. It is derived from this installation each time, so it cannot be edited here.</>
        : builtin ? <>{item.folder ? <>The folder <code className="dude-code">{item.folder}</code> in the public GitHub repository </> : 'The public GitHub repository '}<code className="dude-code">{item.repository}</code> at ref <code className="dude-code">{ref}</code>. It is derived from this
          installation each time and managed by bundle upgrade, so it cannot be edited here.{item.default
            ? ' This installation has no local library, so Bundle upstream supplies the default catalog.'
            : UPSTREAM_DESCRIPTION}</>
          : item.type === 'remote' ? <>{item.folder ? <>The folder <code className="dude-code">{item.folder}</code> in the public GitHub repository </> : 'The public GitHub repository '}<code className="dude-code">{item.repository}</code>, tracked at ref <code className="dude-code">{ref}</code>.
            Added to this project, so it is saved with the project and can be committed and shared.</>
            : <>The folder <code className="dude-code">{item.location}</code> on this computer.
              Added to this project, so it is saved with the project and can be committed and shared.</>}
    </p>
    <div className="flex flex-col gap-1 min-w-0">
      <div className="flex flex-wrap items-center gap-2 pt-2" data-source-actions="">
        <Button disabled={!show.ok} aria-describedby={`${ids}-reason`} data-source-show="" onClick={() => onShow(item.key)}>Show packs in Available</Button>
        {!builtin && <Button ref={removeRef} disabled={Boolean(blocked)} aria-label={`Remove ${item.name}`}
          aria-describedby={`${ids}-reason`} data-source-remove="" onClick={event => onRemove(item, event.currentTarget)}>Remove</Button>}
      </div>
      <span id={`${ids}-reason`} ref={reasonRef} tabIndex={-1} className="dude-eyebrow" data-source-reason="">
        {reasons.join(' ') || (builtin ? SHOW_NOTE : `${SHOW_NOTE} ${REMOVE_NOTE}`)}
      </span>
      {builtin && <span className="dude-eyebrow" data-source-readonly="">{READ_ONLY_NOTE}</span>}
    </div>
    <dl className="dude-pack-metadata">
      <dt>Status</dt><dd>{status.text}</dd>
      <dt>Packs found</dt>
      <dd className="flex flex-col gap-1 min-w-0">{item.status === 'read' ? <>
        <span>{!item.count ? '0' : beside ? `${item.count} (${open ? `${open} in Available` : 'none in Available'})`
          : open === item.count ? `${item.count} (none installed)` : open === 0 ? `${item.count} (all installed)`
            : `${item.count} (${open} not installed)`}</span>
        {item.count > 0 && <span className="dude-eyebrow">{beside ? UPSTREAM_FOUND_NOTE : PACKS_FOUND_NOTE}</span>}</> : 'Unknown'}</dd>
      <dt>Installed from this source</dt>
      <dd className="flex flex-col gap-1 min-w-0">{installed === null ? 'Unavailable' : <span>{installed.length ? `${installed.length}: ${installed.join(', ')}` : '0'}</span>}
        {unlisted > 0 && <span className="dude-eyebrow">{`${unlisted} installed ${unlisted === 1 ? 'pack records' : 'packs record'} an unlisted source.`}</span>}
        {unknown > 0 && <span className="dude-eyebrow">{`${unknown} installed ${unknown === 1 ? 'pack has' : 'packs have'} a source record that could not be matched.`}</span>}</dd>
      <dt>Saved in</dt>
      <dd>{builtin ? `Not saved. Derived from this installation each time.${item.builtin === 'bundle-upstream' ? ' Managed by bundle upgrade.' : ''}${item.default ? ' Default catalog.' : ''}`
        : <code className="dude-code">{SAVED_FILE}</code>}</dd>
    </dl>
  </>;
}

/* ------------------------------------------------------------------ source removal */

/**
 * The Remove confirmation. A removal the server refuses stays here, naming every
 * blocker; nothing was changed, and the same answer is shown behind it as the
 * advisory reason. The dialog keeps its state in Settings, which owns the details
 * it returns focus to.
 */
export function RemoveSourceDialog({ source, busy, refusal, onConfirm, onClose, onReload }) {
  const ids = useId();
  const dialog = useRef(null), bar = useRef(null), cancel = useRef(null);
  const open = Boolean(source);
  useLayoutEffect(() => {
    const node = dialog.current;
    if (open && !node.open) { node.showModal(); cancel.current?.focus({ preventScroll: true }); }
    else if (!open && node.open) node.close();
  }, [open]);
  useLayoutEffect(() => { if (refusal) bar.current?.focus({ preventScroll: true }); }, [refusal]);
  const dismiss = () => { if (!busy) onClose(); };
  const ref = source?.type === 'remote' ? source.ref : null;
  return <dialog ref={dialog} className="dude-pack-dialog" aria-labelledby={`${ids}-title`}
    aria-describedby={`${ids}-text`} data-source-remove-dialog=""
    onCancel={event => { event.preventDefault(); dismiss(); }}
    onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(); }
      else trapFocus(event, dialog.current);
    }}
    {...backdropHandlers(dialog, busy, dismiss)}>
    {source && <>
      <header className="dude-pack-detail-header">
        <div className="flex-1 min-w-0"><span className="dude-eyebrow">Remove source</span>
          <h2 id={`${ids}-title`} className="dude-subheading">Remove {source.name}?</h2></div>
        <Button variant="subtle" size="icon-sm" aria-label="Close without removing" disabled={busy} onClick={dismiss}>
          <X aria-hidden="true" />
        </Button>
      </header>
      <div className="dude-pack-detail-body" tabIndex={0} role="region" aria-label="Remove source">
        {refusal && <Outcome barRef={bar} intent="error" title={refusal.title} text={refusal.text}
          actions={refusal.reload ? <Button variant="default" onClick={onReload}>{refusal.lost ? 'Read again' : 'Reload packs'}</Button> : null}
          data-source-remove-status="">
          {refusal.blockers && refusal.blockers.installed.length > 0 && <div className="flex flex-col gap-1 min-w-0">
            <span className="font-semibold">Installed packs recorded from this source ({refusal.blockers.installed.length})</span>
            <ul className="dude-form-notes">{refusal.blockers.installed.map(name => <li key={name}>{name}</li>)}</ul></div>}
        </Outcome>}
        {!refusal?.blockers && <p id={`${ids}-text`} className="dude-prose">
          This removes the source from this project&apos;s saved source list. Packs already installed from it stay installed, no files are deleted,
          and its packs no longer appear under Available. You can add it again later.</p>}
        {refusal?.blockers && <span id={`${ids}-text`} hidden>Nothing was changed.</span>}
        <dl className="dude-pack-metadata">
          <dt>Type</dt><dd>{sourceType(source)}</dd>
          <dt>Location</dt><dd><code className="dude-code">{whereOf(source)}</code></dd>
          {ref && <><dt>Ref</dt><dd><code className="dude-code">{ref}</code></dd></>}
        </dl>
      </div>
      <footer className="dude-pack-detail-footer dude-source-dialog-footer">
        <Button ref={cancel} disabled={busy} data-source-remove-cancel="" onClick={dismiss}>{refusal ? 'Close' : 'Cancel'}</Button>
        <Button variant="default" disabled={busy || Boolean(refusal)} data-source-remove-confirm=""
          onClick={() => onConfirm(source)}>{busy ? 'Removing…' : 'Remove source'}</Button>
      </footer>
    </>}
  </dialog>;
}

/** How a refused removal is shown inside its confirmation. */
export function removalRefusal(result) {
  if (result.code === 'source_in_use' && Array.isArray(result.blockers)) {
    return { title: 'Not removed: this source is in use', blockers: blockersOf(result.blockers),
      text: 'Nothing was changed. A source stays while an installed pack records it.' };
  }
  const lost = result.code === 'connection_lost';
  return { title: lost ? 'The response was lost' : 'The source was not removed', reload: lost || result.code === 'sources_changed', lost,
    text: lost ? 'Canvas cannot tell whether the source was removed. Read again to check the saved list. Nothing is retried automatically.'
      : `${result.message || 'The provider could not complete this operation.'} Nothing was changed.` };
}
