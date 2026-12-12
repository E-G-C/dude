// @ts-check
/**
 * Private Canvas project read: the agents and skills a project keeps in its own
 * `dude-local-*` namespace, listed as the read-only rows of Installed.
 *
 * It lists the `dude-local-<name>.agent.md` files of `.github/agents` (with each
 * agent's matching `dude-local-<name>.support/` companions) and the
 * `dude-local-<name>` folders of `.github/skills` (entrypoint `SKILL.md`),
 * however they got there: Canvas import or by hand.
 * It never inspects a pack-owned, core or project-tier entry and never leaves
 * those two folders. It starts no process, makes no network request, keeps no
 * watcher, cache or persisted inventory, and writes nothing. It claims no
 * origin for an artifact and is never authority for a pack operation: pack
 * membership, requests and freshness stay with the profile and the pack read.
 *
 * Containment goes through the engine's no-symbolic-link resolver once per
 * collection and once per artifact root. Every descendant is judged by `lstat`
 * alone: no link is followed or read, and a link keeps its reason visible
 * instead of being counted as a readable file. An entrypoint's metadata is
 * judged from its first 8 KiB. For Details, an entrypoint and the README at the
 * root of its folder are read whole, through the same no-follow open, only when
 * at most 64 KiB. A larger one is listed as too large: an entrypoint is then
 * read only for its first 8 KiB, and a README not at all.
 *
 * Nothing is silently truncated. More than 256 artifacts withholds the whole
 * list; a per-artifact limit withholds only that row's files and count. The
 * result's coverage uses the pack read's `{state, reason, message}` shape.
 * `readProjectArtifacts` rejects only for cancellation or a defect; every
 * filesystem outcome is a reason in its result.
 *
 * Folder entries are read as bytes. A valid UTF-8 name decodes to the exact
 * name on disk, so it can be a path, a key and a lookup. A name that is not
 * valid UTF-8 has no text form: it is never turned into a lossy name or key and
 * is never looked up, because the lossy text names a different path. In a
 * collection it makes the whole list unavailable; inside an artifact it
 * withholds only that row's files and count. A present entry is never dropped.
 *
 * The relative engine imports resolve identically from the authored source
 * tree and from the projected runtime tree.
 */
import { isUtf8 } from 'node:buffer';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatterScalars } from '../../../skills/dude-engine/lib/feature-identity.mjs';
import { classifyPath, isLocalPath } from '../../../skills/dude-engine/lib/ownership.mjs';
import { ENGINE_PATHS, WORKSPACE_PATHS, resolveMutationPath } from '../../../skills/dude-engine/lib/workspace-paths.mjs';

/**
 * A description or declared name: its text, or why there is none. Never an
 * invented value, and never the artifact's path identity.
 * @typedef {{ state: 'read', value: string } | { state: 'unavailable', reason: string, message: string }} ProjectField
 * @typedef {{ path: string, reason: string, message: string }} ProjectNotRead
 * `complete` lists every file; `partial` lists the regular files it read and
 * names each path that was not read; `withheld` lists none and has no count.
 * @typedef {{
 *   state: 'complete' | 'partial' | 'withheld', count: number | null, paths: string[] | null,
 *   notRead: ProjectNotRead[], reason: string | null, message: string | null,
 * }} ProjectFiles
 * `documents` has the pack rows' document shape (see `joinItems` in packs.mjs):
 * the entrypoint, then the README at the root of the skill folder or the agent's
 * `.support/` folder. It is null when the files are withheld or the entrypoint
 * is unreadable or its metadata header unclosed: the row's reason stands instead.
 * @typedef {{ path: string, text: string } | { path: string, tooLarge: true }} ProjectDocument
 * @typedef {{
 *   key: string, type: 'agent' | 'skill', name: string, location: string,
 *   description: ProjectField, declaredName: ProjectField, files: ProjectFiles,
 *   documents: ProjectDocument[] | null,
 * }} ProjectItem
 * @typedef {{ state: 'current' | 'empty' | 'unavailable' | 'stale', reason: string | null, message: string | null }} ProjectCoverage
 * @typedef {{
 *   type: 'agent' | 'skill', name: string, entry: string, directory: string, absolute: string,
 *   relative: string, kind: 'linked' | 'file' | 'directory' | 'unreadable',
 *   stat?: import('node:fs').BigIntStats, code?: string,
 * }} Candidate
 * @typedef {{ files: string[], notRead: ProjectNotRead[] }} Traversal
 */

/**
 * `files` bounds everything an artifact's Files list would show: a regular
 * file, and equally a link, special file or unreadable path that is named as
 * not read, so the list and its not-read notes together never exceed it. A
 * folder that was read is no entry of that list; folders are bounded only by
 * `depth`, the number of path segments below the artifact folder.
 */
const LIMITS = Object.freeze({
  artifacts: 256,
  prefixBytes: 8 * 1024,
  documentBytes: 64 * 1024,
  files: 128,
  depth: 12,
});

const COLLECTIONS = Object.freeze([
  { type: /** @type {const} */ ('agent'), directory: ENGINE_PATHS.AGENTS_DIR },
  { type: /** @type {const} */ ('skill'), directory: ENGINE_PATHS.SKILLS_DIR },
]);
const AGENT_SUFFIX = '.agent.md';
const SUPPORT_SUFFIX = '.support';
const SKILL_ENTRYPOINT = 'SKILL.md';
const README = 'README.md';
const LINKED = 'Linked; not read';
const DESCRIPTION_UNAVAILABLE = 'Description unavailable';
const PREFIX_KIB = `${LIMITS.prefixBytes / 1024} KiB`;
/** Entrypoint reasons that leave a row without documents: its start is not text, or its header is unclosed. */
const NO_DOCUMENTS = Object.freeze(['invalid_utf8', 'closing_delimiter_missing', 'closing_delimiter_late']);
/** A leading metadata header: a `---` line, through the next `---` line (as in catalog-reader.mjs). */
const HEADER_RE = /^---[ \t]*\r?\n(?:[\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)/;

/** A condition that ends the whole read as a coverage, never as an exception. */
class ProjectFailure extends Error {
  /** @param {string} reason @param {string} message @param {'unavailable' | 'stale'} [state] */
  constructor(reason, message, state = 'unavailable') {
    super(message);
    this.reason = reason;
    this.state = state;
  }
}

/** A per-artifact condition that withholds that artifact's files and count. */
class FilesWithheld extends Error {
  /** @param {string} reason @param {string} message */
  constructor(reason, message) {
    super(message);
    this.reason = reason;
  }
}

/** The file opened to something other than the file that was inspected. */
class EntrypointChanged extends Error {}

/**
 * A filesystem failure carries its system code and becomes a reason. Anything
 * else is a defect or a caller error and keeps propagating.
 * @param {unknown} error
 * @returns {string}
 */
function systemCode(error) {
  const code = /** @type {{ code?: unknown }} */ (error)?.code;
  if (typeof code !== 'string' || code === '' || code.startsWith('ERR_') || code === 'ABORT_ERR') throw error;
  return code;
}

/**
 * An unavailable field gives its reason code and a sentence for it. An
 * unavailable description also says so in the words the user reads, followed
 * by that specific reason, so it is never shown as "No description". The one
 * place a field is built keeps every route to it, entrypoint or folder defect,
 * carrying the same words.
 * @param {'description' | 'name'} key @param {string} reason @param {string} message @returns {ProjectField}
 */
const unavailable = (key, reason, message) => ({ state: 'unavailable', reason,
  message: key === 'description' ? `${DESCRIPTION_UNAVAILABLE}: ${message}` : message });

/** @param {string} reason @param {string} message */
const bothUnavailable = (reason, message) => ({
  description: unavailable('description', reason, message), declaredName: unavailable('name', reason, message),
});

/**
 * An entrypoint that could not be read leaves its row without documents.
 * @param {string} reason @param {string} message
 */
const unreadEntrypoint = (reason, message) => ({ ...bothUnavailable(reason, message), documents: null });

/** @param {string} reason @param {string} message @returns {ProjectFiles} */
const withheldFiles = (reason, message) => ({
  state: 'withheld', count: null, paths: null, notRead: [], reason, message,
});

/** @param {string} file @param {string} reason @param {string} message @returns {ProjectNotRead} */
const skipped = (file, reason, message) => ({ path: file, reason, message });

/**
 * Code-unit order, so rows and files sort the same on every platform and locale.
 * @param {string} a @param {string} b
 */
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The root's identity brackets the read, so a replaced workspace is stale
 * rather than a mixture of two. This is the same judgement the pack read makes.
 * A root that is missing, linked or not a folder has no identity.
 * @param {string} workspace
 * @returns {Promise<string | null>}
 */
async function rootIdentity(workspace) {
  try {
    const stat = await fs.promises.lstat(workspace, { bigint: true });
    return stat.isDirectory() && !stat.isSymbolicLink() ? `${stat.dev}:${stat.ino}` : null;
  } catch (error) {
    systemCode(error);
    return null;
  }
}

/** @param {import('node:fs').Dir} directory */
async function closeDirectory(directory) {
  try { await directory.close(); }
  catch (error) {
    // The iterator already closed a directory it read to its end.
    if (/** @type {{ code?: unknown }} */ (error)?.code !== 'ERR_DIR_CLOSED') throw error;
  }
}

/**
 * A folder opened with `encoding: 'buffer'` yields each entry's name as the
 * bytes on disk; the Node typings still declare a string.
 * @param {import('node:fs').Dirent} dirent
 * @returns {Buffer}
 */
function direntBytes(dirent) {
  return /** @type {Buffer} */ (/** @type {unknown} */ (dirent.name));
}

/**
 * Judge one directory entry of a collection by `lstat`. A link is an artifact
 * root that is listed but never opened; anything of the wrong kind is no
 * artifact of this type.
 * @param {typeof COLLECTIONS[number] & { absolute: string }} collection
 * @param {string} entry
 * @param {string} name
 * @param {AbortSignal} signal
 * @returns {Promise<Candidate | null>}
 */
async function classifyEntry(collection, entry, name, signal) {
  const absolute = path.join(collection.absolute, entry);
  const base = { type: collection.type, name, entry, directory: collection.directory, absolute,
    relative: `${collection.directory}/${entry}` };
  let stat;
  try { stat = await fs.promises.lstat(absolute, { bigint: true }); }
  catch (error) {
    signal.throwIfAborted();
    const code = systemCode(error);
    // A name that is valid UTF-8 is exactly the name on disk, so ENOENT means
    // the entry vanished since it was listed and is no longer an artifact.
    return code === 'ENOENT' ? null : { ...base, kind: 'unreadable', code };
  }
  if (stat.isSymbolicLink()) return { ...base, kind: 'linked' };
  if (collection.type === 'agent' && stat.isFile()) return { ...base, kind: 'file', stat };
  if (collection.type === 'skill' && stat.isDirectory()) return { ...base, kind: 'directory', stat };
  return null;
}

/**
 * Add one collection's local artifacts, streaming its directory and keeping
 * only matches, and detect an artifact over the limit as soon as it exists.
 * A missing collection is a known-empty read.
 *
 * Names arrive as bytes. A local name that is not valid UTF-8 cannot become an
 * artifact's name or key, and the entry is present in the project's own
 * namespace, so the read is unavailable rather than silently one row short.
 * Its kind is not judged: that would need a lookup by a name with no text form.
 * @param {typeof COLLECTIONS[number] & { absolute: string }} collection
 * @param {Candidate[]} found
 * @param {AbortSignal} signal
 */
async function listCollection(collection, found, signal) {
  signal.throwIfAborted();
  /** @type {import('node:fs').Dir} */
  let directory;
  try { directory = await fs.promises.opendir(collection.absolute, { encoding: 'buffer' }); }
  catch (error) {
    signal.throwIfAborted();
    const code = systemCode(error);
    if (code === 'ENOENT') return;
    if (code === 'ENOTDIR' || code === 'ELOOP') {
      throw new ProjectFailure('project_unsafe_path',
        `${collection.directory} is not a folder, so project agents and skills were not read.`);
    }
    throw new ProjectFailure('project_unreadable', `${collection.directory} could not be read (${code}).`);
  }
  try {
    // An empty listing never enters the loop, so cancellation is checked here too.
    signal.throwIfAborted();
    for await (const dirent of directory) {
      signal.throwIfAborted();
      const bytes = direntBytes(dirent);
      // Only the classifier below reads this text, and only for its ASCII
      // namespace prefix and suffix, which a lossy decoding leaves intact. It
      // is never a name, key or path unless the bytes are valid UTF-8.
      const entry = bytes.toString('utf8');
      const isAgent = collection.type === 'agent';
      if (isAgent && !entry.endsWith(AGENT_SUFFIX)) continue;
      // The shared namespace classifier decides what is local; no other tier is inspected.
      if (!isLocalPath(`${collection.directory}/${entry}`)) continue;
      if (!isUtf8(bytes)) {
        throw new ProjectFailure('project_name_not_utf8',
          `A project ${collection.type} in ${collection.directory} has a name that is not valid UTF-8, so none are listed rather than a partial list.`);
      }
      const name = isAgent ? entry.slice(0, -AGENT_SUFFIX.length) : entry;
      const candidate = await classifyEntry(collection, entry, name, signal);
      if (!candidate) continue;
      found.push(candidate);
      if (found.length > LIMITS.artifacts) {
        throw new ProjectFailure('project_limit',
          `More than ${LIMITS.artifacts} project agents and skills are present, so none are listed rather than a partial list.`);
      }
    }
  } catch (error) {
    if (error instanceof ProjectFailure) throw error;
    signal.throwIfAborted();
    throw new ProjectFailure('project_unreadable', `${collection.directory} could not be read (${systemCode(error)}).`);
  } finally {
    await closeDirectory(directory);
  }
}

/**
 * One positioned read of a file's first `limit` bytes. The opened handle must be
 * the very file `lstat` classified: where the platform has `O_NOFOLLOW` a link
 * swapped in after that check is refused at open, and everywhere the identity
 * comparison catches it. `O_NONBLOCK` keeps a special file swapped in from
 * hanging the open.
 * @param {string} absolute
 * @param {import('node:fs').BigIntStats} expected
 * @param {AbortSignal} signal
 * @param {number} [limit]
 * @returns {Promise<{ bytes: Buffer, truncated: boolean, byteLength: number }>}
 */
async function readPrefix(absolute, expected, signal, limit = LIMITS.prefixBytes) {
  signal.throwIfAborted();
  const { O_RDONLY, O_NOFOLLOW = 0, O_NONBLOCK = 0 } = fs.constants;
  const handle = await fs.promises.open(absolute, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  try {
    const stat = await handle.stat({ bigint: true });
    if (!stat.isFile() || stat.dev !== expected.dev || stat.ino !== expected.ino) throw new EntrypointChanged();
    const buffer = Buffer.allocUnsafe(limit);
    let length = 0;
    // Never past the limit, and never past the size this handle reported.
    while (length < limit && BigInt(length) < stat.size) {
      signal.throwIfAborted();
      const { bytesRead } = await handle.read(buffer, length, limit - length, length);
      if (bytesRead === 0) break;
      length += bytesRead;
    }
    return { bytes: buffer.subarray(0, length), truncated: stat.size > BigInt(length), byteLength: Number(stat.size) };
  } finally {
    await handle.close();
  }
}

/**
 * The document one read gives: too large when the file went past the read, else
 * its text after any leading metadata header, and nothing when no text remains.
 * @param {string} label @param {{ bytes: Buffer, truncated: boolean }} read
 * @returns {ProjectDocument[]}
 */
function documentOf(label, { bytes, truncated }) {
  if (truncated) return [{ path: label, tooLarge: true }];
  const text = new TextDecoder().decode(bytes).replace(HEADER_RE, '');
  return text.trim() ? [{ path: label, text }] : [];
}

/**
 * The shared parser's optionless mode ignores every line that is not a
 * top-level scalar, so a value that continues on an indented line must be
 * found here: the next non-blank line after its key decides.
 * @param {string[]} lines @param {number} keyLine @param {number} endLine
 */
function continues(lines, keyLine, endLine) {
  for (let index = keyLine + 1; index < endLine; index += 1) {
    if (lines[index].trim() !== '') return /^[ \t]/.test(lines[index]);
  }
  return false;
}

/**
 * @param {import('../../../skills/dude-engine/lib/feature-identity.mjs').ParsedFrontmatter} parsed
 * @param {'description' | 'name'} key
 * @returns {ProjectField}
 */
function scalarField(parsed, key) {
  const label = key === 'name' ? 'declared name' : 'description';
  const scalar = parsed.scalars.get(key);
  if (!scalar) return unavailable(key, 'missing', `The frontmatter does not declare a ${key}.`);
  if (!scalar.quote && /^[|>]/.test(scalar.value)) {
    return unavailable(key, 'block_scalar', `The ${label} is a block value, which is not read.`);
  }
  if (continues(parsed.lines, scalar.lineIndex, parsed.endIndex)) {
    return unavailable(key, 'multiline', `The ${label} spans several lines, which is not read.`);
  }
  if (!scalar.quote && /^[[{&*!%@`]/.test(scalar.value)) {
    return unavailable(key, 'not_plain_text', `The ${label} is not a plain text value.`);
  }
  if (scalar.value.trim() === '' || (!scalar.quote && /^(?:~|null|Null|NULL)$/.test(scalar.value))) {
    return unavailable(key, 'empty', `The frontmatter ${label} is empty.`);
  }
  return { state: 'read', value: scalar.value };
}

/**
 * Judge only the entrypoint's first bytes. A prefix that stops inside a line
 * keeps that line out of the judgement: it cannot be a delimiter or a value.
 * @param {{ bytes: Buffer, truncated: boolean }} prefix
 * @returns {{ description: ProjectField, declaredName: ProjectField }}
 */
function describeEntrypoint({ bytes, truncated }) {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return bothUnavailable('bom', 'The file starts with a byte order mark, so its frontmatter was not read.');
  }
  let text;
  try {
    // A cut prefix may end inside a character; only a complete bad sequence is an error.
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes, { stream: truncated });
  } catch {
    return bothUnavailable('invalid_utf8', 'The start of the file is not valid UTF-8, so its frontmatter was not read.');
  }
  if (truncated) text = text.slice(0, Math.max(text.lastIndexOf('\n'), text.lastIndexOf('\r')) + 1);
  let parsed;
  try { parsed = parseFrontmatterScalars(text); }
  catch (error) {
    const detail = error instanceof Error ? error.message : '';
    if (/opening delimiter/.test(detail)) return bothUnavailable('frontmatter_missing', 'The file has no frontmatter block at its start.');
    if (/closing delimiter/.test(detail)) {
      return truncated
        ? bothUnavailable('closing_delimiter_late', `The closing frontmatter delimiter is not within the first ${PREFIX_KIB}.`)
        : bothUnavailable('closing_delimiter_missing', 'The frontmatter block is not closed.');
    }
    if (/duplicate frontmatter key/.test(detail)) return bothUnavailable('duplicate_key', 'The frontmatter repeats a key.');
    if (/malformed quoted scalar/.test(detail)) return bothUnavailable('malformed_quote', 'The frontmatter has a malformed quoted value.');
    return bothUnavailable('frontmatter_unreadable', 'The frontmatter could not be read.');
  }
  return { description: scalarField(parsed, 'description'), declaredName: scalarField(parsed, 'name') };
}

/**
 * Judge an entrypoint from its first 8 KiB, and read it whole for its document
 * only when it is at most 64 KiB. An unreadable start or an unclosed header
 * leaves the row without documents.
 * @param {string} absolute @param {import('node:fs').BigIntStats} expected @param {AbortSignal} signal
 * @param {string} label the path its document is listed by
 * @returns {Promise<{ description: ProjectField, declaredName: ProjectField, documents: ProjectDocument[] | null }>}
 */
async function readEntrypoint(absolute, expected, signal, label) {
  const limit = expected.size <= BigInt(LIMITS.documentBytes) ? LIMITS.documentBytes : LIMITS.prefixBytes;
  let read;
  try { read = await readPrefix(absolute, expected, signal, limit); }
  catch (error) {
    signal.throwIfAborted();
    if (error instanceof EntrypointChanged) return unreadEntrypoint('changed_during_read', 'The file changed while it was being read.');
    const code = systemCode(error);
    // A link swapped in after `lstat` fails the no-follow open.
    return code === 'ELOOP' ? unreadEntrypoint('linked', LINKED)
      : unreadEntrypoint('read_failed', `The file could not be read (${code}).`);
  }
  const fields = describeEntrypoint({ bytes: read.bytes.subarray(0, LIMITS.prefixBytes),
    truncated: read.truncated || read.bytes.length > LIMITS.prefixBytes });
  const shown = fields.description.state === 'read' || !NO_DOCUMENTS.includes(fields.description.reason);
  return { ...fields, documents: shown ? documentOf(label, read) : null };
}

/** @param {Candidate} candidate @param {AbortSignal} signal */
async function readSkillEntrypoint(candidate, signal) {
  const absolute = path.join(candidate.absolute, SKILL_ENTRYPOINT);
  let stat;
  try { stat = await fs.promises.lstat(absolute, { bigint: true }); }
  catch (error) {
    signal.throwIfAborted();
    const code = systemCode(error);
    return code === 'ENOENT' ? unreadEntrypoint('entrypoint_missing', `${SKILL_ENTRYPOINT} is missing.`)
      : unreadEntrypoint('read_failed', `${SKILL_ENTRYPOINT} could not be read (${code}).`);
  }
  if (stat.isSymbolicLink()) return unreadEntrypoint('linked', LINKED);
  if (!stat.isFile()) return unreadEntrypoint('entrypoint_not_file', `${SKILL_ENTRYPOINT} is not a regular file.`);
  return readEntrypoint(absolute, stat, signal, SKILL_ENTRYPOINT);
}

/**
 * Add the README at the root of an artifact's folder to its entrypoint's
 * documents when the file list read it as a regular file. Withheld files leave
 * the row's reason instead of documents.
 * @param {ProjectDocument[] | null} documents the entrypoint's
 * @param {ProjectFiles} files
 * @param {string} absolute @param {string} relative the artifact's folder
 * @param {string} label @param {AbortSignal} signal
 * @returns {Promise<ProjectDocument[] | null>}
 */
async function withReadme(documents, files, absolute, relative, label, signal) {
  if (documents === null || files.state === 'withheld') return null;
  if (!files.paths?.includes(`${relative}/${README}`)) return documents;
  const file = path.join(absolute, README);
  try {
    const stat = await fs.promises.lstat(file, { bigint: true });
    if (!stat.isFile()) return documents;
    if (stat.size > BigInt(LIMITS.documentBytes)) return [...documents, { path: label, tooLarge: true }];
    return [...documents, ...documentOf(label, await readPrefix(file, stat, signal, LIMITS.documentBytes))];
  } catch (error) {
    signal.throwIfAborted();
    // A README that changed or became unreadable since it was listed is not listed.
    if (!(error instanceof EntrypointChanged)) systemCode(error);
    return documents;
  }
}

/**
 * Everything the Files list would show, a read file or a path named as not
 * read, counts toward the one file bound, so neither list can outgrow it. A
 * limit throws `FilesWithheld`, which withholds the row's whole list and count.
 * @param {Traversal} state
 */
function enforceFileBound(state) {
  if (state.files.length + state.notRead.length > LIMITS.files) {
    throw new FilesWithheld('file_limit', `More than ${LIMITS.files} files were found, so the file list and count are withheld.`);
  }
}

/** @param {Traversal} state @param {string} relative */
function addFile(state, relative) {
  state.files.push(relative);
  enforceFileBound(state);
}

/** @param {Traversal} state @param {string} relative @param {string} reason @param {string} message */
function addNotRead(state, relative, reason, message) {
  state.notRead.push(skipped(relative, reason, message));
  enforceFileBound(state);
}

/**
 * Walk one artifact folder depth-first by `lstat` alone, never following a
 * link. Entries are handled as they stream in and a subfolder is entered at
 * once, so no folder is held as a list of names: a flood of folders costs time
 * and is bounded by depth alone, while memory holds only the at most 129 paths
 * the file bound allows. The result is sorted afterwards (`listedFiles`), so a
 * complete list is the same on every filesystem. A limit withholds the whole
 * list; which limit is named can follow the order the filesystem lists in.
 *
 * A link, special file or unreadable path is recorded as not read and never
 * visited. A name that is not valid UTF-8 has no honest text, so it withholds
 * the list rather than being dropped or renamed. A name that was listed but is
 * gone when it is judged means the folder changed during the read: it is named
 * as not read, so a list that may have missed a renamed entry is never complete.
 * @param {AbortSignal} signal @param {Traversal} state
 * @param {string} absolute @param {string} relative @param {number} depth
 */
async function walk(signal, state, absolute, relative, depth) {
  signal.throwIfAborted();
  try {
    const directory = await fs.promises.opendir(absolute, { encoding: 'buffer' });
    try {
      signal.throwIfAborted();
      for await (const dirent of directory) {
        signal.throwIfAborted();
        // Any entry of a folder already at the deepest level lies beyond it.
        if (depth + 1 > LIMITS.depth) {
          throw new FilesWithheld('depth_limit', `Folders go deeper than ${LIMITS.depth} levels, so the file list and count are withheld.`);
        }
        const bytes = direntBytes(dirent);
        if (!isUtf8(bytes)) {
          throw new FilesWithheld('name_not_utf8', 'A file or folder name is not valid UTF-8, so the file list and count are withheld.');
        }
        const name = bytes.toString('utf8');
        const childAbsolute = path.join(absolute, name);
        const childRelative = `${relative}/${name}`;
        let stat;
        try { stat = await fs.promises.lstat(childAbsolute); }
        catch (error) {
          signal.throwIfAborted();
          const code = systemCode(error);
          if (code === 'ENOENT') addNotRead(state, childRelative, 'changed_during_read', 'Changed while it was being read.');
          else addNotRead(state, childRelative, 'read_failed', `Could not be read (${code}).`);
          continue;
        }
        if (stat.isSymbolicLink()) addNotRead(state, childRelative, 'linked', LINKED);
        else if (stat.isDirectory()) await walk(signal, state, childAbsolute, childRelative, depth + 1);
        else if (stat.isFile()) addFile(state, childRelative);
        else addNotRead(state, childRelative, 'not_regular', 'Not a regular file; not read.');
      }
    } finally {
      await closeDirectory(directory);
    }
  } catch (error) {
    if (error instanceof FilesWithheld) throw error;
    signal.throwIfAborted();
    // Only this folder's own open, read or close fails here: every other
    // filesystem outcome below it is handled where it happens.
    const message = `The folder could not be read (${systemCode(error)}).`;
    if (depth === 0) throw new FilesWithheld('unreadable', message);
    addNotRead(state, relative, 'read_failed', message);
  }
}

/** @param {Traversal} state @returns {ProjectFiles} */
function listedFiles(state) {
  const paths = [...state.files].sort();
  const missed = [...state.notRead].sort((a, b) => compare(a.path, b.path));
  return missed.length === 0
    ? { state: 'complete', count: paths.length, paths, notRead: [], reason: null, message: null }
    : { state: 'partial', count: paths.length, paths, notRead: missed, reason: 'descendants_not_read',
      message: 'Linked or unreadable paths were not read, so this list is not complete.' };
}

/**
 * @param {AbortSignal} signal @param {Traversal} state
 * @param {string} absolute @param {string} relative
 * @returns {Promise<ProjectFiles>}
 */
async function inventory(signal, state, absolute, relative) {
  try { await walk(signal, state, absolute, relative, 0); }
  catch (error) {
    if (error instanceof FilesWithheld) return withheldFiles(error.reason, error.message);
    throw error;
  }
  return listedFiles(state);
}

/**
 * An agent's files are its entrypoint plus its matching `.support/` folder. A
 * linked or unsafe companion folder is not read and keeps its reason; a plain
 * file of that name is no companion folder.
 * @param {string} workspace @param {Candidate} candidate @param {AbortSignal} signal
 * @returns {Promise<ProjectFiles>}
 */
async function agentFiles(workspace, candidate, signal) {
  /** @type {Traversal} */
  const state = { files: [candidate.relative], notRead: [] };
  const support = `${candidate.name}${SUPPORT_SUFFIX}`;
  const absolute = path.join(path.dirname(candidate.absolute), support);
  const relative = `${candidate.directory}/${support}`;
  let stat;
  try { stat = await fs.promises.lstat(absolute); }
  catch (error) {
    signal.throwIfAborted();
    const code = systemCode(error);
    if (code !== 'ENOENT') state.notRead.push(skipped(relative, 'read_failed', `Could not be read (${code}).`));
    return listedFiles(state);
  }
  if (stat.isSymbolicLink()) {
    state.notRead.push(skipped(relative, 'linked', LINKED));
    return listedFiles(state);
  }
  if (!stat.isDirectory()) return listedFiles(state);
  // The one containment check for this companion folder; its descendants are never resolved.
  try { resolveMutationPath(workspace, relative); }
  catch (error) {
    if (error instanceof TypeError) throw error;
    state.notRead.push(skipped(relative, 'unsafe_path', 'The path is unsafe, so it was not read.'));
    return listedFiles(state);
  }
  return inventory(signal, state, absolute, relative);
}

/**
 * @param {string} workspace @param {Candidate} candidate @param {AbortSignal} signal
 * @returns {Promise<ProjectItem>}
 */
async function readArtifact(workspace, candidate, signal) {
  const base = {
    key: `project:${candidate.type}:${candidate.name}`, type: candidate.type, name: candidate.name,
    location: candidate.relative,
  };
  /** @param {string} reason @param {string} message @returns {ProjectItem} */
  const identityOnly = (reason, message) => ({ ...base, ...unreadEntrypoint(reason, message), files: withheldFiles(reason, message) });
  if (candidate.kind === 'linked') return identityOnly('linked', LINKED);
  if (candidate.kind === 'unreadable') return identityOnly('read_failed', `Could not be read (${candidate.code}).`);
  // The one containment check for this artifact root; descendants are never resolved.
  try { resolveMutationPath(workspace, candidate.relative); }
  catch (error) {
    if (error instanceof TypeError) throw error;
    return identityOnly('unsafe_path', 'The path is unsafe, so it was not read.');
  }
  if (candidate.type === 'agent') {
    const stat = /** @type {import('node:fs').BigIntStats} */ (candidate.stat);
    const { documents, ...fields } = await readEntrypoint(candidate.absolute, stat, signal, candidate.entry);
    const files = await agentFiles(workspace, candidate, signal);
    const support = `${candidate.name}${SUPPORT_SUFFIX}`;
    return { ...base, ...fields, files, documents: await withReadme(documents, files,
      path.join(path.dirname(candidate.absolute), support), `${candidate.directory}/${support}`, `${support}/${README}`, signal) };
  }
  const { documents, ...fields } = await readSkillEntrypoint(candidate, signal);
  const files = await inventory(signal, { files: [], notRead: [] }, candidate.absolute, candidate.relative);
  return { ...base, ...fields, files,
    documents: await withReadme(documents, files, candidate.absolute, candidate.relative, README, signal) };
}

/**
 * @param {string} workspace @param {AbortSignal} signal
 * @returns {Promise<{ coverage: ProjectCoverage, items: ProjectItem[] | null }>}
 */
async function scan(workspace, signal) {
  const before = await rootIdentity(workspace);
  if (before === null) {
    throw new ProjectFailure('project_unsafe_path',
      'The workspace folder is missing, linked or not a folder, so project agents and skills were not read.');
  }
  // The one containment check for each collection; an unsafe one fails the whole read closed.
  const collections = COLLECTIONS.map(({ type, directory }) => {
    try { return { type, directory, absolute: resolveMutationPath(workspace, directory) }; }
    catch (error) {
      if (error instanceof TypeError) throw error;
      throw new ProjectFailure('project_unsafe_path',
        `${directory} is linked, not a folder, or outside the workspace, so project agents and skills were not read.`);
    }
  });
  /** @type {Candidate[]} */
  const candidates = [];
  for (const collection of collections) await listCollection(collection, candidates, signal);
  candidates.sort((a, b) => compare(a.name, b.name) || compare(a.type, b.type));
  /** @type {ProjectItem[]} */
  const items = [];
  for (const candidate of candidates) {
    signal.throwIfAborted();
    items.push(await readArtifact(workspace, candidate, signal));
  }
  signal.throwIfAborted();
  if (await rootIdentity(workspace) !== before) {
    throw new ProjectFailure('workspace_changed',
      'The workspace changed during the read. Reload to read one current snapshot.', 'stale');
  }
  return { coverage: { state: items.length ? 'current' : 'empty', reason: null, message: null }, items };
}

/**
 * Read every present project agent and skill once, uncached. Missing folders
 * and no matching entries are a known-empty read. An unsafe collection path, a
 * collection that cannot be read, more than 256 artifacts, a local entry whose
 * name is not valid UTF-8, or a workspace replaced mid-read is unavailable or
 * stale coverage with no `items`, never a partial list. Rows are ordered by
 * path-identity name, then type (agent before skill), and are plain text only.
 * Cancellation rejects with the signal's reason; every other filesystem outcome
 * is a reason in the result.
 * @param {string} root the workspace root
 * @param {AbortSignal} signal
 * @returns {Promise<{ coverage: ProjectCoverage, items: ProjectItem[] | null }>}
 */
export async function readProjectArtifacts(root, signal) {
  if (typeof root !== 'string' || root === '') throw new TypeError('A project root path is required.');
  if (!(signal instanceof AbortSignal)) throw new TypeError('An AbortSignal is required.');
  signal.throwIfAborted();
  try {
    return await scan(path.resolve(root), signal);
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof ProjectFailure) {
      return { coverage: { state: error.state, reason: error.reason, message: error.message }, items: null };
    }
    throw error;
  }
}

/* ----------------------------------------------------------------------------
 * 089 Read-only Team & Memory Catalogs (Specialists, Skills, Memory)
 *
 * Reuse the exact containment (`resolveMutationPath`), `lstat` no-symlink,
 * single `readPrefix` open, raw-byte UTF-8, and size/count/depth bounds above.
 * Never mutate disk, spawn processes, access the network, or cache state.
 * ------------------------------------------------------------------------- */

const MEMORY_SUFFIX = '.md';
const SUMMARY_LIMIT = 600;
const FALLBACK_SUMMARY_LIMIT = 400;

/** @typedef {{ path: string, text: string } | { path: string, tooLarge: true, byteLength: number }} CatalogDocument */
/**
 * @typedef {{
 *   key: string, path: string, name: string, declaredName: ProjectField,
 *   description: ProjectField, tier: string, namespace: string,
 *   scopeSummary: string | null, coordinationBoundaries: string | null,
 *   contentIdentity: string | null, files: ProjectFiles, notRead: ProjectNotRead[],
 * }} SpecialistCatalogItem
 * @typedef {{
 *   key: string, path: string, name: string, declaredName: ProjectField,
 *   description: ProjectField, tier: string, namespace: string,
 *   contentIdentity: string | null, files: ProjectFiles,
 *   documents: CatalogDocument[] | null, notRead: ProjectNotRead[],
 * }} SkillCatalogItem
 * @typedef {{ state: 'read', text: string }
 *   | { state: 'too_large', byteLength: number }
 *   | { state: 'unavailable', reason: string, message: string }} MemoryBody
 * @typedef {{
 *   key: string, fileName: string, path: string, contentIdentity: string | null,
 *   entryCount: number | null, body: MemoryBody, notRead: ProjectNotRead[],
 * }} MemoryCatalogItem
 */

/** @param {string | Buffer} bytes */
function digestSha256(bytes) {
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
}

/**
 * SHA-256 workspace root identity for catalog responses (never exposes raw path).
 * @param {string} workspace
 * @returns {Promise<string | null>}
 */
async function catalogRootIdentity(workspace) {
  try {
    const stat = await fs.promises.lstat(workspace, { bigint: true });
    if (!stat.isDirectory() || stat.isSymbolicLink()) return null;
    const real = await fs.promises.realpath(workspace);
    return digestSha256(JSON.stringify([real, String(stat.dev), String(stat.ino)]));
  } catch (error) {
    systemCode(error);
    return null;
  }
}

/** @param {string} tier */
function catalogNamespace(tier) {
  if (tier === 'local') return 'dude-local';
  if (tier === 'pack') return 'dude-pack';
  if (tier === 'core') return 'dude';
  return 'project';
}

/**
 * @param {string} label
 * @param {{ bytes: Buffer, truncated: boolean, byteLength: number }} read
 * @returns {CatalogDocument[]}
 */
function catalogDocumentOf(label, { bytes, truncated, byteLength }) {
  if (truncated) return [{ path: label, tooLarge: true, byteLength }];
  if (!isUtf8(bytes)) return [];
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(HEADER_RE, '');
  return text.trim() ? [{ path: label, text }] : [];
}

/**
 * @param {string} absolute
 * @param {import('node:fs').BigIntStats} expected
 * @param {AbortSignal} signal
 * @param {string} label
 * @returns {Promise<{
 *   description: ProjectField, declaredName: ProjectField,
 *   documents: CatalogDocument[] | null, contentIdentity: string | null, bodyText: string | null,
 * }>}
 */
async function readCatalogEntrypoint(absolute, expected, signal, label) {
  const limit = expected.size <= BigInt(LIMITS.documentBytes) ? LIMITS.documentBytes : LIMITS.prefixBytes;
  let read;
  try { read = await readPrefix(absolute, expected, signal, limit); }
  catch (error) {
    signal.throwIfAborted();
    if (error instanceof EntrypointChanged) {
      return { ...unreadEntrypoint('changed_during_read', 'The file changed while it was being read.'), contentIdentity: null, bodyText: null };
    }
    const code = systemCode(error);
    const failed = code === 'ELOOP' ? unreadEntrypoint('linked', LINKED)
      : unreadEntrypoint('read_failed', `The file could not be read (${code}).`);
    return { ...failed, contentIdentity: null, bodyText: null };
  }
  const fields = describeEntrypoint({
    bytes: read.bytes.subarray(0, LIMITS.prefixBytes),
    truncated: read.truncated || read.bytes.length > LIMITS.prefixBytes,
  });
  const shown = fields.description.state === 'read' || !NO_DOCUMENTS.includes(fields.description.reason);
  const contentId = !read.truncated ? digestSha256(read.bytes) : null;
  let bodyText = null;
  if (!read.truncated && shown && isUtf8(read.bytes)) {
    bodyText = new TextDecoder('utf-8', { fatal: true }).decode(read.bytes).replace(HEADER_RE, '');
  }
  return {
    ...fields,
    documents: shown ? catalogDocumentOf(label, read) : null,
    contentIdentity: contentId,
    bodyText,
  };
}

/**
 * @param {CatalogDocument[] | null} documents
 * @param {ProjectFiles} files
 * @param {string} absolute
 * @param {string} relative
 * @param {string} label
 * @param {AbortSignal} signal
 * @returns {Promise<CatalogDocument[] | null>}
 */
async function catalogWithReadme(documents, files, absolute, relative, label, signal) {
  if (documents === null || files.state === 'withheld') return null;
  if (!files.paths?.includes(`${relative}/${README}`)) return documents;
  const file = path.join(absolute, README);
  try {
    const stat = await fs.promises.lstat(file, { bigint: true });
    if (!stat.isFile()) return documents;
    if (stat.size > BigInt(LIMITS.documentBytes)) {
      return [...documents, { path: label, tooLarge: true, byteLength: Number(stat.size) }];
    }
    return [...documents, ...catalogDocumentOf(label, await readPrefix(file, stat, signal, LIMITS.documentBytes))];
  } catch (error) {
    signal.throwIfAborted();
    if (!(error instanceof EntrypointChanged)) systemCode(error);
    return documents;
  }
}

/**
 * Extract a bounded plain-text summary of the first matching level-2 heading.
 * Ignores headings inside fenced code blocks.
 * @param {string | null} body
 * @param {readonly string[]} headings
 * @param {number} maxChars
 * @param {boolean} [fallbackLead]
 * @returns {string | null}
 */
function extractMarkdownSummary(body, headings, maxChars, fallbackLead = false) {
  if (!body || !body.trim()) return null;
  const lines = body.split(/\r\n|\n|\r/);
  let fence = null;
  let start = -1;
  let end = lines.length;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1] ?? null;
    if (marker) {
      if (!fence) fence = marker;
      else if (marker[0] === fence[0] && marker.length >= fence.length) fence = null;
      continue;
    }
    if (fence) continue;
    const match = /^##[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/.exec(line);
    if (!match) continue;
    const heading = match[1].trim().toLowerCase();
    if (start >= 0) {
      end = index;
      break;
    }
    if (headings.includes(heading)) start = index + 1;
  }
  if (start >= 0) {
    const text = lines.slice(start, end).join('\n').trim();
    return text ? text.slice(0, maxChars).trim() : null;
  }
  if (!fallbackLead) return null;
  const lead = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (lead.length > 0) break;
      continue;
    }
    if (/^#/.test(trimmed)) {
      if (lead.length > 0) break;
      continue;
    }
    lead.push(trimmed);
  }
  const text = lead.join(' ').trim();
  return text ? text.slice(0, FALLBACK_SUMMARY_LIMIT).trim() : null;
}

/**
 * Count top-level Markdown bullet entries inside `.dude/memory/*.md`.
 * Uses the `## Entries` section when present; skips fenced code blocks.
 * @param {string} text
 * @returns {number}
 */
function countMemoryEntries(text) {
  const lines = text.split(/\r\n|\n|\r/);
  let fence = null;
  let entriesStart = -1;
  let entriesEnd = lines.length;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1] ?? null;
    if (marker) {
      if (!fence) fence = marker;
      else if (marker[0] === fence[0] && marker.length >= fence.length) fence = null;
      continue;
    }
    if (fence) continue;
    const heading = /^##[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/.exec(line);
    if (!heading) continue;
    if (entriesStart >= 0) {
      entriesEnd = index;
      break;
    }
    if (heading[1].trim().toLowerCase() === 'entries') entriesStart = index + 1;
  }
  const slice = entriesStart >= 0 ? lines.slice(entriesStart, entriesEnd) : lines;
  let count = 0;
  fence = null;
  for (const line of slice) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1] ?? null;
    if (marker) {
      if (!fence) fence = marker;
      else if (marker[0] === fence[0] && marker.length >= fence.length) fence = null;
      continue;
    }
    if (fence) continue;
    if (/^[-*][ \t]+\S/.test(line)) count += 1;
  }
  return count;
}

/**
 * Validate arguments and bracket any catalog scan with workspace root identity.
 * @template T
 * @param {string} root
 * @param {AbortSignal} signal
 * @param {string} directory
 * @param {string} label
 * @param {(workspace: string, absoluteDir: string, signal: AbortSignal) => Promise<T[]>} reader
 * @returns {Promise<{ rootIdentity: string | null, coverage: ProjectCoverage, items: T[] | null }>}
 */
async function runCatalogScan(root, signal, directory, label, reader) {
  if (typeof root !== 'string' || root === '') throw new TypeError('A project root path is required.');
  if (!(signal instanceof AbortSignal)) throw new TypeError('An AbortSignal is required.');
  signal.throwIfAborted();
  const workspace = path.resolve(root);
  const before = await catalogRootIdentity(workspace);
  if (before === null) {
    return {
      rootIdentity: null,
      coverage: {
        state: 'unavailable',
        reason: 'catalog_unsafe_path',
        message: `The workspace folder is missing, linked or not a folder, so ${label} were not read.`,
      },
      items: null,
    };
  }
  let absoluteDir;
  try {
    absoluteDir = resolveMutationPath(workspace, directory);
  } catch (error) {
    if (error instanceof TypeError) throw error;
    return {
      rootIdentity: before,
      coverage: {
        state: 'unavailable',
        reason: 'catalog_unsafe_path',
        message: `${directory} is linked, not a folder, or outside the workspace, so ${label} were not read.`,
      },
      items: null,
    };
  }
  try {
    const items = await reader(workspace, absoluteDir, signal);
    signal.throwIfAborted();
    const after = await catalogRootIdentity(workspace);
    if (after !== before) {
      return {
        rootIdentity: after,
        coverage: {
          state: 'stale',
          reason: 'workspace_changed',
          message: 'The workspace changed during the read. Reload to read one current snapshot.',
        },
        items: null,
      };
    }
    return {
      rootIdentity: before,
      coverage: { state: items.length ? 'current' : 'empty', reason: null, message: null },
      items,
    };
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof ProjectFailure) {
      return {
        rootIdentity: before,
        coverage: { state: error.state, reason: error.reason, message: error.message },
        items: null,
      };
    }
    throw error;
  }
}

/**
 * List all entries in one catalog collection across all ownership tiers.
 * @param {'agent' | 'skill'} type
 * @param {string} directory
 * @param {string} absolute
 * @param {AbortSignal} signal
 * @returns {Promise<Candidate[]>}
 */
async function listAllCatalogEntries(type, directory, absolute, signal) {
  signal.throwIfAborted();
  /** @type {import('node:fs').Dir} */
  let dir;
  try { dir = await fs.promises.opendir(absolute, { encoding: 'buffer' }); }
  catch (error) {
    signal.throwIfAborted();
    const code = systemCode(error);
    if (code === 'ENOENT') return [];
    if (code === 'ENOTDIR' || code === 'ELOOP') {
      throw new ProjectFailure('catalog_unsafe_path', `${directory} is not a folder, so the catalog was not read.`);
    }
    throw new ProjectFailure('catalog_unreadable', `${directory} could not be read (${code}).`);
  }
  /** @type {Candidate[]} */
  const found = [];
  const collection = { type, directory, absolute };
  try {
    signal.throwIfAborted();
    for await (const dirent of dir) {
      signal.throwIfAborted();
      const bytes = direntBytes(dirent);
      const decoded = bytes.toString('utf8');
      const isAgent = type === 'agent';
      if (isAgent && !decoded.endsWith(AGENT_SUFFIX)) continue;
      if (!isUtf8(bytes)) {
        throw new ProjectFailure(
          'catalog_name_not_utf8',
          `An entry in ${directory} has a name that is not valid UTF-8, so none are listed rather than a partial list.`,
        );
      }
      const name = isAgent ? decoded.slice(0, -AGENT_SUFFIX.length) : decoded;
      const candidate = await classifyEntry(collection, decoded, name, signal);
      if (!candidate) continue;
      found.push(candidate);
      if (found.length > LIMITS.artifacts) {
        throw new ProjectFailure(
          'catalog_limit',
          `More than ${LIMITS.artifacts} entries are present in ${directory}, so none are listed rather than a partial list.`,
        );
      }
    }
  } catch (error) {
    if (error instanceof ProjectFailure) throw error;
    signal.throwIfAborted();
    throw new ProjectFailure('catalog_unreadable', `${directory} could not be read (${systemCode(error)}).`);
  } finally {
    await closeDirectory(dir);
  }
  found.sort((a, b) => compare(a.name, b.name));
  return found;
}

/**
 * Read installed specialist definitions from `.github/agents/*.agent.md`
 * (installed role metadata only; never exposes live task assignment).
 * @param {string} root
 * @param {AbortSignal} signal
 * @returns {Promise<{ rootIdentity: string | null, coverage: ProjectCoverage, items: SpecialistCatalogItem[] | null }>}
 */
export function readSpecialistsCatalog(root, signal) {
  return runCatalogScan(root, signal, ENGINE_PATHS.AGENTS_DIR, 'specialists', async (workspace, absoluteDir, activeSignal) => {
    const candidates = await listAllCatalogEntries('agent', ENGINE_PATHS.AGENTS_DIR, absoluteDir, activeSignal);
    /** @type {SpecialistCatalogItem[]} */
    const items = [];
    for (const candidate of candidates) {
      activeSignal.throwIfAborted();
      const tier = classifyPath(candidate.relative);
      const base = {
        key: `specialist:${candidate.name}`,
        path: candidate.relative,
        name: candidate.name,
        tier,
        namespace: catalogNamespace(tier),
      };
      /** @param {string} reason @param {string} message @returns {SpecialistCatalogItem} */
      const identityOnly = (reason, message) => ({
        ...base,
        ...bothUnavailable(reason, message),
        scopeSummary: null,
        coordinationBoundaries: null,
        contentIdentity: null,
        files: withheldFiles(reason, message),
        notRead: [skipped(candidate.relative, reason, message)],
      });
      if (candidate.kind === 'linked') {
        items.push(identityOnly('linked', LINKED));
        continue;
      }
      if (candidate.kind === 'unreadable') {
        items.push(identityOnly('read_failed', `Could not be read (${candidate.code}).`));
        continue;
      }
      try { resolveMutationPath(workspace, candidate.relative); }
      catch (error) {
        if (error instanceof TypeError) throw error;
        items.push(identityOnly('unsafe_path', 'The path is unsafe, so it was not read.'));
        continue;
      }
      const stat = /** @type {import('node:fs').BigIntStats} */ (candidate.stat);
      const entry = await readCatalogEntrypoint(candidate.absolute, stat, activeSignal, candidate.entry);
      const files = await agentFiles(workspace, candidate, activeSignal);
      items.push({
        ...base,
        declaredName: entry.declaredName,
        description: entry.description,
        scopeSummary: extractMarkdownSummary(entry.bodyText, ['scope', 'core duties'], SUMMARY_LIMIT, true),
        coordinationBoundaries: extractMarkdownSummary(
          entry.bodyText,
          ['boundaries', 'coordination boundaries', 'coordination', 'routing'],
          SUMMARY_LIMIT,
        ),
        contentIdentity: entry.contentIdentity,
        files,
        notRead: files.notRead,
      });
    }
    return items;
  });
}

/**
 * Read installed skills from `.github/skills/<skill>/SKILL.md` across all tiers.
 * @param {string} root
 * @param {AbortSignal} signal
 * @returns {Promise<{ rootIdentity: string | null, coverage: ProjectCoverage, items: SkillCatalogItem[] | null }>}
 */
export function readSkillsCatalog(root, signal) {
  return runCatalogScan(root, signal, ENGINE_PATHS.SKILLS_DIR, 'skills', async (workspace, absoluteDir, activeSignal) => {
    const candidates = await listAllCatalogEntries('skill', ENGINE_PATHS.SKILLS_DIR, absoluteDir, activeSignal);
    /** @type {SkillCatalogItem[]} */
    const items = [];
    for (const candidate of candidates) {
      activeSignal.throwIfAborted();
      const entrypointRelative = `${candidate.relative}/${SKILL_ENTRYPOINT}`;
      const tier = classifyPath(entrypointRelative);
      const base = {
        key: `skill:${candidate.name}`,
        path: entrypointRelative,
        name: candidate.name,
        tier,
        namespace: catalogNamespace(tier),
      };
      /** @param {string} reason @param {string} message @returns {SkillCatalogItem} */
      const identityOnly = (reason, message) => ({
        ...base,
        ...unreadEntrypoint(reason, message),
        contentIdentity: null,
        files: withheldFiles(reason, message),
        notRead: [skipped(candidate.relative, reason, message)],
      });
      if (candidate.kind === 'linked') {
        items.push(identityOnly('linked', LINKED));
        continue;
      }
      if (candidate.kind === 'unreadable') {
        items.push(identityOnly('read_failed', `Could not be read (${candidate.code}).`));
        continue;
      }
      try { resolveMutationPath(workspace, candidate.relative); }
      catch (error) {
        if (error instanceof TypeError) throw error;
        items.push(identityOnly('unsafe_path', 'The path is unsafe, so it was not read.'));
        continue;
      }
      const entryAbsolute = path.join(candidate.absolute, SKILL_ENTRYPOINT);
      let entryResult;
      let entryStat = null;
      try { entryStat = await fs.promises.lstat(entryAbsolute, { bigint: true }); }
      catch (error) {
        activeSignal.throwIfAborted();
        const code = systemCode(error);
        const failed = code === 'ENOENT'
          ? unreadEntrypoint('entrypoint_missing', `${SKILL_ENTRYPOINT} is missing.`)
          : unreadEntrypoint('read_failed', `${SKILL_ENTRYPOINT} could not be read (${code}).`);
        entryResult = { ...failed, contentIdentity: null, bodyText: null };
      }
      if (!entryResult && entryStat) {
        if (entryStat.isSymbolicLink()) {
          entryResult = { ...unreadEntrypoint('linked', LINKED), contentIdentity: null, bodyText: null };
        } else if (!entryStat.isFile()) {
          entryResult = {
            ...unreadEntrypoint('entrypoint_not_file', `${SKILL_ENTRYPOINT} is not a regular file.`),
            contentIdentity: null,
            bodyText: null,
          };
        } else {
          entryResult = await readCatalogEntrypoint(entryAbsolute, entryStat, activeSignal, SKILL_ENTRYPOINT);
        }
      }
      const files = await inventory(activeSignal, { files: [], notRead: [] }, candidate.absolute, candidate.relative);
      const documents = await catalogWithReadme(
        entryResult.documents,
        files,
        candidate.absolute,
        candidate.relative,
        README,
        activeSignal,
      );
      items.push({
        ...base,
        declaredName: entryResult.declaredName,
        description: entryResult.description,
        contentIdentity: entryResult.contentIdentity,
        files,
        documents,
        notRead: files.notRead,
      });
    }
    return items;
  });
}

/**
 * Read direct regular `.md` files in `.dude/memory/` with bounded byte reads,
 * strict UTF-8 validation, no-symlink enforcement, SHA-256 identity, and entry count.
 * @param {string} root
 * @param {AbortSignal} signal
 * @returns {Promise<{ rootIdentity: string | null, coverage: ProjectCoverage, items: MemoryCatalogItem[] | null }>}
 */
export function readMemoryCatalog(root, signal) {
  return runCatalogScan(root, signal, WORKSPACE_PATHS.MEMORY_DIR, 'memory files', async (workspace, absoluteDir, activeSignal) => {
    activeSignal.throwIfAborted();
    /** @type {import('node:fs').Dir} */
    let dir;
    try { dir = await fs.promises.opendir(absoluteDir, { encoding: 'buffer' }); }
    catch (error) {
      activeSignal.throwIfAborted();
      const code = systemCode(error);
      if (code === 'ENOENT') return [];
      if (code === 'ENOTDIR' || code === 'ELOOP') {
        throw new ProjectFailure('catalog_unsafe_path', `${WORKSPACE_PATHS.MEMORY_DIR} is not a folder, so memory files were not read.`);
      }
      throw new ProjectFailure('catalog_unreadable', `${WORKSPACE_PATHS.MEMORY_DIR} could not be read (${code}).`);
    }
    /** @type {Array<{ fileName: string, relative: string, absolute: string, kind: 'file' | 'linked' | 'unreadable', stat?: import('node:fs').BigIntStats, code?: string }>} */
    const entries = [];
    try {
      activeSignal.throwIfAborted();
      for await (const dirent of dir) {
        activeSignal.throwIfAborted();
        const bytes = direntBytes(dirent);
        const decoded = bytes.toString('utf8');
        if (!decoded.endsWith(MEMORY_SUFFIX)) continue;
        if (!isUtf8(bytes)) {
          throw new ProjectFailure(
            'catalog_name_not_utf8',
            `A file in ${WORKSPACE_PATHS.MEMORY_DIR} has a name that is not valid UTF-8, so none are listed rather than a partial list.`,
          );
        }
        const absolute = path.join(absoluteDir, decoded);
        const relative = `${WORKSPACE_PATHS.MEMORY_DIR}/${decoded}`;
        let stat;
        try { stat = await fs.promises.lstat(absolute, { bigint: true }); }
        catch (error) {
          activeSignal.throwIfAborted();
          const code = systemCode(error);
          if (code === 'ENOENT') continue;
          entries.push({ fileName: decoded, relative, absolute, kind: 'unreadable', code });
          continue;
        }
        if (stat.isSymbolicLink()) entries.push({ fileName: decoded, relative, absolute, kind: 'linked' });
        else if (stat.isFile()) entries.push({ fileName: decoded, relative, absolute, kind: 'file', stat });
        if (entries.length > LIMITS.artifacts) {
          throw new ProjectFailure(
            'catalog_limit',
            `More than ${LIMITS.artifacts} files are present in ${WORKSPACE_PATHS.MEMORY_DIR}, so none are listed rather than a partial list.`,
          );
        }
      }
    } catch (error) {
      if (error instanceof ProjectFailure) throw error;
      activeSignal.throwIfAborted();
      throw new ProjectFailure('catalog_unreadable', `${WORKSPACE_PATHS.MEMORY_DIR} could not be read (${systemCode(error)}).`);
    } finally {
      await closeDirectory(dir);
    }
    entries.sort((a, b) => compare(a.fileName, b.fileName));
    /** @type {MemoryCatalogItem[]} */
    const items = [];
    for (const entry of entries) {
      activeSignal.throwIfAborted();
      const base = {
        key: `memory:${entry.fileName.slice(0, -MEMORY_SUFFIX.length)}`,
        fileName: entry.fileName,
        path: entry.relative,
      };
      if (entry.kind === 'linked') {
        items.push({
          ...base,
          contentIdentity: null,
          entryCount: null,
          body: { state: 'unavailable', reason: 'linked', message: LINKED },
          notRead: [skipped(entry.relative, 'linked', LINKED)],
        });
        continue;
      }
      if (entry.kind === 'unreadable') {
        const message = `Could not be read (${entry.code}).`;
        items.push({
          ...base,
          contentIdentity: null,
          entryCount: null,
          body: { state: 'unavailable', reason: 'read_failed', message },
          notRead: [skipped(entry.relative, 'read_failed', message)],
        });
        continue;
      }
      try { resolveMutationPath(workspace, entry.relative); }
      catch (error) {
        if (error instanceof TypeError) throw error;
        const message = 'The path is unsafe, so it was not read.';
        items.push({
          ...base,
          contentIdentity: null,
          entryCount: null,
          body: { state: 'unavailable', reason: 'unsafe_path', message },
          notRead: [skipped(entry.relative, 'unsafe_path', message)],
        });
        continue;
      }
      const stat = /** @type {import('node:fs').BigIntStats} */ (entry.stat);
      if (stat.size > BigInt(LIMITS.documentBytes)) {
        items.push({
          ...base,
          contentIdentity: null,
          entryCount: null,
          body: { state: 'too_large', byteLength: Number(stat.size) },
          notRead: [],
        });
        continue;
      }
      let read;
      try { read = await readPrefix(entry.absolute, stat, activeSignal, LIMITS.documentBytes); }
      catch (error) {
        activeSignal.throwIfAborted();
        if (error instanceof EntrypointChanged) {
          items.push({
            ...base,
            contentIdentity: null,
            entryCount: null,
            body: { state: 'unavailable', reason: 'changed_during_read', message: 'The file changed while it was being read.' },
            notRead: [],
          });
          continue;
        }
        const code = systemCode(error);
        const reason = code === 'ELOOP' ? 'linked' : 'read_failed';
        const message = code === 'ELOOP' ? LINKED : `The file could not be read (${code}).`;
        items.push({
          ...base,
          contentIdentity: null,
          entryCount: null,
          body: { state: 'unavailable', reason, message },
          notRead: code === 'ELOOP' ? [skipped(entry.relative, 'linked', LINKED)] : [],
        });
        continue;
      }
      if (read.truncated) {
        items.push({
          ...base,
          contentIdentity: null,
          entryCount: null,
          body: { state: 'too_large', byteLength: read.byteLength },
          notRead: [],
        });
        continue;
      }
      if (!isUtf8(read.bytes)) {
        items.push({
          ...base,
          contentIdentity: null,
          entryCount: null,
          body: { state: 'unavailable', reason: 'invalid_utf8', message: 'The file is not valid UTF-8, so it was not read.' },
          notRead: [],
        });
        continue;
      }
      const text = new TextDecoder('utf-8', { fatal: true }).decode(read.bytes);
      items.push({
        ...base,
        contentIdentity: digestSha256(read.bytes),
        entryCount: countMemoryEntries(text),
        body: { state: 'read', text },
        notRead: [],
      });
    }
    return items;
  });
}
