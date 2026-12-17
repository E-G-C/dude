import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, CircleDot, Info, Palette, Puzzle, RefreshCw, User, X } from 'lucide-react';
import { Button } from './components/ui/button.jsx';
import { Checkbox } from './components/ui/checkbox.jsx';
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet, FieldTitle } from './components/ui/field.jsx';
import { Notice } from './components/ui/notice.jsx';
import { RadioGroup, RadioGroupItem } from './components/ui/radio-group.jsx';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from './components/ui/select.jsx';
import { Spinner } from './components/ui/spinner.jsx';
import { Tabs, TabsList, TabsTrigger } from './components/ui/tabs.jsx';
import { cn } from './lib/utils.js';
import { AboutPanel } from './about.jsx';
import { AccountsPanel } from './accounts.jsx';
import { ArtifactImport, NEW_SESSION } from './artifact-import.jsx';
import { besideLibrary, catalogCoverageText, GITHUB_RATE_TITLE, rateLimitReason, rateLimitText, refusalNotes, RemoveSourceDialog,
  removalRefusal, blockersOf, SourceBody, sourceLabel, sourcePlace, SourcesPanel, sourceStatus, sourceWriteReason, whereOf,
  withRefusals } from './pack-sources.jsx';
import { Markdown } from './markdown.jsx';
import { BAKED_THEMES, fontStacks, PREFERENCE_CHOICES, rereadPreference, retryPreferenceRead, scopedThemeStyle,
  setPreferenceChoice, THEME_NAMES, useAppearanceSettings } from './theme.js';
import { importRequestStatus, packActionReason } from './use-canvas-data.js';

// Installed and Available list 25 rows per page. Filtering always runs first.
const PAGE_SIZE = 25;
const INITIAL_VIEW = { context: 'installed', tag: '', source: '', page: 1, selected: null };
// 089: Appearance leads, as Settings' entry section (the rail's Packs opens Packs directly); Accounts follows
// VS Code's Accounts and GitHub Desktop's Settings > Accounts; About stays last.
const SECTIONS = [['appearance', 'Appearance', Palette],
  ['packs', 'Packs', Puzzle],
  ['accounts', 'Accounts', User],
  ['about', 'About', Info]];
const CONTEXTS = [['installed', 'Installed'], ['available', 'Available']];
// The Packs views: the two lists, the import view beside them, then Sources.
const SUBS = [...CONTEXTS, ['import', 'Add/import'], ['sources', 'Sources']];
const OPERATIONS = { install: 'Install', remove: 'Remove', refresh: 'Refresh pack', 'add-app': 'Install app', 'remove-app': 'Remove app' };
const TYPES = { pack: 'Pack', agent: 'Agent', skill: 'Skill' };
const PROJECT_NOTE = 'Read only. Project agents and skills are project files, not packs: Canvas offers no install, refresh, or remove for them here.';
// Details (080): the section's fixed wording.
const DETAILS_NONE = 'No details found.';
const DETAILS_TOO_LARGE = 'Not shown: larger than 64 KiB';
const DETAILS_GITHUB_NOTE = 'Member READMEs are not read from GitHub before installation.';
// 084: Bundle upstream beside a local library. Before the first Reload, Available says what Reload packs adds;
// filtered to that source with nothing listed, it says where the packs Local library also has are listed.
const upstreamNote = upstream => `Reload packs also reads Bundle upstream (${sourcePlace(upstream)}) and adds the packs that Local library does not have.`;
const LOCAL_WINS = 'Packs that Local library also has are listed from Local library.';
// 083 / 104: the pack action dialog's words, as the approved mock gives them.
const VERBS = { install: 'Install', remove: 'Remove', refresh: 'Refresh', 'add-app': 'Install app', 'remove-app': 'Remove app' };
const DOING = { install: 'Installing...', remove: 'Removing...', refresh: 'Refreshing...', 'add-app': 'Installing app...', 'remove-app': 'Removing app...' };
const DONE = { install: 'Installed', remove: 'Removed', refresh: 'Refreshed', 'add-app': 'Installed app for', 'remove-app': 'Removed app from' };
const ADD_APP_SAFE = 'Adds only the mini-app directory below. Existing skills, agents, instructions, and prompts are untouched (0 files overwritten).';
const REMOVE_APP_SAFE = 'Removes only the mini-app directory below. Existing skills, agents, instructions, and prompts stay installed and untouched.';
// FR-019: exactly one of these follows "<Verb> failed", which states the failure in words.
const FAILURES = { none: 'Nothing changed', restored: 'Failed; your files were restored',
  uncertain: 'Failed; restoration unconfirmed. Check Installed.' };
const CHANGED = 'Installed packs or sources changed since this preview.';
const NOTHING = 'Nothing changed.';
const CANCELLING = 'Cancelling...';
const REMOVE_RETURN = 'Returns to Available after Reload packs.';
const THIRD_PARTY = 'This pack is not part of the Dude bundle. It can add agents and instructions to this project.';
const OVERWRITE = "Refresh replaces the files below with the source's copies. Keep lasting changes in dude-local-* files.";
// Where focus goes when a phase starts: the safe Cancel first, the body while an action runs, the result's own button.
const ACTION_FOCUS = { loading: 'cancel', ready: 'cancel', blocked: 'cancel', applying: 'body', cancelling: 'body',
  success: 'primary', failed: 'cancel', cancelled: 'cancel', changed: 'primary' };
// An installed file names its item the way Compose's preview does: `.github/<kind>/<entry>`, less the kind's suffix.
const ITEM_KINDS = { agents: ['Agent', '.agent.md'], skills: ['Skill', ''], apps: ['App', ''], prompts: ['Prompt', '.prompt.md'],
  instructions: ['Instructions', '.instructions.md'] };
const isCurrent = coverage => ['current', 'empty'].includes(coverage?.state);
// A catalog the last discovery read, even in part: a partial read lists what its readable sources found.
const isReadable = coverage => ['current', 'empty', 'partial'].includes(coverage?.state);
const tagsText = (pack, unread) => unread ? 'Not read' : pack.use_cases === null ? 'Use cases unavailable'
  : pack.use_cases.length ? pack.use_cases.join(', ') : 'No use cases declared';

// A list row's identity is an opaque key, never its name: an agent and a skill
// may share a name, two sources may list one pack name, and a pack's name is also
// its operation target and its installed-membership key. The server derives every
// key (an installed pack's from its name, an Available one's from its name and
// its source, a project row's from its type and name). Nothing here parses a key,
// no identity map is kept, and the pack operations keep using the pack's name.
//
// Each row also carries the Source column's group and its written-out label:
// the source the server matched, or Unlisted with the recorded type, or Unknown,
// or This project. A row never claims a source by its name.
function recordedKind(source) {
  if (source?.type === 'local') return ['local', 'Local folder'];
  return /^https:\/\/github\.com\//i.test(source?.repository ?? '') ? ['github', 'GitHub'] : ['git', 'Git repository'];
}
function packSource(pack, sources) {
  const source = pack.sourceKey ? sources.get(pack.sourceKey) : null;
  if (source) return { group: source.key, label: sourceLabel(source) };
  if (pack.installed && pack.provenance === 'unlisted') {
    const [slug, type] = recordedKind(pack.source);
    return { group: `unlisted-${slug}`, label: `Unlisted - ${type}` };
  }
  return { group: 'unknown', label: 'Unknown' };
}
const packRow = (pack, sources, unread) => ({ key: pack.key ?? `pack:${pack.name}`, kind: 'pack', name: pack.name, pack,
  project: null, note: null, ...packSource(pack, sources), tags: tagsText(pack, unread) });
const projectRow = item => ({ key: item.key, kind: item.type, name: item.name, pack: null, project: item,
  group: 'project', label: 'This project', tags: 'Not applicable',
  note: item.files.state === 'withheld' && item.files.reason === 'linked' ? item.files.message : null });
// Code-unit order, as the server sorts, so the same rows order the same everywhere.
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// A project row's use cases are "Not applicable": it matches no use-case filter.
const matchesTag = (row, tag) => !tag || Boolean(row.pack?.use_cases?.includes(tag));
const matchesSource = (row, source) => !source || row.group === source;
const matchesFilters = (row, { tag, source }) => matchesTag(row, tag) && matchesSource(row, source);

// Show in Installed: why it is unavailable, in the order a person can act on it.
const SHOW_REASONS = {
  pending: 'Reading Installed...',
  unavailable: 'Project agents and skills could not be read',
  absent: 'Not in Installed now',
};
// The first artifact an Applied result names: an agent entrypoint or a file
// under its `.support/` folder is that agent, a file under a skill folder is
// that skill. This only names a key to look for among the rows already listed.
// It builds no row, so a path the project does not list proves nothing.
const ARTIFACT_PATHS = [
  ['agent', /^\.github\/agents\/(dude-local-[^/]+?)(?:\.agent\.md|\.support\/.+)$/],
  ['skill', /^\.github\/skills\/(dude-local-[^/]+)\/.+$/],
];
function firstArtifactKey(written) {
  const first = written?.[0] ?? '';
  for (const [type, pattern] of ARTIFACT_PATHS) {
    const name = pattern.exec(first)?.[1];
    if (name) return `project:${type}:${name}`;
  }
  return null;
}

/**
 * The rows of one list in display order, from whatever snapshot is held, and
 * whether that list may be shown. Installed is the packs in profile order, then
 * the project agents and skills by name and type. A retained read stays listed
 * for inspection, but a last empty read cannot establish that the current
 * installed authority is still empty. Available is pack-only and needs a current
 * installed read and a catalog some discovery read, because installed membership
 * excludes its rows; it lists same-named packs from several sources side by side,
 * each its own row, ordered by name and then by source. Its retained rows still
 * count when a refresh asks whether a selection survives.
 */
function listRows(packs, context) {
  const items = packs?.items ?? [];
  const sources = new Map((packs?.sources?.items ?? []).map(item => [item.key, item]));
  const unread = packs?.coverage?.catalog?.state === 'not_read';
  if (context === 'available') {
    const order = new Map([...sources.keys()].map((key, index) => [key, index]));
    const rows = items.filter(pack => pack.installed === false).map(pack => packRow(pack, sources, unread))
      .sort((a, b) => compare(a.name, b.name) || (order.get(a.pack.sourceKey) ?? 0) - (order.get(b.pack.sourceKey) ?? 0));
    return { rows, shown: Boolean(packs?.items) && isCurrent(packs.coverage.installed) && isReadable(packs.coverage.catalog) };
  }
  if (!packs?.installed || !packs.items) return { rows: [], shown: false };
  const installed = items.filter(pack => pack.installed === true).map(pack => packRow(pack, sources, unread));
  const projects = (packs.project?.items ?? []).map(projectRow).sort((a, b) => compare(a.name, b.name) || compare(a.kind, b.kind));
  return { rows: [...installed, ...projects], shown: isCurrent(packs.coverage.installed) || installed.length > 0 };
}

/**
 * The Source filter's options for one list: every source (built-ins first, then
 * the ones this project added), the failed ones marked, then a group for
 * Unlisted, Unknown or This project only when a row of this list carries it.
 */
function sourceOptions(packs, rows, context) {
  const options = (packs?.sources?.items ?? []).map(item => [item.key,
    `${sourceLabel(item)}${item.status === 'unavailable' ? ' (unavailable)' : ''}`]);
  if (context === 'installed') {
    const present = new Map(rows.map(row => [row.group, row.label]));
    for (const group of [...present.keys()].filter(group => group.startsWith('unlisted-')).sort()) options.push([group, present.get(group)]);
    for (const group of ['unknown', 'project']) if (present.has(group)) options.push([group, present.get(group)]);
  }
  return options;
}

function CellLabel({ children }) {
  return <span className="dude-pack-cell-label">{children}</span>;
}
function NameCell({ row }) {
  return <><span className="font-semibold">{row.name}</span>{row.note && <span className="dude-pack-row-note">{row.note}</span>}</>;
}
const NAME_COLUMN = { columnId: 'name', header: 'Name', renderCell: row => <NameCell row={row} /> };
const TYPE_COLUMN = { columnId: 'type', header: 'Type', renderCell: row => <><CellLabel>Type</CellLabel><span>{TYPES[row.kind]}</span></> };
const SOURCE_COLUMN = { columnId: 'source', header: 'Source', renderCell: row => <><CellLabel>Source</CellLabel><span>{row.label}</span></> };
const TAGS_COLUMN = { columnId: 'tags', header: 'Use cases', renderCell: row => <><CellLabel>Use cases</CellLabel><span>{row.tags}</span></> };
// Installed adds the written-out Type after Name; both lists then name each row's source.
const COLUMNS = { installed: [NAME_COLUMN, TYPE_COLUMN, SOURCE_COLUMN, TAGS_COLUMN],
  available: [NAME_COLUMN, SOURCE_COLUMN, TAGS_COLUMN] };
const rowLabel = (row, context) => `${row.name}. ${context === 'installed' ? `${TYPES[row.kind]}. ` : ''}${row.label}. ${row.tags}${row.note ? `. ${row.note}` : ''}`;

// Why a recorded source is shown the way it is, in the words of what the server
// matched: the source that also supplies the pack's metadata, or an Unlisted or
// Unknown record, which never claims a match it did not make.
function sourceExplanation(row, packs, sourcesByKey) {
  if (row.group === 'unknown') return 'The recorded source could not be read, so Source shows Unknown. Recorded files still govern Remove.';
  if (row.group.startsWith('unlisted-')) {
    const fallback = sourcesByKey.get(packs?.sources?.defaultKey)?.name;
    return `The recorded ${row.pack.source?.type === 'local' ? 'folder' : 'repository'} matches no current source on this computer, so Source shows Unlisted. `
      + `Description, use cases, and details come from the default catalog${fallback ? ` (${fallback})` : ''} by pack name. A confirmed refresh records a current source.`;
  }
  return `The recorded source matches ${sourcesByKey.get(row.group)?.name ?? 'a current source'}, which also supplies this pack's description, use cases, and details.`;
}

function RecordedSource({ source }) {
  if (!source) return <span>Recorded source unavailable.</span>;
  // 096: a record read from a folder below its repository's root names that folder after the repository.
  const fields = source.type === 'local'
    ? [['Type', source.type], ['Location', source.location]]
    : [['Type', source.type], ['Repository', source.repository], ...(source.folder ? [['Folder', source.folder]] : []),
      ['Requested ref', source.requested_ref], ['Resolved commit', source.resolved_commit]];
  return <dl className="dude-pack-metadata">{fields.map(([label, value]) => <React.Fragment key={label}>
    <dt>{label}</dt><dd className="dude-code">{value || 'Unavailable'}</dd>
  </React.Fragment>)}</dl>;
}

/**
 * A pack's documents: its pack.md, then each member skill's README. An
 * installed pack's pack.md follows its description, so until a catalog read
 * supplies it, the description's not-read or unavailable reason takes its place.
 */
function packDocuments(pack, catalogState) {
  if (!pack.installed || pack.description !== null) return pack.documents;
  return [{ path: 'pack.md', reason: catalogState === 'not_read' ? 'pack.md not read. Choose Reload packs to read catalogs.'
    : 'pack.md unavailable; no readable catalog record.' }, ...pack.documents];
}

// Withheld files, or an entrypoint that is unreadable or has an unclosed
// metadata header, give the row's own reason instead of documents (FR-013).
const projectDetailsReason = project => project.files.state === 'withheld'
  ? `Not shown. ${project.files.message}` : project.declaredName.message;

/**
 * Details (080), directly after the facts at the position 073 reserves: one
 * button per document, labeled with its path, that opens it in the reader. A
 * document over 64 KiB is listed by its path alone. Documents arrive with the
 * row, so nothing here reads or waits.
 */
function DetailsSection({ documents, reason = null, note = null, onRead }) {
  return <div className="flex flex-col gap-1 min-w-0" data-pack-details="">
    <h3 className="dude-pack-metadata-heading">Details</h3>
    {reason ? <span>{reason}</span> : documents.length ? <ul className="dude-pack-documents">
      {documents.map(doc => <li key={doc.path}>
        {doc.reason ? <span>{doc.reason}</span> : doc.tooLarge ? <>
          <span>{doc.path}</span><span className="dude-eyebrow">{DETAILS_TOO_LARGE}</span>
        </> : <Button className="dude-pack-document" aria-haspopup="dialog" data-pack-document={doc.path}
          onClick={event => onRead(doc, event.currentTarget)}>{doc.path}</Button>}
      </li>)}
    </ul> : <span>{DETAILS_NONE}</span>}
    {note && <span className="dude-eyebrow">{note}</span>}
  </div>;
}

// The facts a project row's file read supports, never more: a complete list
// counts its files, a partial one says what was and was not read, and a
// withheld one has no count at all, only its reason.
const fileCount = files => files.state === 'complete' ? `${files.count} ${files.count === 1 ? 'file' : 'files'}`
  : files.state === 'partial' ? `${files.count} read; ${files.notRead.length} not read` : `Unavailable. ${files.message}`;

/**
 * Project agent or skill details after the heading (FR-075, FR-086): coverage
 * notices, the description, a read-only note, facts, Details, Files, and the
 * new-session caveat. Every value and path is a text child, so nothing here is
 * a link, HTML, or an action; a Details button only opens its document.
 */
function ProjectBody({ row, coverage, onRead }) {
  const { description, declaredName, files, documents } = row.project;
  // A linked root is listed by its directory entry and nothing inside it is read.
  const linked = files.state === 'withheld' && files.reason === 'linked';
  const notice = files.state === 'complete' ? null : linked
    ? [files.message, 'This artifact\'s root is a link. Canvas follows no links, so it did not read its description, declared name, or files.']
    : [files.state === 'withheld' ? 'Files withheld' : 'Files partly read', files.message];
  return <>
    {!isCurrent(coverage) && <span className="dude-pack-read-notice" data-pack-project-notice="">
      Project agents and skills: {coverage?.state || 'unavailable'}. Retained facts are for inspection only.
      {coverage?.message ? ` ${coverage.message}` : ''}
    </span>}
    {notice && <div className="dude-pack-read-notice" data-pack-project-files-notice="">
      <span className="font-semibold">{notice[0]}</span><span>{notice[1]}</span>
    </div>}
    <p className="dude-prose" data-pack-description="">{description.state === 'read' ? description.value : description.message}</p>
    <span className="dude-eyebrow" data-pack-readonly="">{PROJECT_NOTE}</span>
    <dl className="dude-pack-metadata">
      <dt>Type</dt><dd>{TYPES[row.kind]}</dd>
      <dt>Location</dt><dd className="dude-code">{row.project.location}</dd>
      <dt>Declared name</dt><dd>{declaredName.state === 'read' ? declaredName.value : `Unavailable. ${declaredName.message}`}</dd>
      <dt>File count</dt><dd>{fileCount(files)}</dd>
    </dl>
    <DetailsSection documents={documents} reason={documents ? null : projectDetailsReason(row.project)} onRead={onRead} />
    {files.state === 'withheld' ? <div className="flex flex-col gap-1 min-w-0">
      <h3 className="dude-pack-metadata-heading">Files</h3><span>Not listed. {files.message}</span>
    </div> : <details open className="dude-pack-files">
      <summary>Files ({files.count}{files.notRead.length ? `; ${files.notRead.length} not read` : ''})</summary>
      {files.paths.length || files.notRead.length ? <ul>
        {files.paths.map(path => <li key={`file:${path}`}><code className="dude-code">{path}</code></li>)}
        {files.notRead.map(entry => <li key={`skipped:${entry.path}`}>
          <code className="dude-code">{entry.path}</code><span className="dude-pack-row-note">{entry.message}</span>
        </li>)}
      </ul> : <span>No files.</span>}
    </details>}
    <span className="dude-eyebrow">{NEW_SESSION}</span>
  </>;
}

function trapTab(event, dialog) {
  if (event.key !== 'Tab') return;
  const stops = [...dialog.querySelectorAll('button:not(:disabled):not([tabindex="-1"]):not([data-disabled]), summary, a[href], [tabindex="0"]:not(:disabled):not([aria-disabled="true"]):not([data-disabled])')]
    .filter(node => !node.disabled && node.getAttribute('aria-disabled') !== 'true' && node.getClientRects().length);
  if (!stops.length) { event.preventDefault(); return; }
  const first = stops[0], last = stops.at(-1);
  if (!stops.includes(document.activeElement)) { event.preventDefault(); (event.shiftKey ? last : first).focus(); }
  else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}

/* ---------------------------------------------------------- 083: the pack action dialog */

const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const listWords = words => (words.length < 3 ? words.join(' and ') : `${words.slice(0, -1).join(', ')}, and ${words.at(-1)}`);
/** @param {string} file */
function fileItem(file) {
  const [, kind = '', entry = file] = /^\.github\/([^/]+)\/(.+)$/.exec(file) ?? [];
  const [word = '', suffix = ''] = ITEM_KINDS[kind] ?? [];
  return { kind: word, name: suffix && entry.endsWith(suffix) ? entry.slice(0, -suffix.length) : entry };
}
// The recorded source in words: its folder, or its repository at the recorded ref.
const recordedText = source => !source ? 'an unreadable record'
  : source.type === 'local' ? source.location : `${source.repository} @ ${source.requested_ref}`;

/**
 * Why a preview cannot be applied, in the order a person can act on it: a
 * missing tool, a conflicting file, or Compose's own reason when it could make
 * no preview at all (an unreachable source, a pack no longer listed or installed).
 */
function blockedReason(name, value) {
  if (!value.preview) return value.message || 'Compose could not preview this action. Nothing changed.';
  const missing = (value.preview.tools ?? []).filter(tool => !tool.found).map(tool => tool.name);
  if (missing.length) return `${name} needs ${listWords(missing)}, which ${missing.length === 1 ? 'is' : 'are'} not on PATH.`;
  const conflicts = value.preview.conflicts ?? [];
  if (conflicts.length) {
    return conflicts.length === 1 ? `A file this pack adds already exists: ${conflicts[0]}`
      : `Files this pack adds already exist: ${conflicts.join(', ')}`;
  }
  return value.message || 'This preview cannot be applied. Nothing changed.';
}

/** Why the route answered without a preview or a Compose result. `applying` says whether a write may have begun. */
function routeProblem(code, applying) {
  if (code === 'connection_lost') {
    return applying ? 'The connection to Canvas was interrupted before the result arrived.'
      : 'The connection to Canvas was interrupted. Nothing changed.';
  }
  if (code === 'busy') return 'Another pack action is running in this Canvas. Nothing changed.';
  if (code === 'identity_mismatch') return 'The workspace changed or this Canvas closed. Nothing changed.';
  return 'Canvas could not run this action. Nothing changed.';
}

// The mock's bar: the title, then its lines 4px apart, with no gap between title and lines.
function ActionBar({ intent, title, lines = [], ...rest }) {
  return <Notice intent={intent} role="note" narrow title={title} {...rest}>
    {lines.length > 0 && <div className="flex flex-col gap-1 min-w-0">{lines.map((line, index) => <span key={index}>{line}</span>)}</div>}
  </Notice>;
}

// FR-009: a source the project added, named in words with its commit, or its folder and "no commit". 096: a
// repository read at a folder below its root names that folder between the repository and the commit.
function ThirdPartyBar({ source }) {
  const remote = source?.type === 'remote';
  return <ActionBar intent="warning" title="Third-party source" lines={[THIRD_PARTY, ...(remote
    ? [<>Repository: <code className="dude-code">{source.repository}</code></>,
      ...(source.folder ? [<>Folder: <code className="dude-code">{source.folder}</code></>] : []),
      <>Commit: <code className="dude-code">{source.resolved_commit}</code></>]
    : [<>Folder: <code className="dude-code">{source?.location}</code> (no commit)</>])]} />;
}

function ItemList({ items }) {
  return <ul className="dude-pack-action-items">{items.map((item, index) => <li key={`${index}:${item.kind}:${item.name}`}>
    <span className="dude-pack-action-item-name">{item.name}</span><span className="dude-pack-action-item-kind">{item.kind}</span>
  </li>)}</ul>;
}

function FileList({ files }) {
  return <ul>{files.map(file => <li key={file}><code className="dude-code">{file}</code></li>)}</ul>;
}

function FileGroup({ heading, files }) {
  return <div className="flex flex-col gap-1 min-w-0 dude-pack-files">
    <h3 className="dude-pack-metadata-heading">{heading}</h3>
    {files.length > 0 && <FileList files={files} />}
  </div>;
}

/**
 * The source a preview read when the action named no source the project added
 * (084, FR-026): Compose's default resolution reads Local library when it has
 * the pack, else Bundle upstream, so a folder is the default row and a
 * repository is the Bundle upstream row. Null before a preview, or when the
 * action's own source is the one read.
 */
function resolvedSource(action, preview) {
  if (!action.resolves || !preview?.source) return null;
  return (preview.source.type === 'remote' ? action.resolves.upstream : action.resolves.fallback) ?? null;
}

/** What a ready or blocked preview shows (FR-004 to FR-006, FR-009, 104 FR-020); a preview Compose could not make shows only the source. */
function PreviewBody({ action, step, onIncludeApps, checkboxRef, checkboxId }) {
  const { preview } = step, op = action.operation;
  const third = step.thirdParty && preview ? <ThirdPartyBar source={preview.source} /> : null;
  const rate = step.rate ? <ActionBar intent="warning" title={GITHUB_RATE_TITLE}
    lines={[rateLimitText(step.rate.login, "this preview's read")]} data-pack-action-rate="" /> : null;
  if (op === 'remove' || op === 'remove-app') {
    const appOnly = op === 'remove-app';
    return preview ? <>
      {appOnly && <ActionBar intent="info" title="Skills and agents stay installed" lines={[REMOVE_APP_SAFE]} data-pack-action-safe="" />}
      <FileGroup heading={`Deletes ${plural(preview.files.length, appOnly ? 'recorded app' : 'recorded file')}`} files={preview.files} />
    </> : <p className="dude-prose">{appOnly ? 'No recorded app files to delete.' : 'No recorded files to delete.'}</p>;
  }
  const resolved = resolvedSource(action, preview);
  const label = resolved ? sourceLabel(resolved) : action.label;
  const commit = besideLibrary(resolved) ? preview.source.resolved_commit : null;
  const changes = !resolved ? action.changes : resolved.key === action.resolves.recordedKey ? null
    : `${recordedText(action.resolves.recorded)} -> ${resolved.name} (${resolved.repository ?? resolved.location})`;
  const commitFact = commit && <><dt>Commit</dt><dd><code className="dude-code">{commit}</code></dd></>;
  if (op === 'install' || op === 'add-app') {
    const addApp = op === 'add-app', tools = preview?.tools ?? [], apps = preview?.availableApps ?? [];
    const showApps = !addApp && apps.length > 0
      && (step.includeApps === false || (preview?.files ?? []).some(f => !f.startsWith('.github/apps/')));
    const checked = step.includeApps !== false;
    return <>
      {rate}{third}
      {addApp && <ActionBar intent="info" title="Skills and agents stay untouched" lines={[ADD_APP_SAFE]} data-pack-action-safe="" />}
      {showApps && <div data-pack-action-apps-toggle="">
        <label className="dude-pack-action-apps" data-checked={checked ? '' : undefined}>
          <Checkbox ref={checkboxRef} id={checkboxId} checked={checked} data-pack-action-include-apps=""
            aria-describedby={`${checkboxId}-hint`} onCheckedChange={next => onIncludeApps(Boolean(next))} />
          <span className="grid gap-0.5 min-w-0 flex-1">
            <span className="font-semibold break-words">{`Include pack ${apps.length === 1 ? 'mini-app' : 'mini-apps'}: ${apps.map(a => a.name).join(', ')}`}</span>
            <span id={`${checkboxId}-hint`} className="dude-eyebrow">Uncheck to install only this pack&apos;s skills, agents, instructions, and prompts.</span>
          </span>
        </label>
      </div>}
      {preview && <div className="flex flex-col gap-1 min-w-0">
        <h3 className="dude-pack-metadata-heading">{`Adds ${plural(preview.items.length, addApp ? 'app' : 'item')}`}</h3>
        <ItemList items={preview.items} />
      </div>}
      <dl className="dude-pack-metadata">
        {!addApp && preview && <><dt>Required tools</dt><dd>{tools.length
          ? tools.map(tool => `${tool.name}: ${tool.found ? 'found' : 'missing'}`).join(', ') : 'None'}</dd></>}
        <dt>Source</dt><dd>{label}</dd>
        {commitFact}
      </dl>
      {preview && <>
        {!addApp && <span className="dude-eyebrow">{NEW_SESSION}</span>}
        <details open={addApp || undefined} className="dude-pack-files">
          <summary>{`${addApp ? 'Files' : 'Show files'} (${preview.files.length})`}</summary>
          <FileList files={preview.files} />
        </details>
      </>}
    </>;
  }
  return <>
    {rate}{third}
    <dl className="dude-pack-metadata">
      <dt>Source</dt><dd>{label}</dd>
      {commitFact}
      {preview && changes && <><dt>Source changes</dt><dd>{changes}</dd></>}
    </dl>
    {preview && <>
      <ActionBar intent="warning" title="Local edits are overwritten" lines={[OVERWRITE]} />
      <FileGroup heading={`Replaced (${preview.replaced.length})`} files={preview.replaced} />
      <FileGroup heading={`Added (${preview.added.length})`} files={preview.added} />
      <FileGroup heading={`Removed (${preview.removed.length})`} files={preview.removed} />
      <span className="dude-eyebrow">{NEW_SESSION}</span>
    </>}
  </>;
}

/** What an apply ended in: what Compose installed, removed, or refreshed, or why nothing or not everything changed. */
function ResultBody({ action, step }) {
  const { operation, name } = action;
  if (step.phase === 'cancelled') return <ActionBar intent="info" title={NOTHING} />;
  if (step.phase === 'changed') return <ActionBar intent="warning" title={CHANGED} lines={[NOTHING]} />;
  if (step.phase === 'failed') {
    return <>
      <ActionBar intent="error" title={`${VERBS[operation]} failed`} lines={[FAILURES[step.failure]]} />
      {step.rate && <ActionBar intent="warning" title={GITHUB_RATE_TITLE} lines={[rateLimitText(step.rate.login, 'the read')]}
        data-pack-action-rate="" />}
      {step.message && <details className="dude-pack-files">
        <summary>Compose&apos;s message</summary>
        <p className="dude-code dude-pack-action-message">{step.message}</p>
      </details>}
    </>;
  }
  const result = step.result ?? {};
  if (operation === 'install' || operation === 'add-app') {
    const addApp = operation === 'add-app';
    const items = Array.isArray(result.files) ? result.files.map(fileItem) : step.preview?.items ?? [];
    return <>
      <ActionBar intent="success" title={`${DONE[operation]} ${name}`} lines={[addApp ? ADD_APP_SAFE : NEW_SESSION]} />
      <div className="flex flex-col gap-1 min-w-0">
        <h3 className="dude-pack-metadata-heading">{`Added ${plural(items.length, addApp ? 'app' : 'item')}`}</h3>
        <ItemList items={items} />
      </div>
    </>;
  }
  if (operation === 'remove' || operation === 'remove-app') {
    const appOnly = operation === 'remove-app', files = result.files ?? step.preview?.files ?? [];
    return <ActionBar intent="success" title={`${DONE[operation]} ${name}`}
      lines={[`Deleted ${plural(files.length, appOnly ? 'recorded app' : 'recorded file')}.`, appOnly ? REMOVE_APP_SAFE : REMOVE_RETURN]} />;
  }
  const replaced = result.replaced ?? [], added = result.added ?? [], removed = result.removed ?? [];
  const summary = listWords([`replaced ${plural(replaced.length, 'file')}`,
    ...(added.length ? [`added ${added.length}`] : []), ...(removed.length ? [`removed ${removed.length}`] : [])]);
  return <ActionBar intent="success" title={`Refreshed ${name}`}
    lines={[`${summary[0].toUpperCase()}${summary.slice(1)}.`, NEW_SESSION]} />;
}

const actionTitle = action => !action ? '' : action.operation === 'add-app' ? `Install app for ${action.name}`
  : action.operation === 'remove-app' ? `Remove app from ${action.name}` : `${VERBS[action.operation]} ${action.name}`;

/**
 * The pack action dialog (083 FR-001 to FR-020; 104 FR-020): Install, Remove,
 * Refresh, Install app, or Remove app in one shared native modal reused by both
 * Settings > Packs and Apps.
 */
export function PackActionDialog({ action, shown, data, showKey = null, showReason = '', onClose, onShow = null, onApplied = null }) {
  const ids = useId();
  const dialog = useRef(null), body = useRef(null), cancelButton = useRef(null), primaryButton = useRef(null), checkboxRef = useRef(null);
  const backdropPressed = useRef(false);
  const [step, setStep] = useState({ id: null, phase: 'loading', includeApps: undefined });
  // The live run: its preview's abort, and the token its one apply and Cancel use.
  const run = useRef(null), focusNext = useRef(null);
  const current = action && step.id === action.id ? step : { id: action?.id ?? null, phase: 'loading', includeApps: undefined };
  const { phase } = current;

  // Each change names where focus goes, or keeps it where it is while that control still works.
  const go = (change, focus = null) => {
    focusNext.current = focus ?? 'keep';
    setStep(previous => ({ ...(previous.id === change.id ? previous : {}), ...change }));
  };
  // Loading shows at once with Cancel, and nothing changes while Compose checks (FR-002). Preview again starts here too.
  const preview = (includeApps = undefined, settleFocus = null) => {
    run.current?.controller.abort();
    const live = { controller: new AbortController(), token: null };
    run.current = live;
    const { id, operation, name, source } = action;
    const includeOpt = operation === 'install' && typeof includeApps === 'boolean' ? { includeApps } : {};
    go({
      id, phase: 'loading', preview: null, thirdParty: false, reason: null, rate: null, result: null, failure: null, message: null,
      includeApps: operation === 'install' ? includeApps : undefined,
    }, settleFocus === 'checkbox' ? 'body' : 'cancel');
    void data.packAction({ op: 'preview', operation, name, ...(source ? { source } : {}), ...includeOpt }, live.controller.signal).then(answer => {
      if (run.current !== live || live.controller.signal.aborted) return;
      if (!answer.ok) { go({ id, phase: 'blocked', reason: routeProblem(answer.code, false) }, settleFocus); return; }
      const value = answer.value;
      live.token = value.token;
      // 089: a rate limit is worded for the allowance the server's read used.
      const rate = value.reason === 'rate_limited' ? { login: value.githubLogin ?? null } : null;
      const effectiveInclude = operation === 'install'
        ? (typeof includeApps === 'boolean' ? includeApps : value.preview?.includeApps)
        : undefined;
      go(value.token ? { id, phase: 'ready', preview: value.preview, thirdParty: value.thirdParty, includeApps: effectiveInclude }
        : { id, phase: 'blocked', preview: value.preview, thirdParty: value.thirdParty, rate, includeApps: effectiveInclude,
          reason: rate ? rateLimitReason(rate.login) : blockedReason(name, value) }, settleFocus);
    });
  };
  // One click on the verb is the only confirmation (FR-011), and it applies this preview once (FR-012).
  const apply = () => {
    const live = run.current;
    if (phase !== 'ready' || !live?.token) return;
    const { id, operation, name } = action;
    const chosenIncludeApps = current.includeApps;
    go({ id, phase: 'applying' }, 'body');
    void data.packAction({ op: 'apply', token: live.token }).then(answer => {
      if (run.current !== live) return;
      const outcome = answer.ok ? answer.value : null;
      if (outcome?.ok) {
        go({ id, phase: 'success', result: outcome.result }, 'primary');
        onApplied?.(operation, name, outcome.result, chosenIncludeApps);
      } else if (outcome) {
        go({ id, phase: 'failed', failure: FAILURES[outcome.mutation] ? outcome.mutation : 'uncertain',
          message: outcome.error, rate: outcome.reason === 'rate_limited' ? { login: outcome.githubLogin ?? null } : null }, 'cancel');
      } else if (answer.code === 'changed') go({ id, phase: 'changed' }, 'primary');
      else if (answer.code === 'cancelled') go({ id, phase: 'cancelled' }, 'cancel');
      // A lost answer may follow a write; every other refusal came before one.
      else {
        go({ id, phase: 'failed', failure: answer.code === 'connection_lost' ? 'uncertain' : 'none',
          message: routeProblem(answer.code, true) }, 'cancel');
      }
    });
  };
  // Cancel while Install, Refresh, or Install app applies (FR-017). Remove and Remove app offer no Cancel once deleting.
  const noCancelApplying = action?.operation === 'remove' || action?.operation === 'remove-app';
  const cancelApply = () => {
    if (phase !== 'applying' || noCancelApplying || !run.current?.token) return;
    go({ id: action.id, phase: 'cancelling' }, 'body');
    void data.packAction({ op: 'cancel', token: run.current.token });
  };
  const dismiss = () => {
    if (phase === 'applying' || phase === 'cancelling') return;
    run.current?.controller.abort();   // a preview still loading is cancelled with its request
    onClose();
  };
  const escape = () => { if (phase === 'applying') cancelApply(); else dismiss(); };
  const outsideDialog = event => {
    const box = dialog.current?.getBoundingClientRect();
    return Boolean(box && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom));
  };

  useLayoutEffect(() => {
    const node = dialog.current;
    if (action && shown) { if (!node.open) node.showModal(); }
    else if (node.open) node.close();
  }, [action, shown]);
  useLayoutEffect(() => {
    if (!action) return undefined;
    preview();
    return () => { run.current?.controller.abort(); run.current = null; };
  }, [action]);
  useLayoutEffect(() => {
    const target = focusNext.current;
    focusNext.current = null;
    if (!target || !dialog.current?.open) return;
    const usable = node => Boolean(node?.isConnected && !node.disabled && node.getAttribute('aria-disabled') !== 'true' && node.getClientRects().length);
    if (target === 'keep' && dialog.current.contains(document.activeElement) && usable(document.activeElement)) return;
    const node = { cancel: cancelButton, primary: primaryButton, body, checkbox: checkboxRef }[target === 'keep' ? ACTION_FOCUS[phase] : target]?.current;
    (usable(node) ? node : body.current)?.focus({ preventScroll: true });
  }, [step]);

  const op = action?.operation;
  const verb = op ? VERBS[op] : '';
  const title = actionTitle(action);
  const running = phase === 'applying' || phase === 'cancelling';
  const cancelText = { loading: 'Cancel', ready: 'Cancel', changed: 'Cancel', applying: 'Cancel', blocked: 'Close',
    failed: 'Close', cancelled: 'Close' }[phase];
  const cancelShown = Boolean(cancelText) && !(phase === 'applying' && noCancelApplying);
  const primaryText = { ready: verb, blocked: verb, changed: 'Preview again', success: 'Done' }[phase];
  const showShown = Boolean(onShow) && phase === 'success' && op === 'install';
  // The reason for a disabled button sits beside it (FR-008), tied to it for assistive technology.
  const reason = phase === 'blocked' ? current.reason : showShown && !showKey ? showReason : '';
  const status = phase === 'loading' ? action?.checking : phase === 'applying' ? DOING[op] : phase === 'cancelling' ? CANCELLING : null;
  const live = !action ? '' : {
    loading: action.checking, ready: `${title}: preview ready.`, blocked: `${verb} is not available. ${current.reason}`,
    applying: DOING[op], cancelling: CANCELLING, cancelled: NOTHING, changed: `${CHANGED} ${NOTHING}`,
    failed: `${verb} failed. ${FAILURES[current.failure]}`,
    success: `${DONE[op]} ${action.name}.${showShown && !showKey ? ` ${showReason}` : ''}`,
  }[phase];

  return <dialog ref={dialog} className="dude-pack-dialog dude-pack-action-dialog" aria-labelledby={`${ids}-title`}
    aria-modal={action && shown ? true : undefined}
    data-pack-action-dialog="" data-pack-action={action ? op : undefined} data-pack-action-phase={action ? phase : undefined}
    onCancel={event => { event.preventDefault(); escape(); }}
    onPointerDown={event => { backdropPressed.current = event.target === dialog.current && outsideDialog(event); }}
    onClick={event => {
      const started = backdropPressed.current;
      backdropPressed.current = false;
      if (started && !running && event.detail < 2 && event.target === dialog.current && outsideDialog(event)) dismiss();
    }}
    onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); escape(); }
      else trapTab(event, dialog.current);
    }}>
    {action && <>
      <header className="dude-pack-detail-header">
        <h2 id={`${ids}-title`} className="dude-subheading flex-1 min-w-0">{title}</h2>
        <Button variant="subtle" size="icon-sm" aria-label="Close" title="Close" disabled={running}
          data-pack-action-close="" onClick={() => dismiss()}>
          <X aria-hidden="true" />
        </Button>
      </header>
      <div ref={body} className="dude-pack-detail-body dude-pack-action-body" tabIndex={0} role="region"
        aria-labelledby={`${ids}-title`} data-pack-action-body="">
        {status ? <div className="dude-pack-action-status"><Spinner size="xs" aria-hidden="true" /><span>{status}</span></div>
          : phase === 'ready' || phase === 'blocked' ? <PreviewBody action={action} step={current}
            checkboxRef={checkboxRef} checkboxId={`${ids}-include-apps`}
            onIncludeApps={next => preview(next, 'checkbox')} />
            : <ResultBody action={action} step={current} />}
      </div>
      {(cancelShown || primaryText) && <footer className="dude-pack-detail-footer dude-source-dialog-footer dude-pack-action-footer">
        {reason && <span id={`${ids}-reason`} className="dude-eyebrow dude-pack-action-note" data-pack-action-reason="">{reason}</span>}
        {cancelShown && <Button ref={cancelButton} data-pack-action-cancel=""
          onClick={() => (phase === 'applying' ? cancelApply() : dismiss())}>{cancelText}</Button>}
        {showShown && <Button disabled={!showKey} aria-describedby={showKey ? undefined : `${ids}-reason`}
          data-pack-action-show="" onClick={() => { if (showKey) onShow(showKey); }}>Show in Installed</Button>}
        {primaryText && <Button ref={primaryButton} variant="default" disabled={phase === 'blocked'}
          aria-describedby={phase === 'blocked' ? `${ids}-reason` : undefined} data-pack-action-primary=""
          onClick={() => (phase === 'changed' ? preview(current.includeApps) : phase === 'success' ? dismiss() : apply())}>{primaryText}</Button>}
      </footer>}
      <p className="dude-visually-hidden" role="status" aria-live="polite" aria-atomic="true">{live}</p>
    </>}
  </dialog>;
}

/*
 * Settings > Appearance (085, 089): the appearance source, then Theme, Mode,
 * Fonts, Text size, and Density, each a Fluent RadioGroup showing only the
 * confirmed choice. Choosing saves that one choice at once; the look changes
 * only when the save is confirmed, and the outcome is announced, with no
 * visible "Saved". While Canvas follows the GitHub app, the app supplies the
 * theme, mode, fonts, and text size, so those groups wait, saying why. 072:
 * the choices share their saved document with About's update-check switch,
 * so while that document cannot be read every group waits for Retry too.
 */
const APPEARANCE_PENDING = { saving: 'Saving...', checking: 'Checking whether it was saved...', reading: 'Reading the saved choices...' };
const APPEARANCE_NO_HOST = "The GitHub app's theme isn't available here, so Canvas uses Clearline in the app's tone. Your choice stays on.";
const APPEARANCE_MESSAGES = {
  'save-failed': { intent: 'error', title: 'Not saved', text: "Canvas couldn't save your choice on this computer. Your appearance hasn't changed. Choose again to try again." },
  'not-saved': { intent: 'error', title: 'Not saved', text: "The save didn't finish. Canvas read your saved choices again, and your appearance hasn't changed. Choose again to try again." },
  'read-failed': { intent: 'warning', title: 'Saved choices not read', retry: true, text: "Canvas couldn't read your appearance choices on this computer, so it uses Clearline light for now. Nothing was changed." },
  'read-failed-later': { intent: 'warning', title: 'Saved choices not read', retry: true, text: "Canvas couldn't read your appearance choices just now, so it keeps the last ones it confirmed. Nothing was changed." },
};
const SOURCE_OPTIONS = [['canvas', 'Canvas theme', 'Clearline (default), Dude, or Strata, in Light, Dark, or Match system.'],
  ['app', 'Follow GitHub app theme', "Applies the GitHub app's full colors, tone, fonts, and text sizes. Controls and layout stay the same."]];
const FONT_HINTS = { system: 'Uses your operating system or host faces. No custom fonts are bundled.', theme: "Requests the theme's named faces where they are installed." };
const DENSITY_HINTS = { comfortable: '32 px controls (default)', compact: '28 px controls; targets stay 24 px or larger' };
const faces = stack => stack.split(',').map(face => face.replace(/"/g, '').trim());

/** The appearance a set of confirmed choices paints, in words: for the live preview and its caption. */
function appearanceWords(state) {
  const { choices } = state;
  if (state.confirmed) return `GitHub app theme (${state.hostTone}), ${PREFERENCE_CHOICES.density.word(choices.density)}`;
  const mode = choices.mode === 'system' ? `${state.deviceDark ? 'dark' : 'light'} (Match system)` : choices.mode;
  return `${THEME_NAMES[choices.theme]}, ${mode}, ${PREFERENCE_CHOICES.fontSource.word(choices.fontSource)}, `
    + `${choices.textScale} px, ${PREFERENCE_CHOICES.density.word(choices.density)}`;
}

/**
 * The actual-size live preview for the context pane (089 FR-001, US5): one
 * work row, a short timeline, an Inbox choice, and prose, painted with the
 * active appearance itself via scoped CSS custom properties. The sample is
 * inert, so none of its controls is a dead affordance; its caption states the
 * appearance in words.
 */
export function AppearanceLivePreview({ onBack }) {
  const state = useAppearanceSettings();
  const previewStyle = useMemo(
    () => scopedThemeStyle(),
    [state.confirmed, state.choices, state.hostSupplied, state.hostTone, state.deviceDark, state.hostValues],
  );
  return <section className="flex flex-col gap-3 min-w-0 bg-surface text-foreground" aria-label="Live preview" data-appearance-preview="" style={previewStyle}>
    <p className="dude-eyebrow m-0">Live preview at actual size · {appearanceWords(state)}</p>
    <div className="flex flex-col gap-3 min-w-0" inert aria-hidden="true">
      <div className="dude-preview-card"><h3>Work row</h3>
        <div className="dude-preview-row"><span className="dude-num">097</span><span>Raise the Node.js minimum to 24</span>
          <span className="dude-preview-meta"><CircleDot className="size-3.5 shrink-0" aria-hidden="true" /><span>In progress</span><span>1 of 3 tasks</span></span>
          <span className="dude-preview-meta">
            <div className="dude-progress" role="progressbar" aria-label="Task progress" aria-valuenow={1} aria-valuemin={0} aria-valuemax={3}>
              <div className="dude-progress-fill" style={{ width: '33.333%' }} />
            </div>
          </span></div>
      </div>
      <div className="dude-preview-card"><h3>Timeline</h3>
        <ol className="dude-preview-steps">
          <li><span className="dude-step-done" />Captured · Nov 30</li>
          <li><span className="dude-step-now" /><b>Execution 1 of 3</b></li>
          <li><span className="dude-step-later" />Completed</li>
        </ol>
      </div>
      <div className="dude-preview-card"><h3>Inbox question</h3>
        <span className="font-bold">Should the redesign keep 052&apos;s workspace as its baseline?</span>
        <RadioGroup defaultValue="keep" aria-label="Sample choice">
          <div className="inline-flex items-start gap-2"><RadioGroupItem value="keep" /><span className="pt-0.5">Keep 052</span></div>
          <div className="inline-flex items-start gap-2"><RadioGroupItem value="fresh" /><span className="pt-0.5">Start fresh</span></div>
        </RadioGroup>
        <div className="flex flex-wrap items-center gap-2 pt-2"><Button variant="default">Send</Button><Button>Defer</Button></div>
      </div>
      <div className="dude-preview-card"><h3>Prose</h3>
        <p className="dude-prose">Dude saves your words as numbered work, asks only what it needs, and shows each step here.
          Run <code className="dude-preview-code">@dude define dude-canvas-redesign</code> in chat, or select Define.</p>
      </div>
    </div>
    {onBack && <Button className="self-start shrink-0" variant="subtle" onClick={onBack}>Back to controls</Button>}
  </section>;
}

/**
 * The Appearance section panel, About's sheet. Entering it reads the saved
 * choices again; it reads no pack and sends nothing else. It is a focus stop
 * only while it has something to scroll. Below 1080px, or while the context
 * pane is hidden, Jump to preview opens the preview in the context pane.
 */
function AppearancePanel({ id, labelledBy, shown, onPreview, previewShown, previewAsDialog = false }) {
  const fieldIds = useId();
  const state = useAppearanceSettings();
  const panel = useRef(null), focusRequest = useRef(state.focusSwitch);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => { if (shown) void rereadPreference(); }, [shown]);
  useLayoutEffect(() => {
    const node = panel.current;
    if (!shown) return;
    const measure = () => setScrolls(node.scrollHeight > node.clientHeight + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    observer.observe(node.firstElementChild);
    return () => observer.disconnect();
  }, [shown]);
  // A successful Retry moves focus to the appearance source it confirmed.
  useEffect(() => {
    if (state.focusSwitch === focusRequest.current) return;
    focusRequest.current = state.focusSwitch;
    if (shown && state.focusKey === 'followAppTheme') {
      panel.current?.querySelector('[data-follow-app-theme] [role="radio"][aria-checked="true"], [data-follow-app-theme] input:checked')?.focus();
    }
  }, [state.focusSwitch, state.focusKey, shown]);
  const { choices } = state;
  const ownPending = state.pending && PREFERENCE_CHOICES[state.pendingKey]?.panel === 'appearance';
  const message = APPEARANCE_MESSAGES[state.message] ?? null;
  const locked = !state.readable, following = state.confirmed;
  const stacks = fontStacks(choices.theme, choices.fontSource);
  const group = (key, label, options, { disabled = locked, hint, attribute } = {}) => {
    const labelId = `${fieldIds}-${key}-label`, hintId = `${fieldIds}-${key}-hint`;
    return <FieldSet disabled={disabled || undefined} data-disabled={disabled ? '' : undefined} className="gap-1.5">
      <FieldLegend variant="label" id={labelId} className={disabled ? 'text-disabled-foreground' : undefined}>{label}</FieldLegend>
      <RadioGroup aria-labelledby={labelId} aria-describedby={hint ? hintId : undefined}
        value={String(key === 'followAppTheme' ? choices[key] ? 'app' : 'canvas' : choices[key])} disabled={disabled}
        data-appearance-choice={key} {...attribute}
        onValueChange={next => void setPreferenceChoice(key,
          key === 'followAppTheme' ? next === 'app' : key === 'textScale' ? Number(next) : next)}>
        {options.map(([value, text, detail]) => {
          const str = String(value), itemId = `${fieldIds}-${key}-${str}`, textId = `${itemId}-label`;
          return <div key={str} className="inline-flex items-start gap-2 max-w-full min-w-0">
            <RadioGroupItem id={itemId} value={str} aria-labelledby={textId} />
            <label id={textId} htmlFor={itemId} data-appearance-radio-label=""
              className={cn('min-w-0 min-h-6 flex-1 break-words pt-0.5',
                disabled ? 'cursor-default text-disabled-foreground' : 'cursor-pointer text-foreground')}>
              {text}
              {detail && <span className="dude-option-hint">{detail}</span>}
            </label>
          </div>;
        })}
      </RadioGroup>
      {hint && <p id={hintId} className="m-0 text-[length:var(--dude-text-200,12px)] leading-[var(--dude-leading-200,16px)] text-muted-foreground break-words">{hint}</p>}
    </FieldSet>;
  };
  const hostOwned = { disabled: locked || following,
    hint: following ? 'The GitHub app supplies this while Follow GitHub app theme is on.' : undefined };
  return <div ref={panel} role="tabpanel" id={id} aria-labelledby={labelledBy} hidden={!shown}
    tabIndex={shown && scrolls ? 0 : undefined} className="dude-about-panel" data-appearance-panel="">
    {shown && <div className="dude-about-body">
      {!previewShown && <div className="flex flex-wrap items-center gap-2 min-w-0">
        <Button aria-haspopup={previewAsDialog ? 'dialog' : undefined}
          onClick={event => onPreview?.(event.currentTarget)} data-appearance-jump="">Jump to preview</Button>
        <span className="dude-eyebrow">Opens the actual-size preview in the context pane. It follows these choices.</span>
      </div>}
      {message && <Notice intent={message.intent} narrow title={message.title}
        data-appearance-message={state.message}
        actions={message.retry && <Button variant="default" disabled={Boolean(state.pending)} focusableWhenDisabled
          onClick={() => void retryPreferenceRead()} data-appearance-retry="">Retry</Button>}>
        <div>{message.text}</div>
      </Notice>}
      {group('followAppTheme', 'Appearance source', SOURCE_OPTIONS, { attribute: { 'data-follow-app-theme': '' } })}
      {following && !state.hostSupplied && <Notice intent="info" narrow role="note"
        aria-label="GitHub app theme not available" data-appearance-note="">
        <div>{APPEARANCE_NO_HOST}</div>
      </Notice>}
      {group('theme', 'Theme', Object.entries(BAKED_THEMES).map(([value, theme]) => [value, theme.name, theme.description]), hostOwned)}
      {group('mode', 'Mode', PREFERENCE_CHOICES.mode.values.map(value => [value, PREFERENCE_CHOICES.mode.word(value)]), hostOwned)}
      {group('fontSource', 'Fonts', PREFERENCE_CHOICES.fontSource.values.map(value =>
        [value, PREFERENCE_CHOICES.fontSource.word(value), FONT_HINTS[value]]), hostOwned)}
      <details className="dude-property-section" data-appearance-fonts="">
        <summary>Effective fonts</summary>
        {following ? <p className="dude-prose">The GitHub app&apos;s fonts where it supplies them, otherwise your system faces.</p>
          : <dl className="dude-font-report">
            <dt>Requested text face</dt><dd>{faces(stacks.ui).slice(0, 3).join(', ')}…</dd>
            <dt>Requested code face</dt><dd>{faces(stacks.mono).slice(0, 3).join(', ')}…</dd>
            <dt>Effective</dt><dd>The first installed face in each list. The browser does not report which one it used, so Canvas does not claim one.</dd>
          </dl>}
      </details>
      {group('textScale', 'Text size', PREFERENCE_CHOICES.textScale.values
        .slice().sort((a, b) => a - b)
        .map(value => [value, PREFERENCE_CHOICES.textScale.word(value)]), hostOwned)}
      {group('density', 'Density', PREFERENCE_CHOICES.density.values.map(value =>
        [value, PREFERENCE_CHOICES.density.word(value), DENSITY_HINTS[value]]))}
      {ownPending && <Spinner size="xs" label={APPEARANCE_PENDING[state.pending]}
        className="dude-appearance-pending" data-appearance-pending={state.pending} />}
      <span className="dude-eyebrow">Appearance choices are saved for you on this computer and apply to every project. They create no
        repository files. Windows contrast themes and forced colors replace these colors; words and shapes keep every state readable.</span>
      <p className="dude-visually-hidden" role="status" aria-live="polite" aria-atomic="true" data-appearance-status="">{state.status}</p>
      <p className="dude-visually-hidden" role="alert" aria-atomic="true" data-appearance-alert="">{state.alert}</p>
    </div>}
  </div>;
}

/**
 * Settings holds four local sections. Packs stays mounted while Appearance,
 * Accounts, or About is shown, so its view, selection, and pack action
 * survive a section switch; only its dialogs close, and they reopen on return
 * under the existing focus rules. The saved appearance choice lives outside
 * this workspace-keyed component, and Accounts shows the session's GitHub
 * sign-in from the hook (089). The Packs view (sub: Installed, Available, or
 * Add/import) belongs to the shell, which names it in the footer and header,
 * and clears it with the section. Add/import keeps its typed Source here; the
 * list view is kept beside it, so a trip to Add/import and back keeps the
 * filters, page, and selection.
 */
export function Settings({ data, active, section, onSection, sub, onSub, onPermission, onAboutRead, updates, onPreview,
  previewShown, previewAsDialog = false, heading: shellHeading, onOpenApp = null, targetPack = null }) {
  const { packs, packsLoading: loading, issues: { packs: issue } } = data;
  const id = useId();
  const packsShown = active && section === 'packs';
  const onSources = sub === 'sources';
  // The open list or Sources owns the one shared details pane and, for a list,
  // the pack action dialog. Add/import owns neither.
  const listShown = packsShown && sub !== 'import';
  const [view, setView] = useState(() => ({ ...INITIAL_VIEW, context: sub === 'available' ? 'available' : 'installed', snapshot: packs }));
  // The open pack action: what a details button asked for, until its dialog closes.
  const [action, setAction] = useState(null);
  // Sources keeps its own selection beside the list view, so a trip to Sources
  // and back keeps the filters, page, and selected pack, and the reverse.
  const [sourceKey, setSourceKey] = useState(null);
  const [sourceNote, setSourceNote] = useState(null);
  const [removal, setRemoval] = useState(null);
  const [learned, setLearned] = useState({});
  // The document the reader shows: { key, title, doc } for the details item that opened it.
  const [reading, setReading] = useState(null);
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 1099px)').matches);
  // 089: the shell's top bar carries the Settings page heading when it passes one; the focus rules use it unchanged.
  const ownHeading = useRef(null), heading = shellHeading ?? ownHeading;
  const results = useRef(null), panel = useRef(null), filter = useRef(null), detail = useRef(null);
  const viewWrap = useRef(null), toolbarRef = useRef(null);
  const closeButton = useRef(null), returnToRow = useRef(false), reveal = useRef(null), strip = useRef(null);
  const last = useRef({ list: null, sources: null });
  const actionSequence = useRef(0), actionReturn = useRef(null);
  const reader = useRef(null), readerBody = useRef(null), readerTrigger = useRef(null), readerReturn = useRef(false);
  const sourcesScroll = useRef(null), sourcesHeading = useRef(null), addSource = useRef(null), noteRef = useRef(null);
  const removeRef = useRef(null), reasonRef = useRef(null), focusAvailable = useRef(false), focusAccounts = useRef(false);
  const noteFocus = useRef(false), removeReturn = useRef(false), latest = useRef(null);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 1099px)');
    const change = () => setNarrow(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);

  // Both lists, from this snapshot. `rows` is the open list's rows, held even
  // while that list is not shown (a pending reload keeps its last read), so a
  // selection can still ask whether its row survives. `shown` says whether the
  // list may be listed as the current authority.
  const lists = useMemo(() => ({ installed: listRows(packs, 'installed'), available: listRows(packs, 'available') }), [packs]);
  const syncedView = (sub === 'installed' || sub === 'available') && sub !== view.context
    ? { ...INITIAL_VIEW, context: sub, snapshot: packs } : view;
  const { rows, shown } = lists[syncedView.context];
  // 089: GitHub's refusals in the last Reload read in the approved words, with the allowance that read used.
  const githubLogin = packs?.discovery?.githubLogin ?? null;
  const sourceItems = useMemo(() => withRefusals(packs?.sources?.items, githubLogin), [packs, githubLogin]);
  const sourcesByKey = useMemo(() => new Map((sourceItems ?? []).map(item => [item.key, item])), [sourceItems]);
  const options = useMemo(() => sourceOptions(packs, rows, syncedView.context), [packs, rows, syncedView.context]);
  // A source that is no longer an option (removed, or a group no row carries) filters nothing.
  const knownSource = value => options.some(([option]) => option === value) ? value : '';
  // A replacement (including a pending reload) keeps this browser's filters,
  // page, and selection while the selected row is still among the rows it holds
  // and the filters still list it (FR-090). With no selection, or a removed one,
  // the existing reset applies, still keeping the context. Do it before
  // committing detail, so no removed row or old-snapshot row owns a pane.
  let current = syncedView;
  if (syncedView.snapshot !== packs) {
    const kept = syncedView.selected !== null
      && rows.some(row => row.key === syncedView.selected && matchesFilters(row, { tag: syncedView.tag, source: knownSource(syncedView.source) }));
    current = kept ? { ...syncedView, snapshot: packs } : { ...INITIAL_VIEW, context: syncedView.context, snapshot: packs };
  }
  const filters = { tag: current.tag, source: knownSource(current.source) };
  const installedCurrent = isCurrent(packs?.coverage.installed);
  const catalogCurrent = isCurrent(packs?.coverage.catalog);
  const catalogReadable = isReadable(packs?.coverage.catalog);
  const catalogState = packs?.coverage.catalog?.state;
  const projectCoverage = packs?.project?.coverage;
  const projectCurrent = isCurrent(projectCoverage);
  // Every use case a read catalog declares, from the rows themselves (installed
  // rows keep the metadata of the source they match), so several sources and a
  // partial read still offer the use cases they did read.
  const tags = useMemo(() => catalogReadable
    ? [...new Set((packs?.items ?? []).flatMap(item => item.use_cases ?? []))].sort() : [], [packs, catalogReadable]);
  // Filtering precedes paging, over the whole list. The selected row is found
  // there, not only on the page being shown, and owns its page: a refresh that
  // moved the row moved the page with it, so closing its details always
  // returns focus to a row on the page that is showing.
  const matches = useMemo(() => rows.filter(row => matchesFilters(row, filters)), [rows, filters.tag, filters.source]);
  const selectedAt = current.selected === null ? -1 : matches.findIndex(row => row.key === current.selected);
  const pages = Math.ceil(matches.length / PAGE_SIZE);
  const followed = selectedAt >= 0 ? Math.floor(selectedAt / PAGE_SIZE) + 1 : null;
  const page = followed ?? Math.min(current.page, Math.max(1, pages));
  if (followed !== null && followed !== current.page) current = { ...current, page: followed };
  if (current !== view) setView(current);
  const offset = (page - 1) * PAGE_SIZE;
  const visible = shown ? matches.slice(offset, offset + PAGE_SIZE) : [];
  const selected = selectedAt >= 0 ? matches[selectedAt] : null;
  // Sources: the selected source row, and the one key the details pane is for.
  const sourceRows = sourceItems ?? [];
  if (sourceKey !== null && sourceItems && !sourcesByKey.has(sourceKey)) setSourceKey(null);
  const selectedSource = onSources && sourceKey !== null ? sourcesByKey.get(sourceKey) ?? null : null;
  const detailKey = onSources ? selectedSource?.key ?? null : selected?.key ?? null;
  const owner = onSources ? 'sources' : 'list';
  // The reader belongs to one details item: it closes with its details, or when they show another item.
  if (reading && (!listShown || reading.key !== detailKey)) setReading(null);
  // The confirmation is for one source: if the next read no longer lists it, there is nothing left to confirm.
  const removing = removal && sourceItems ? sourcesByKey.get(removal.key) ?? null : null;
  if (removal && sourceItems && !removing) setRemoval(null);
  const unknownTags = current.context === 'installed' ? rows.filter(row => row.pack?.use_cases === null).length : 0;
  const partialTags = current.context === 'installed' && Boolean(current.tag) && unknownTags > 0;
  const staleInstalled = current.context === 'installed' && shown && !installedCurrent;
  // Project rows join the Installed count only while both reads are current or
  // known empty; otherwise the count is unknown, and a failed project read says
  // "known" instead of presenting a partial total. A partial catalog read lists
  // only what its readable sources found, so Available says "known" too.
  const projectKnown = current.context === 'installed' && shown && installedCurrent && !projectCurrent;
  const partialCatalog = current.context === 'available' && catalogState === 'partial';
  const known = partialTags || projectKnown || partialCatalog;
  const totals = {
    installed: installedCurrent && projectCurrent && packs?.installed && packs.items ? lists.installed.rows.length : null,
    available: lists.available.shown ? lists.available.rows.length : null,
  };
  const coverage = key => packs?.coverage[key]?.state || (loading ? 'loading' : 'unavailable');
  const catalogText = catalogCoverageText(packs) === 'unavailable' ? coverage('catalog') : catalogCoverageText(packs);
  const contextLabel = current.context === 'installed' ? 'Installed' : 'Available';
  const filtered = Boolean(filters.tag || filters.source);
  // 084: Bundle upstream beside a local library. Before the first Reload, Available says what Reload packs adds
  // (FR-009, FR-010); filtered to that source after a read that left it no Available row, it says why (FR-016).
  const upstream = sourceRows.find(item => besideLibrary(item)) ?? null;
  const filteredSource = filters.source ? sourcesByKey.get(filters.source) : null;
  const localWins = current.context === 'available' && besideLibrary(filteredSource) && filteredSource.status === 'read';
  // 089: the guidance for what GitHub refused in that read, once each, in the coverage notice.
  const refusals = refusalNotes(sourceRows, githubLogin);
  const count = !shown ? 'Count unavailable' : !matches.length ? `0${known ? ' known' : ''} matches`
    : `${offset + 1}–${offset + visible.length} of ${matches.length}${known ? (filtered ? ' known matches' : ' known')
      : staleInstalled ? ' last read' : filtered ? ' matches' : ''}`;
  const pageLabel = !shown ? 'Unavailable' : !pages ? 'No pages' : `Page ${page} of ${pages}`;
  const viewLabel = value => value === 'import' ? 'Add/import' : value === 'sources' ? 'Sources'
    : `${CONTEXTS.find(([context]) => context === value)[1]} ${totals[value] ?? '?'}`;
  // Only a pack row owns operations, and each is keyed by the pack's name.
  // 104: installed pack cards also offer Open app + Remove app (when app installed & non-app files exist)
  // or Install app (when pack is installed and has a locally available uninstalled app).
  const installedPackApps = selected?.pack?.installed
    ? (data.packApps?.items ?? []).filter(item => item.pack === selected.name) : [];
  const availablePackApps = selected?.pack?.installed
    ? (data.packApps?.available ?? []).filter(item => item.pack === selected.name && item.packInstalled) : [];
  const hasNonAppFiles = Boolean(selected?.pack?.files?.some(file => !file.startsWith('.github/apps/')));
  const actions = selected?.pack
    ? selected.pack.installed
      ? [
        ...(installedPackApps.length > 0 && hasNonAppFiles ? ['remove-app'] : []),
        ...(installedPackApps.length === 0 && availablePackApps.length > 0 ? ['add-app'] : []),
        'refresh', 'remove',
      ]
      : ['install']
    : [];
  const actionReasons = Object.fromEntries(actions.map(operation => [operation, packActionReason(data, operation)]));
  const actionWhy = [...new Set(Object.values(actionReasons).filter(Boolean))].join(' ');
  const openAction = (operation, trigger) => {
    const pack = selected.pack;
    const isRemoval = operation === 'remove' || operation === 'remove-app';
    const isRefreshLike = operation === 'refresh' || operation === 'add-app';
    const custom = isRefreshLike && pack.source?.custom === true && !sourcesByKey.has(pack.sourceKey);
    const key = operation === 'install' ? pack.sourceKey : isRemoval || custom ? null
      : sourcesByKey.has(pack.sourceKey) ? pack.sourceKey : packs?.sources?.defaultKey ?? null;
    const source = key ? sourcesByKey.get(key) ?? null : null;
    const added = source?.scope === 'project';
    setAction({
      id: ++actionSequence.current, operation, name: selected.name, trigger,
      source: operation === 'install' && added ? key : null,
      checking: operation === 'remove-app' ? 'Checking installed app files...'
        : operation === 'remove' ? 'Checking installed files...'
        : `Checking ${source?.name ?? (custom ? selected.label : 'the default catalog')}...`,
      label: source ? sourceLabel(source) : operation === 'install' || custom ? selected.label : 'Default catalog',
      changes: operation === 'refresh' && !custom && key !== pack.sourceKey
        ? `${recordedText(pack.source)} -> ${source ? `${source.name} (${source.repository ?? source.location})` : 'the default catalog'}`
        : null,
      resolves: isRemoval || added || custom ? null : {
        upstream: sourceRows.find(item => item.builtin === 'bundle-upstream') ?? null,
        fallback: sourcesByKey.get(packs?.sources?.defaultKey) ?? null,
        recordedKey: pack.sourceKey ?? null, recorded: pack.source ?? null,
      },
    });
  };
  // Closing returns focus to the button that opened the dialog, else the view's heading (see the effect below).
  const closeAction = () => {
    actionReturn.current = action && { trigger: action.trigger, operation: action.operation };
    setAction(null);
  };
  // Show in Installed after an install: the same local view change as Add/import's, which focuses the details' Close.
  const showActionPack = key => {
    actionReturn.current = null;
    setAction(null);
    showInstalled(key);
  };
  const actionShowKey = action?.operation === 'install' && !loading
    ? lists.installed.rows.find(row => row.pack && row.name === action.name)?.key ?? null : null;
  // Add/import's Show in Installed. Only an Applied result offers it, and only
  // for a project row the Installed list holds right now: the project read must
  // be current, and a pending or failed one says so instead of guessing.
  const importStatus = importRequestStatus(data);
  const importResult = importStatus?.phase === 'applied' ? importStatus.acknowledgment : null;
  const projectReading = loading || projectCoverage?.reason === 'read_pending'
    || (projectCoverage?.state === 'stale' && !projectCoverage.message);
  const showKey = firstArtifactKey(importResult?.written);
  const show = !importResult ? null : projectReading ? { reason: SHOW_REASONS.pending }
    : !projectCurrent ? { reason: SHOW_REASONS.unavailable }
      : showKey && lists.installed.shown && lists.installed.rows.some(row => row.key === showKey) ? { key: showKey }
        : { reason: SHOW_REASONS.absent };

  // A row is found by its opaque key in whichever table is open: a list or Sources.
  const rowsRoot = () => (onSources ? sourcesScroll : results).current;
  const rowFor = key => [...(rowsRoot()?.querySelectorAll(onSources ? '[data-source-row]' : '[data-pack-row]') || [])]
    .find(node => node.getAttribute(onSources ? 'data-source-row' : 'data-pack-row') === key);
  // The scroller is the rows, or the whole panel where the panel scrolls as one
  // column (its rows are then not a scroll container), so a page or filter
  // change resets whichever one the user is scrolling.
  const resetScroll = () => {
    const rowsScroll = results.current && getComputedStyle(results.current).overflowY !== 'visible';
    const scroller = rowsScroll ? results.current : panel.current;
    if (scroller) scroller.scrollTop = 0;
  };
  // Focus a row and bring it into view below the sticky header (the row's own
  // scroll margin), whether the rows or the whole panel scroll. Only a row this
  // render still lists counts: the grid drops a gone row's node one render
  // later, so focusing that node would leave focus on nothing.
  const focusRow = key => {
    const row = (onSources ? sourceRows : visible).some(item => item.key === key) ? rowFor(key) : undefined;
    if (!row) return false;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'nearest' });
    return true;
  };
  // The grid commits a page's rows after this render, so a row that is not in
  // the DOM yet is brought into view when it arrives.
  const revealRow = key => {
    const row = rowFor(key);
    if (row) { row.scrollIntoView({ block: 'nearest' }); return; }
    const watch = new MutationObserver(() => {
      const arrived = rowFor(key);
      if (!arrived) return;
      watch.disconnect();
      arrived.scrollIntoView({ block: 'nearest' });
    });
    watch.observe(rowsRoot(), { childList: true, subtree: true });
    setTimeout(() => watch.disconnect(), 1000);
  };
  const close = () => {
    returnToRow.current = true;
    if (onSources) setSourceKey(null);
    else setView(previous => ({ ...previous, selected: null }));
  };
  const closeReader = () => {
    readerReturn.current = true;
    setReading(null);
  };
  // The reader is a second native modal, stacked over the details at any
  // width, that opens on its scrolling body. Closing it by Escape or Close
  // returns focus to the button that opened it, or to the details' Close if
  // that button is gone (the pack action dialog's rule). It runs before the
  // details effect, so details closing with it still find focus inside them.
  useLayoutEffect(() => {
    const dialog = reader.current;
    if (reading) {
      if (!dialog.open) dialog.showModal();
      readerBody.current.scrollTop = 0;
      readerBody.current.focus({ preventScroll: true });
      return;
    }
    if (dialog.open) dialog.close();
    if (!readerReturn.current) return;
    readerReturn.current = false;
    const trigger = readerTrigger.current;
    (trigger?.isConnected && trigger.getClientRects().length ? trigger : closeButton.current)?.focus({ preventScroll: true });
  }, [reading]);
  // The one details pane serves the lists and Sources, each with its own last
  // selection, so a trip to the other keeps this one's focus rules intact.
  useLayoutEffect(() => {
    const dialog = detail.current;
    const focused = document.activeElement;
    if (!listShown) {
      if (dialog.open) dialog.close();
      return;
    }
    // The pack action dialog is the top layer. Keep the native detail mode
    // underneath it until it closes, and never reopen the details over it;
    // details whose row left the list (after an install or a removal) close now.
    if (action) {
      if (!detailKey && dialog.open) dialog.close();
      return;
    }
    // So is an open reader, which belongs to these details.
    if (reading) return;
    // A pack action dialog that just closed returns focus to the button that
    // opened it, else that button re-rendered, else the view's heading.
    const closing = actionReturn.current;
    actionReturn.current = null;
    if (!detailKey) {
      const restore = Boolean(closing) || returnToRow.current || (last.current[owner]
        && (dialog.contains(focused) || focused === document.body));
      // Native modal inertness ends before restoring a surviving row/heading.
      if (dialog.open) dialog.close();
      if (closing) heading.current?.focus({ preventScroll: true });
      else if (restore) { if (!focusRow(last.current[owner])) (onSources ? sourcesHeading : heading).current?.focus({ preventScroll: true }); }
      else if (focused?.isConnected && document.activeElement !== focused) focused.focus({ preventScroll: true });
      last.current[owner] = null;
      returnToRow.current = false;
      reveal.current = null;
      return;
    }
    const changedMode = dialog.open && dialog.matches(':modal') !== narrow;
    if (changedMode) dialog.close();
    if (!dialog.open) {
      if (narrow) dialog.showModal();
      else dialog.show();
    }
    const usable = node => Boolean(node?.isConnected && node.getClientRects().length && !node.disabled);
    const trigger = closing && [closing.trigger, dialog.querySelector(`[data-pack-operation="${closing.operation}"]`)].find(usable);
    // Show in Installed, or a source just added: Close takes focus, and the row
    // is brought into view below the sticky header, whichever page and scroller hold it.
    if (reveal.current === detailKey) {
      reveal.current = null;
      closeButton.current?.focus({ preventScroll: true });
      revealRow(detailKey);
    } else if (trigger) trigger.focus({ preventScroll: true });
    else if (closing || last.current[owner] !== detailKey || changedMode) closeButton.current?.focus({ preventScroll: true });
    // A retained wide pane reopens beside the results without taking focus
    // from the section tab that revealed it; show() alone would move focus in.
    else if (!narrow && focused?.isConnected && document.activeElement !== focused) focused.focus({ preventScroll: true });
    last.current[owner] = detailKey;
  }, [listShown, detailKey, onSources, narrow, current.snapshot, action, reading]);

  const changeFilters = patch => {
    setView(previous => {
      const next = { ...previous, ...patch, page: 1 };
      const firstPage = (shown ? rows : []).filter(row => matchesFilters(row, { tag: next.tag, source: knownSource(next.source) }))
        .slice(0, PAGE_SIZE);
      return { ...next, selected: firstPage.some(row => row.key === previous.selected) ? previous.selected : null };
    });
    resetScroll();
  };
  const changePage = next => {
    setView(previous => ({ ...previous, page: next, selected: null }));
    resetScroll();
    heading.current.focus({ preventScroll: true });
  };
  // Changing between the two lists starts the new list afresh (063). Add/import
  // and Sources keep the list view as it was, so returning to the same list
  // finds its filters, page, and selection unchanged.
  const selectSub = value => {
    if (value === sub) return;
    if ((value === 'installed' || value === 'available') && value !== current.context) {
      setView({ ...INITIAL_VIEW, context: value, snapshot: packs });
      resetScroll();
    }
    if (sub === 'sources') setSourceNote(null);
    onSub(value);
  };
  // A local view change that requests nothing: Installed opens with its filters
  // reset on the page that holds the row, which is selected and revealed, and
  // details Close takes focus (see the layout effect).
  const showInstalled = key => {
    const at = lists.installed.rows.findIndex(row => row.key === key);
    if (at < 0) return;
    reveal.current = key;
    setView({ ...INITIAL_VIEW, context: 'installed', selected: key, page: Math.floor(at / PAGE_SIZE) + 1, snapshot: packs });
    onSub('installed');
  };
  // Deep-link from Apps > View pack: select the target pack row when present in the loaded snapshot.
  const appliedPackTarget = useRef(null);
  useEffect(() => {
    if (!targetPack || appliedPackTarget.current === targetPack.seq || !packsShown) return;
    const installedMatch = lists.installed.rows.find(row => row.pack && row.name === targetPack.name);
    if (installedMatch) {
      appliedPackTarget.current = targetPack.seq;
      showInstalled(installedMatch.key);
      return;
    }
    const availableMatch = lists.available.rows.find(row => row.pack && row.name === targetPack.name);
    if (availableMatch) {
      appliedPackTarget.current = targetPack.seq;
      const at = lists.available.rows.indexOf(availableMatch);
      reveal.current = availableMatch.key;
      setView({ ...INITIAL_VIEW, context: 'available', selected: availableMatch.key, page: Math.floor(at / PAGE_SIZE) + 1, snapshot: packs });
      onSub('available');
    }
  }, [targetPack, packsShown, lists, packs]);

  // Show packs in Available: the same local view change as choosing that Source
  // in Available's filter by hand, with the Use case and page reset and nothing
  // selected. No read and no request. Focus lands on the Available tab, or on
  // the View Dropdown where the tabs give way to it.
  const showPacks = key => {
    setView({ ...INITIAL_VIEW, context: 'available', source: key, snapshot: packs });
    focusAvailable.current = true;
    onSub('available');
  };
  useLayoutEffect(() => {
    if (!focusAvailable.current || sub !== 'available') return;
    focusAvailable.current = false;
    const tab = strip.current?.querySelector('[data-pack-context="available"]');
    (tab?.getClientRects().length ? tab : strip.current?.querySelector('[data-pack-view] [role="combobox"]'))
      ?.focus({ preventScroll: true });
  }, [sub]);
  // Sources' Settings > Accounts (089): the same local change as choosing the
  // Accounts tab, which then takes focus, as Show packs focuses Available's tab.
  // It starts no sign-in and reads nothing; Packs stays as it was.
  const openAccounts = () => {
    focusAccounts.current = true;
    onSection('accounts');
  };
  useLayoutEffect(() => {
    if (!focusAccounts.current || section !== 'accounts') return;
    focusAccounts.current = false;
    document.getElementById(`${id}-section-accounts`)?.focus({ preventScroll: true });
  }, [section, id]);
  const cellClass = columnId => columnId === 'name' ? cn('dude-pack-name-cell', current.context === 'installed' && 'dude-pack-name-cell-typed')
    : columnId === 'type' ? 'dude-pack-type-cell' : 'dude-pack-source-cell';
  // The project read is its own coverage: while it is pending or failed the
  // packs stay listed and the notice says why Installed shows a known count.
  const projectPending = projectCoverage?.reason === 'read_pending';

  // What this tab already knows uses a source: the installed packs the server
  // matched to it, and every installed pack an earlier refusal named. It is
  // advisory; the server decides again at the write, and no state feed makes it
  // authoritative.
  const usesOf = item => {
    // A refusal's blockers hold only until the next snapshot: a fresh read is the better authority.
    const named = learned[item.key]?.at === packs ? learned[item.key] : null;
    return { installed: [...new Set([...(item.installedNames ?? []), ...(named?.installed ?? [])])] };
  };
  const selectSource = key => setSourceKey(key);
  const askRemove = (item, trigger) => {
    setSourceNote(null);
    setRemoval({ key: item.key, trigger, busy: false, refusal: null });
  };
  const closeRemoval = () => { removeReturn.current = true; setRemoval(null); };
  const confirmRemove = async source => {
    setRemoval(previous => ({ ...previous, busy: true, refusal: null }));
    const result = await data.removeSource(source.key);
    if (!latest.current.mounted) return;
    if (result.ok) {
      // Only the entry is gone: no pack, file or other source was touched. The one
      // read that follows is the hook's; the details close with their row.
      setRemoval(null);
      setSourceKey(null);
      setSourceNote({ intent: 'success', title: 'Removed',
        text: `${source.name} was removed from this project's source list. Installed packs and files were not changed.` });
      noteFocus.current = true;
      return;
    }
    if (result.code === 'source_in_use' && result.blockers) {
      const named = blockersOf(result.blockers);
      setLearned(previous => ({ ...previous, [source.key]: { ...named, at: latest.current.packs } }));
    }
    setRemoval(previous => previous && ({ ...previous, busy: false, refusal: removalRefusal(result) }));
  };
  // After the dialog closes, focus returns to Remove, or to the reason that now
  // explains why it is disabled, or to the view's heading; a success moves to its status.
  useLayoutEffect(() => {
    if (removal) return;
    if (noteFocus.current) {
      noteFocus.current = false;
      removeReturn.current = false;
      (noteRef.current ?? sourcesHeading.current)?.focus({ preventScroll: true });
    } else if (removeReturn.current) {
      removeReturn.current = false;
      const button = removeRef.current;
      (button?.isConnected && !button.disabled && button.getClientRects().length ? button
        : reasonRef.current?.isConnected ? reasonRef.current : sourcesHeading.current)?.focus({ preventScroll: true });
    }
  }, [removal, sourceNote, sourceKey]);
  // A saved source opens in details only after the one read that follows the save
  // has committed its snapshot, and only while Sources is still the open view with
  // no dialog on top and the row still there. Below 1100px that opens the details
  // overlay, so it must never cover Add, Remove, or a hidden view.
  const sourceAdded = async result => {
    const committed = await result.read;
    const now = latest.current;
    if (!now.mounted || !now.onSources || !now.packsShown || !committed?.sources?.items.some(item => item.key === result.key)) return;
    if (document.querySelector('[data-source-add-dialog][open], [data-source-remove-dialog][open]')) return;
    reveal.current = result.key;
    setSourceKey(result.key);
  };
  latest.current = { ...(latest.current ?? {}), onSources, packsShown, packs, mounted: latest.current?.mounted ?? true };
  useEffect(() => {
    latest.current.mounted = true;
    return () => { latest.current.mounted = false; };
  }, []);
  const pane = onSources ? selectedSource && {
    eyebrow: `Pack source · ${selectedSource.scope === 'builtin' ? 'Built in' : 'This project'}`, title: selectedSource.name,
    closeLabel: 'Close source details', bodyLabel: 'Source details' }
    : selected && {
      eyebrow: selected.project ? 'Installed · This project' : `${contextLabel} · Workspace scope`,
      title: !selected.pack || selected.pack.installed || !sourcesByKey.has(selected.pack.sourceKey) ? selected.name
        : `${selected.name} - ${sourcesByKey.get(selected.pack.sourceKey).name}`,
      closeLabel: selected.project ? 'Close project details' : 'Close pack details',
      bodyLabel: selected.project ? 'Project agent or skill details' : 'Pack metadata, source, and files' };
  // A Details button opens its document in the reader, which reads nothing.
  const readDocument = (doc, trigger) => {
    readerTrigger.current = trigger;
    setReading({ key: detailKey, title: pane.title, doc });
  };

  const subItems = SUBS.map(([value]) => ({ value, label: viewLabel(value) }));
  const displayTags = filters.tag && !tags.includes(filters.tag) ? [filters.tag, ...tags] : tags;
  const tagItems = [{ value: '', label: 'All use cases' }, ...displayTags.map(tag => ({ value: tag, label: tag }))];
  const sourceFilterItems = [{ value: '', label: 'All sources' }, ...options.map(([value, text]) => ({ value, label: text }))];
  const columns = COLUMNS[current.context];

  return <div className="dude-settings" data-settings="">
    <header className="dude-settings-header">
      {!shellHeading && <h1 ref={heading} id={`${id}-heading`} className="dude-title" tabIndex={-1}>Settings</h1>}
      <Tabs value={section} onValueChange={value => { if (value && value !== section) onSection(value); }}
        className="dude-settings-sections-wrap">
        <TabsList activateOnFocus className="dude-settings-sections border-b-0" aria-label="Settings sections">
          {SECTIONS.map(([value, label, Icon]) => <TabsTrigger key={value} value={value} id={`${id}-section-${value}`}
            className="dude-section-tab" data-settings-section={value} aria-controls={`${id}-${value}`}>
            <span data-slot="tab-icon" aria-hidden="true" className="inline-flex items-center"><Icon /></span>
            <span>{label}</span>
          </TabsTrigger>)}
        </TabsList>
      </Tabs>
    </header>
    <div role="tabpanel" id={`${id}-packs`} aria-labelledby={`${id}-section-packs`} hidden={section !== 'packs'}
      className={cn('dude-pack-layout', detailKey && !narrow && listShown && 'dude-pack-layout-selected')}>
    <section className="dude-pack-browser" aria-labelledby={`${id}-section-packs`}>
      <div ref={strip} className="dude-pack-strip">
        <Tabs value={sub} onValueChange={value => value && selectSub(value)} className="dude-pack-tabs-wrap">
          <TabsList activateOnFocus className="dude-pack-tabs border-b-0" aria-label="Pack context">
            {SUBS.map(([value, label]) => value === 'import' || value === 'sources'
              ? <TabsTrigger key={value} value={value} id={`${id}-${value}`} className="dude-pack-tab" data-pack-context={value}
                aria-controls={`${id}-${value}-panel`}>{label}</TabsTrigger>
              : <TabsTrigger key={value} value={value} id={`${id}-${value}`}
                className="dude-pack-tab" data-pack-context={value} aria-controls={`${id}-results`}
                aria-label={`${label} (${totals[value] ?? 'unknown'}${value === 'available' && catalogState === 'partial'
                  && totals.available !== null ? ' known' : ''})`}>
                <span>{label} <span className="dude-pack-tab-count" data-pack-total={value}>{totals[value] ?? '?'}</span></span>
              </TabsTrigger>)}
          </TabsList>
        </Tabs>
        <Field ref={viewWrap} className="dude-pack-view" data-pack-view="">
          <FieldLabel id={`${id}-view-label`} htmlFor={`${id}-view-trigger`}>View</FieldLabel>
          <Select items={subItems} value={sub} onValueChange={next => next && selectSub(next)}>
            <SelectTrigger id={`${id}-view-trigger`} aria-labelledby={`${id}-view-label`} className="dude-pack-filter">
              <SelectValue className="data-[placeholder]:text-foreground">{viewLabel(sub)}</SelectValue>
            </SelectTrigger>
            <SelectContent container={viewWrap}>
              <SelectGroup>
                {SUBS.map(([value]) => <SelectItem key={value} value={value} label={viewLabel(value)} data-option-value={value}>
                  {viewLabel(value)}
                </SelectItem>)}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      </div>
      <div ref={panel} className="dude-pack-panel" role="tabpanel" id={`${id}-results`} hidden={sub === 'import' || onSources}
        aria-labelledby={`${id}-${current.context}`}>
        <div ref={toolbarRef} className="dude-pack-toolbar" data-pack-toolbar="">
          <Field className="dude-pack-filter-field dude-pack-filter-first" disabled={!catalogReadable || undefined}
            data-disabled={!catalogReadable ? '' : undefined}>
            <FieldLabel id={`${id}-tag-label`} htmlFor={`${id}-tag-trigger`}>Use case</FieldLabel>
            <Select items={tagItems} value={filters.tag} disabled={!catalogReadable}
              onValueChange={next => { if (catalogReadable) changeFilters({ tag: next ?? '' }); }}>
              <SelectTrigger ref={filter} id={`${id}-tag-trigger`} aria-labelledby={`${id}-tag-label`} className="dude-pack-filter">
                <SelectValue className="data-[placeholder]:text-foreground">{filters.tag || 'All use cases'}</SelectValue>
              </SelectTrigger>
              <SelectContent container={toolbarRef}>
                <SelectGroup>
                  <SelectItem value="" label="All use cases" data-option-value="">All use cases</SelectItem>
                  {displayTags.map(tag => <SelectItem key={tag} value={tag} label={tag} data-option-value={tag}>{tag}</SelectItem>)}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field className="dude-pack-filter-field">
            <FieldLabel id={`${id}-source-label`} htmlFor={`${id}-source-trigger`}>Source</FieldLabel>
            <Select items={sourceFilterItems} value={filters.source}
              onValueChange={next => changeFilters({ source: next ?? '' })}>
              <SelectTrigger id={`${id}-source-trigger`} aria-labelledby={`${id}-source-label`} className="dude-pack-filter"
                data-pack-source-filter="">
                <SelectValue className="data-[placeholder]:text-foreground">
                  {options.find(([value]) => value === filters.source)?.[1] ?? 'All sources'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent container={toolbarRef}>
                <SelectGroup>
                  <SelectItem value="" label="All sources" data-option-value="">All sources</SelectItem>
                  {options.map(([value, text]) => <SelectItem key={value} value={value} label={text} data-option-value={value}>{text}</SelectItem>)}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Button className="dude-pack-clear" onClick={() => { changeFilters({ tag: '', source: '' }); filter.current?.focus(); }}>Clear</Button>
        </div>
        <div ref={results} className="dude-pack-scroll" data-pack-scroll="" aria-busy={loading}>
          {(issue || !installedCurrent || !catalogCurrent) && <div className="dude-pack-read-notice" role="status" data-pack-coverage="">
            <span className="font-semibold">Installed: {coverage('installed')} · Catalog: {catalogText}</span>
            <span>{issue || (loading ? 'Reading pack information. Retained records are for inspection only.'
              : catalogState === 'not_read' && installedCurrent
                ? 'Nothing is read until you choose Reload packs, so use cases and Available are unknown.'
                : catalogState === 'partial' && packs.sources?.state === 'unavailable'
                  ? 'The saved source list could not be read, so added sources are unavailable. Built-in sources are still listed. This is not a confirmed empty list.'
                  : catalogState === 'partial' ? 'Some sources could not be read. Packs from them are not listed.'
                    : catalogState === 'unavailable' && refusals.length ? refusals.join(' ')
                      : packs?.coverage.installed.message || packs?.coverage.catalog.message
                        || 'Pack information is unavailable. Reload packs to try again.')}</span>
            {catalogState === 'partial' && !loading && sourceRows.filter(item => item.status === 'unavailable').map(item =>
              <span key={item.key} data-pack-source-failure="">{sourceLabel(item)}: {sourceStatus(item).text}</span>)}
            {catalogState === 'partial' && !loading && refusals.map(text => <span key={text} data-pack-refusal="">{text}</span>)}
            {catalogState === 'partial' && !loading && <span>Packs from unavailable sources are not listed. Counts are known counts,
              not totals, and an empty result is not a confirmed empty list.</span>}
            {!catalogReadable && catalogState !== 'not_read' && <span>Use-case filtering and Available need a current catalog.
              {lists.installed.rows.some(row => row.pack) && ' Recorded installed files and source remain inspectable.'}</span>}
          </div>}
          {current.context === 'installed' && shown && !projectCurrent && <div className="dude-pack-read-notice" role="status" data-pack-project-coverage="">
            <span className="font-semibold">{projectPending ? 'Reading Installed...'
              : `Project agents and skills: ${projectCoverage?.state || 'unavailable'}`}</span>
            <span>{projectPending
              ? `Project agents and skills are being read again. Counts show ? until the read finishes.${packs?.project?.items?.length
                ? ' Rows from the last read stay for inspection only.' : ''}`
              : projectCoverage?.message || 'Project agents and skills could not be read.'}</span>
            {!projectPending && <span>{installedCurrent ? 'Installed packs are listed and unchanged. ' : ''}Counts are known
              counts, not totals, and this is not a confirmed empty list of project agents and skills.</span>}
          </div>}
          {partialTags && <p className="dude-pack-read-notice" data-pack-tag-coverage="">
            Incomplete tag coverage: {unknownTags} installed {unknownTags === 1 ? 'pack has' : 'packs have'} unavailable use cases.
            {' '}Only known matches are shown; All use cases includes them.
          </p>}
          {visible.length ? <div role="grid" aria-label={current.context === 'installed' ? 'Installed' : 'Available packs'} className="min-w-0">
            <div role="rowgroup" className="dude-pack-table-header">
              <div role="row">
                {columns.map(col => <div key={col.columnId} role="columnheader"
                  className={cn('dude-pack-cell', cellClass(col.columnId))}>
                  {col.header}
                </div>)}
              </div>
            </div>
            <div role="rowgroup">
              {visible.map((item, rowIndex) => <div key={item.key} role="row" tabIndex={0} data-pack-row={item.key}
                aria-label={rowLabel(item, current.context)} aria-selected={selected?.key === item.key}
                className={cn('dude-pack-row', selected?.key === item.key && 'dude-work-selected')}
                onClick={() => setView(previous => ({ ...previous, selected: item.key }))}
                onKeyDown={event => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    setView(previous => ({ ...previous, selected: item.key }));
                  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
                    event.preventDefault();
                    const all = [...event.currentTarget.parentElement.querySelectorAll('[role="row"]')];
                    const next = event.key === 'Home' ? 0 : event.key === 'End' ? all.length - 1
                      : Math.max(0, Math.min(all.length - 1, rowIndex + (event.key === 'ArrowDown' ? 1 : -1)));
                    all[next]?.focus();
                  }
                }}>
                {columns.map(col => <div key={col.columnId} role="gridcell"
                  className={cn('dude-pack-cell', cellClass(col.columnId))}>
                  {col.renderCell(item)}
                </div>)}
              </div>)}
            </div>
          </div> : <div className="dude-empty" data-pack-empty="">
            {current.context === 'available' && catalogState === 'not_read' && !loading ? <>
              <span className="font-semibold">Catalog not read yet</span>
              <span>Available packs come from your sources, so this list is empty and its count is unknown until they are read.</span>
              {upstream && <span>{upstreamNote(upstream)}</span>}
              <Button variant="default" className="self-start" data-pack-reload="" onClick={() => data.reloadPacks()}>
                <RefreshCw data-icon="inline-start" aria-hidden="true" />
                Reload packs
              </Button>
            </> : <>
              <span className="font-semibold">{!shown ? `${contextLabel} ${loading ? 'loading' : 'unavailable'}`
                : filtered && partialCatalog ? 'No known matching packs'
                  : filtered ? 'No matching packs' : current.context === 'installed' ? 'No installed packs' : 'No available packs'}</span>
              <span>{!shown ? 'This is not a confirmed empty list.'
                : filtered && partialCatalog ? (filters.source && sourcesByKey.get(filters.source)?.status === 'unavailable'
                  ? `${sourceLabel(sourcesByKey.get(filters.source))}: ${sourceStatus(sourcesByKey.get(filters.source)).text.replace(/[.\s]+$/, '')}. Its packs are not listed, so this is not a confirmed empty list.`
                  : 'This is not a confirmed empty list: some sources could not be read. Clear the filters to see every known pack in this context.')
                  : filtered ? `${localWins ? `${LOCAL_WINS} ` : ''}Clear the filters to see all packs in this context.`
                    : current.context === 'installed' ? 'The installed profile contains no packs.' : 'No catalog packs are outside installed membership.'}</span>
            </>}
          </div>}
        </div>
        <div className="dude-pack-pager" data-pack-pager="">
          <Button className="dude-pack-page-button" aria-label="Previous pack page"
            disabled={!shown || page <= 1} onClick={() => changePage(page - 1)}>
            <ChevronLeft data-icon="inline-start" aria-hidden="true" />
            <span className="dude-pack-page-label">Previous</span>
          </Button>
          <div className="dude-pack-metrics" role="status" aria-live="polite" aria-atomic="true">
            <span data-pack-count="">{count}</span><span data-pack-page="">{pageLabel}</span>
          </div>
          <Button className="dude-pack-page-button" aria-label="Next pack page"
            disabled={!shown || page >= pages} onClick={() => changePage(page + 1)}>
            <span className="dude-pack-page-label">Next</span>
            <ChevronRight data-icon="inline-end" aria-hidden="true" />
          </Button>
        </div>
      </div>
      <ArtifactImport id={`${id}-import-panel`} labelledBy={`${id}-import`} shown={packsShown && sub === 'import'}
        data={data} show={show} onShow={showInstalled} onPermission={onPermission} />
      <SourcesPanel id={`${id}-sources-panel`} labelledBy={`${id}-sources`} shown={packsShown && onSources} data={data}
        packs={packs} loading={loading} rows={sourceRows} selectedKey={sourceKey} onSelect={selectSource}
        note={sourceNote} onNote={setSourceNote} onAdded={sourceAdded} noteRef={noteRef} scrollRef={sourcesScroll}
        headingRef={sourcesHeading} addRef={addSource} onAccounts={openAccounts} />
    </section>
    <dialog ref={detail} className="dude-pack-detail" aria-labelledby={`${id}-detail-heading`}
      aria-modal={detailKey && narrow ? true : undefined} data-pack-detail={detailKey}
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => {
        if (narrow && event.target === event.currentTarget) {
          const rect = event.currentTarget.getBoundingClientRect();
          if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close();
        }
      }}
      onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
        if (narrow) trapTab(event, detail.current);
      }}>
      {pane && <>
        <header className="dude-pack-detail-header">
          <div className="flex-1 min-w-0"><span className="dude-eyebrow">{pane.eyebrow}</span>
            <h2 id={`${id}-detail-heading`} className="dude-subheading">{pane.title}</h2></div>
          <Button ref={closeButton} variant="subtle" size="icon-sm" aria-label={pane.closeLabel} onClick={close}>
            <X aria-hidden="true" />
          </Button>
        </header>
        <div className="dude-pack-detail-body" tabIndex={0} role="region" data-pack-detail-body="" aria-label={pane.bodyLabel}>
          {onSources ? <SourceBody item={selectedSource} sources={packs?.sources} shown={lists.available.shown} uses={usesOf(selectedSource)}
            reason={sourceWriteReason(data, packs, loading)} onShow={showPacks} onRemove={askRemove} removeRef={removeRef} reasonRef={reasonRef} />
            : selected.project ? <ProjectBody row={selected} coverage={projectCoverage} onRead={readDocument} /> : <>
          {(!installedCurrent || !(catalogReadable || catalogState === 'not_read')) && <span className="dude-pack-read-notice">
            Installed: {coverage('installed')} · Catalog: {catalogText}. Retained facts are for inspection only.
          </span>}
          <p className="dude-prose" data-pack-description="">{selected.pack.description === null
            ? catalogState === 'not_read' ? 'Description not read. Choose Reload packs to read catalogs.'
              : 'Description unavailable; no readable catalog record.'
            : selected.pack.description || 'No description declared.'}</p>
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 pt-2" data-pack-actions="">
              {installedPackApps.map((app, index) => <Button key={app.key} variant="default"
                data-pack-open-app={app.key}
                onClick={() => onOpenApp?.(app.key)}>
                {installedPackApps.length === 1 ? 'Open app' : `Open ${app.name}`}
              </Button>)}
              {actions.map(operation => <Button key={operation} data-pack-operation={operation} aria-haspopup="dialog"
                variant={operation === 'install' || operation === 'add-app' ? 'default' : 'secondary'}
                disabled={Boolean(actionReasons[operation])} aria-describedby={actionWhy ? `${id}-action-reason` : undefined}
                onClick={event => openAction(operation, event.currentTarget)}>{OPERATIONS[operation]}</Button>)}
            </div>
            {actionWhy && <span id={`${id}-action-reason`} className="dude-eyebrow" data-pack-action-why="">{actionWhy}</span>}
          </div>
          <dl className="dude-pack-metadata">
            <dt>Use cases</dt><dd>{selected.tags}</dd>
            <dt>Source</dt><dd data-pack-source="">{selected.label}</dd>
            {!selected.pack.installed && sourcesByKey.has(selected.pack.sourceKey) && <>
              <dt>Location</dt>
              <dd className="dude-code" data-pack-origin="">{whereOf(sourcesByKey.get(selected.pack.sourceKey))}</dd>
              {sourcesByKey.get(selected.pack.sourceKey).type === 'remote' && <>
                <dt>Tracked ref</dt><dd className="dude-code">{sourcesByKey.get(selected.pack.sourceKey).ref}</dd></>}
            </>}
            <dt>Declared tools</dt><dd>Not acquired in this snapshot.</dd>
          </dl>
          <DetailsSection documents={packDocuments(selected.pack, catalogState)}
            note={selected.pack.fromGitHub ? DETAILS_GITHUB_NOTE : null} onRead={readDocument} />
          {selected.pack.installed ? <>
            <h3 className="dude-pack-metadata-heading">Recorded installed source</h3>
            <RecordedSource source={selected.pack.source} />
            <p className="dude-prose" data-pack-source-explanation="">{sourceExplanation(selected, packs, sourcesByKey)}</p>
            <details open className="dude-pack-files">
              <summary>Recorded files ({selected.pack.files?.length ?? 'unknown'})</summary>
              {selected.pack.files ? selected.pack.files.length ? <ul>{selected.pack.files.map(file =>
                <li key={file}><code className="dude-code">{file}</code></li>)}</ul> : <span>No files recorded.</span>
                : <span>Recorded files unavailable.</span>}
            </details>
            <span className="dude-eyebrow">Membership and files: .dude/metadata/profile.md. Recorded source does not verify installed bytes.</span>
          </> : <div className="flex flex-col gap-1 min-w-0"><h3 className="dude-pack-metadata-heading">Projected files</h3>
            <span>Not acquired in this snapshot.</span></div>}
          </>}
        </div>
        <footer className="dude-pack-detail-footer"><Button onClick={close}>Back to results</Button></footer>
      </>}
    </dialog>
    <PackActionDialog action={action} shown={listShown && !onSources} data={data} showKey={actionShowKey}
      showReason={loading ? SHOW_REASONS.pending : SHOW_REASONS.absent} onClose={closeAction} onShow={showActionPack} />
    <dialog ref={reader} className="dude-pack-dialog dude-pack-reader" aria-labelledby={`${id}-reader-heading`}
      data-pack-reader="" onCancel={event => { event.preventDefault(); closeReader(); }}
      onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeReader(); }
        else trapTab(event, reader.current);
      }}>
      {reading && <>
        <header className="dude-pack-detail-header">
          <div className="flex-1 min-w-0"><span className="dude-eyebrow block">{reading.title} details</span>
            <h2 id={`${id}-reader-heading`} className="dude-subheading">{reading.doc.path}</h2></div>
          <Button variant="subtle" size="icon-sm" aria-label="Close details" onClick={closeReader}>
            <X aria-hidden="true" />
          </Button>
        </header>
        <div ref={readerBody} className="dude-pack-detail-body" tabIndex={0} role="region" aria-labelledby={`${id}-reader-heading`}>
          <Markdown text={reading.doc.text} />
        </div>
      </>}
    </dialog>
    <RemoveSourceDialog source={removing} busy={Boolean(removal?.busy)} refusal={removal?.refusal ?? null}
      onConfirm={confirmRemove} onClose={closeRemoval} onReload={() => { data.reloadPacks(); closeRemoval(); }} />
    </div>
    <AccountsPanel id={`${id}-accounts`} labelledBy={`${id}-section-accounts`} shown={active && section === 'accounts'} data={data} />
    <AppearancePanel id={`${id}-appearance`} labelledBy={`${id}-section-appearance`} shown={active && section === 'appearance'}
      onPreview={onPreview} previewShown={previewShown} previewAsDialog={previewAsDialog} />
    <AboutPanel id={`${id}-about`} labelledBy={`${id}-section-about`} shown={active && section === 'about'}
      readAbout={data.readAbout} onRead={onAboutRead} updates={updates} />
  </div>;
}
