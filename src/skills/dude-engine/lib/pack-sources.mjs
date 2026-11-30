// @ts-check
/**
 * The project's added pack sources: the one closed `.dude/metadata/pack-sources.md`
 * document, source identity and opaque keys, the checks that run before a source
 * is added, and the one-file writer. Dude Canvas and dude-lint share it, so both
 * judge the same document the same way.
 *
 * An added source is a custom location, read as given: a public GitHub
 * repository at a ref, optionally with the folder in it that a GitHub folder URL,
 * `https://github.com/<owner>/<repo>/tree/<ref>/<folder>`, names, or a local
 * folder. Each holds one pack, its own `pack.md`, or direct pack folders; the
 * project's catalog folder is never appended to it. The two built-in sources (the
 * workspace library and the bundle upstream) follow the bundle manifest's
 * `packs_path`, are derived on every read and are never saved. The document holds
 * nothing else: no keys, counts, aliases, timestamps, versions or priorities.
 *
 * The same GitHub location parser reads a folder URL for Compose's custom sources
 * too (`readGitHubFolderUrl`).
 *
 * Nothing here runs Git or contacts a remote repository. Parsing, writing and
 * lint's check never resolve a source folder, but describing or validating a local
 * source resolves its real path synchronously, so a UNC path (`\\host\share`) can
 * block on an unreachable share. A caller that has a time bound must account for it.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PACKS_PATH_FIELD, normalizePacksPath, readProjectPacksPath, resolvePackCatalog } from './pack-catalog.mjs';
import { WORKSPACE_PATHS, resolveMutationPath } from './workspace-paths.mjs';

export const PACK_SOURCES_PATH = `${WORKSPACE_PATHS.METADATA_DIR}/pack-sources.md`;
/** The most sources a project can add. The built-in sources do not count. */
export const MAX_ADDED_SOURCES = 8;

const ABSENT = 'absent';
const DEFAULT_REF = 'main';
const MAX_DOCUMENT_BYTES = 65_536;
const MAX_LOCATION_BYTES = 2_048;
const REF_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/;
const OWNER_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const REPO_RE = /^[A-Za-z0-9._-]{1,100}$/;
// A lone letter before the colon is a Windows drive, so only longer schemes are URLs.
const URL_SCHEME_RE = /^[A-Za-z][A-Za-z0-9+.-]+:/;
const SCP_ADDRESS_RE = /^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+:/;
// Exactly the documented folder URL spelling, whose parts are then validated.
const FOLDER_URL_RE = /^https:\/\/github\.com\/[^/]+\/[^/]+\/tree(?:\/|$)/;
const FOLDER_URL_FORM = 'A GitHub folder URL has the form https://github.com/<owner>/<repo>/tree/<ref>/<folder>.';
// The two GitHub forms an added source can take, named together when a location is neither.
const SOURCE_URL_FORMS = 'Use a repository URL, https://github.com/<owner>/<repo>, or a folder URL, https://github.com/<owner>/<repo>/tree/<ref>/<folder>.';
const NOT_PACKS = 'The location is not one pack or a folder of packs.';
const JSON_BLOCK_RE = /```json\s*\r?\n([\s\S]*?)\r?\n```/g;
const MANIFEST_JSON_RE = /```json\s*\r?\n([\s\S]*?)\r?\n```/;
const DOCUMENT_HEAD = `# Pack Sources

This file lists the extra pack sources saved with this project, so a team can
share them. Dude Canvas regenerates the whole file when you add or remove a
source, so text outside the JSON block is not kept. The bundle's built-in
sources are never saved here. Keep exactly one JSON block that holds only the
\`sources\` list.

`;

/**
 * A saved repository, at the ref it tracks. `folder` is the folder below the
 * repository root that a GitHub folder URL named; without one the root itself is
 * read.
 * @typedef {{ type: 'remote', repository: string, ref: string, folder?: string }} RemoteSource
 */
/** @typedef {{ type: 'local', location: string }} LocalSource */
/** @typedef {RemoteSource | LocalSource} PackSource The only two shapes a saved entry can take. */
/**
 * A source with its derived identity. `root` is the real folder of a local source,
 * or null while it cannot be resolved. `builtin` is set only on the two derived
 * sources, which are never saved; the bundle upstream's `folder` is the project's
 * catalog folder, while that setting can be used.
 * @typedef {PackSource & { identity: string, key: string, root?: string | null, builtin?: 'local-library' | 'bundle-upstream' }} DescribedSource
 */
/**
 * The project's catalog setting, as the built-in sources use it (see
 * `readBuiltinCatalog`): the selected folder, or null when the setting cannot be
 * used, and how a display names it.
 * @typedef {{ packsPath: string | null, written: string | null }} BuiltinCatalog
 */
/**
 * @typedef {'invalid_location' | 'credentials' | 'invalid_ref' | 'ref_not_applicable' | 'local_missing'
 *   | 'local_layout' | 'own_library' | 'duplicate' | 'limit' | 'stale' | 'unavailable'} PackSourceErrorCode
 */
/** A location the parser refuses, and why. @typedef {{ code: PackSourceErrorCode, message: string }} LocationRefusal */

/**
 * Every refusal this module makes. Messages never repeat rejected input, so a
 * credential typed into a URL cannot reach a log or the UI. The one value a
 * message may name is a repository rebuilt from validated parts.
 */
export class PackSourceError extends Error {
  /** @param {PackSourceErrorCode} code @param {string} message @param {string | null} [key] the configured source a duplicate repeats */
  constructor(code, message, key = null) {
    super(message);
    this.name = 'PackSourceError';
    this.code = code;
    this.key = key;
  }
}

/** @param {string} detail */
function unavailable(detail) {
  return new PackSourceError('unavailable', `${path.posix.basename(PACK_SOURCES_PATH)} ${detail}`);
}

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** @param {Record<string, unknown>} value @param {string[]} keys */
function hasExactKeys(value, keys) {
  const actual = Object.keys(value).sort();
  return actual.length === keys.length && [...keys].sort().every((key, index) => key === actual[index]);
}

/** @param {string | Buffer} bytes */
function revisionOf(bytes) {
  return `sha256:${crypto.createHash('sha256').update(bytes).digest('hex')}`;
}

/* ---------------------------------------------------------------- locations */

/**
 * One trimmed line of text that fits the bound. Returns the problem, or null.
 * @param {unknown} value
 * @returns {string | null}
 */
function locationProblem(value) {
  if (typeof value !== 'string' || value.trim() === '') return 'Enter a GitHub repository URL or a local folder.';
  if (value !== value.trim() || /[\p{Cc}\u2028\u2029]/u.test(value) || Buffer.from(value, 'utf8').toString('utf8') !== value) {
    return 'The location must be one line, without surrounding spaces or control characters.';
  }
  return Buffer.byteLength(value, 'utf8') > MAX_LOCATION_BYTES
    ? `The location is longer than ${MAX_LOCATION_BYTES} UTF-8 bytes.`
    : null;
}

/**
 * @param {PackSourceErrorCode} code
 * @param {string} message
 * @returns {LocationRefusal}
 */
function refused(code, message) {
  return { code, message };
}

/**
 * The checks every GitHub location shares, made on the raw text before anything
 * is parsed, because URL parsers forgive what Git or a person would read
 * differently: `user@` is credentials, and a default `:443` is dropped. Only
 * `https://github.com` passes; its path is returned as segments, with one
 * trailing `/` removed.
 * @param {string} location
 * @returns {{ parts: string[] } | LocationRefusal}
 */
function githubPath(location) {
  if (SCP_ADDRESS_RE.test(location)) {
    return refused('invalid_location', 'SSH addresses are not supported. Use an https://github.com/<owner>/<repo> URL.');
  }
  if (!/^https:/i.test(location)) {
    return refused('invalid_location', 'Use an https://github.com/<owner>/<repo> URL. Other transports are not supported.');
  }
  const match = /^https:\/\/([^/?#\\]*)(.*)$/i.exec(location);
  if (!match) return refused('invalid_location', 'Enter the complete https:// URL.');
  const [, authority, rest] = match;
  if (authority.includes('@')) {
    return refused('credentials', 'Remove the user name or password from the URL. Dude never sends a user name or password taken from a source address.');
  }
  if (authority.includes(':')) return refused('invalid_location', 'Remove the port number from the URL.');
  if (authority !== 'github.com') {
    return refused('invalid_location', 'Use a github.com repository URL. Other hosts are not supported.');
  }
  if (/\\|%2f|%5c/i.test(rest)) {
    return refused('invalid_location', 'Remove backslashes and encoded slashes (%2F or %5C) from the URL.');
  }
  if (/[?#]/.test(rest)) return refused('invalid_location', 'Remove the query or fragment from the URL.');
  return { parts: rest.startsWith('/') ? rest.slice(1).replace(/\/$/, '').split('/') : [] };
}

/**
 * A repository rebuilt from its validated owner and name, so no parser's
 * leniency can reach the value that is saved or handed to Compose. A `.git`
 * suffix is the only form normalized away; the identity ignores letter case.
 * @param {string} owner
 * @param {string} spelled
 * @returns {{ repository: string, identity: string } | null}
 */
function githubRepository(owner, spelled) {
  const repo = spelled.replace(/\.git$/i, '');
  if (!OWNER_RE.test(owner) || !REPO_RE.test(repo) || /^\.+$/.test(repo) || /\.git$/i.test(repo)) return null;
  return {
    repository: `https://github.com/${owner}/${repo}`,
    identity: `github:${owner.toLowerCase()}/${repo.toLowerCase()}`,
  };
}

/**
 * Only a public `https://github.com/<owner>/<repo>` repository, judged by
 * `githubPath` and rebuilt by `githubRepository`. A trailing `/` and `.git` are
 * the only forms normalized away. A branch, file or folder is refused here; only
 * `readGitHubFolderUrl` reads one.
 * @param {string} location
 * @returns {{ repository: string, identity: string } | LocationRefusal}
 */
function readGitHubRepository(location) {
  const read = githubPath(location);
  if ('code' in read) return read;
  const named = read.parts.length === 2 ? githubRepository(read.parts[0], read.parts[1]) : null;
  return named ?? refused('invalid_location',
    'Use the repository address only: https://github.com/<owner>/<repo>. A branch, file, or folder is not part of it.');
}

/**
 * A GitHub folder URL, `https://github.com/<owner>/<repo>/tree/<ref>/<folder>`:
 * the repository it is in, the ref it names, and the folder below that
 * repository's root, or a null folder for `tree/<ref>` alone, which names the
 * root. The ref is the one path segment after `tree`, so a ref that contains a
 * `/` cannot be named this way. The folder is read as written, without
 * percent-decoding, and follows the catalog-path rules.
 *
 * Only a location spelled in this form is judged here, so it is never taken
 * for a repository to clone; for any other location the answer is null, and
 * the caller reads it as the address it is. Messages never repeat the location.
 * @param {string} location
 * @returns {{ repository: string, identity: string, ref: string, folder: string | null } | LocationRefusal | null}
 */
export function readGitHubFolderUrl(location) {
  if (typeof location !== 'string' || !FOLDER_URL_RE.test(location)) return null;
  const read = githubPath(location);
  if ('code' in read) return read;
  const named = read.parts.length >= 4 ? githubRepository(read.parts[0], read.parts[1]) : null;
  if (!named) return refused('invalid_location', FOLDER_URL_FORM);
  const ref = read.parts[3];
  const refIssue = refProblem(ref);
  if (refIssue) return refused('invalid_ref', refIssue);
  const spelled = read.parts.slice(4).join('/');
  if (!spelled) return { ...named, ref, folder: null };
  try {
    return { ...named, ref, folder: normalizePacksPath(spelled, 'The folder in a GitHub folder URL') };
  } catch (error) {
    return refused('invalid_location', error instanceof Error ? error.message : FOLDER_URL_FORM);
  }
}

/**
 * @param {unknown} ref
 * @returns {string | null} the problem, or null
 */
function refProblem(ref) {
  return typeof ref === 'string' && REF_RE.test(ref) && !ref.includes('..')
    ? null
    : 'A ref has 1-128 letters, digits, periods, underscores, slashes, or hyphens, starts with a letter or digit, and has no "..".';
}

/**
 * The GitHub location an added source names: a public repository,
 * `https://github.com/<owner>/<repo>`, or a folder in one at a ref, a GitHub
 * folder URL as `readGitHubFolderUrl` reads it. Any other github.com address,
 * such as a file, a bare `tree/<ref>` or a folder URL whose parts cannot be read,
 * is refused with both forms. Messages never repeat the location.
 * @param {string} location
 * @returns {{ repository: string, identity: string, ref: string | null, folder: string | null } | LocationRefusal}
 */
function readSourceUrl(location) {
  const read = githubPath(location);
  if ('code' in read) return read;
  if (read.parts.length === 2) {
    const named = githubRepository(read.parts[0], read.parts[1]);
    if (named) return { ...named, ref: null, folder: null };
  } else if (read.parts.length >= 5 && read.parts[2] === 'tree') {
    const named = readGitHubFolderUrl(location);
    if (named && !('code' in named)) return named;
  }
  return refused('invalid_location', SOURCE_URL_FORMS);
}

/**
 * A saved repository's identity: its repository's, and the folder below its root,
 * empty for the root itself. The ref is not part of it. The bundle upstream is
 * identified by its repository alone (see `describeBuiltinSources`), so no saved
 * entry ever shares its key; `validateNewSource` refuses an actual repeat of the
 * upstream's location instead.
 * @param {string} repository a repository's identity
 * @param {string | null | undefined} folder
 */
function savedRemoteIdentity(repository, folder) {
  return `${repository}/${folder ?? ''}`;
}

/**
 * Whether a saved folder is written as Dude saves it: a valid catalog path in
 * its normalized form.
 * @param {unknown} folder
 */
function savedFolderProblem(folder) {
  try {
    return typeof folder !== 'string' || normalizePacksPath(folder) !== folder;
  } catch {
    return true;
  }
}

/** @param {string} location */
function isUrlShaped(location) {
  return URL_SCHEME_RE.test(location) || SCP_ADDRESS_RE.test(location);
}

/* ----------------------------------------------------------------- document */

/**
 * @param {unknown} raw
 * @param {string} label
 * @returns {{ entry: PackSource, identity: string }}
 */
function readEntry(raw, label) {
  if (!isObject(raw)) throw unavailable(`${label} must be an object`);
  if (raw.type === 'remote') {
    const fields = Object.hasOwn(raw, 'folder') ? ['type', 'repository', 'ref', 'folder'] : ['type', 'repository', 'ref'];
    if (!hasExactKeys(raw, fields)) throw unavailable(`${label} has unsupported or missing fields`);
    const { repository, ref, folder } = raw;
    const read = typeof repository === 'string' ? readGitHubRepository(repository) : null;
    if (!read || 'code' in read) throw unavailable(`${label}.repository must be a public https://github.com/<owner>/<repo> repository`);
    if (read.repository !== repository) throw unavailable(`${label}.repository must be written ${read.repository}`);
    if (refProblem(ref)) throw unavailable(`${label}.ref is not a valid ref`);
    if (folder !== undefined && savedFolderProblem(folder)) {
      throw unavailable(`${label}.folder must be a folder below the repository root, written without a leading ./ or trailing /`);
    }
    /** @type {RemoteSource} */
    const entry = { type: 'remote', repository: read.repository, ref: /** @type {string} */ (ref) };
    if (folder !== undefined) entry.folder = /** @type {string} */ (folder);
    return { entry, identity: savedRemoteIdentity(read.identity, entry.folder) };
  }
  if (raw.type === 'local') {
    if (!hasExactKeys(raw, ['type', 'location'])) throw unavailable(`${label} has unsupported or missing fields`);
    const { location } = raw;
    if (locationProblem(location) || isUrlShaped(/** @type {string} */ (location))) {
      throw unavailable(`${label}.location must be one trimmed line of at most ${MAX_LOCATION_BYTES} bytes that is a folder path, not a URL`);
    }
    // Spelled differently, the same folder is only caught once it can be resolved.
    const spelling = /** @type {string} */ (location).replace(/[\\/]+$/, '');
    return { entry: { type: 'local', location: /** @type {string} */ (location) }, identity: `local:${spelling}` };
  }
  throw unavailable(`${label}.type must be "remote" or "local"`);
}

/**
 * The same checks for what is parsed and what is serialized, so the document can
 * never hold an entry that this module would refuse to write.
 * @param {unknown} value
 * @returns {PackSource[]}
 */
function readEntries(value) {
  if (!Array.isArray(value)) throw unavailable('sources must be a list');
  if (value.length > MAX_ADDED_SOURCES) {
    throw unavailable(`lists ${value.length} sources; at most ${MAX_ADDED_SOURCES} can be added`);
  }
  /** @type {Map<string, number>} */
  const seen = new Map();
  return value.map((raw, index) => {
    const { entry, identity } = readEntry(raw, `sources[${index}]`);
    const first = seen.get(identity);
    if (first !== undefined) throw unavailable(`sources[${index}] repeats sources[${first}]`);
    seen.set(identity, index);
    return entry;
  });
}

/**
 * Parse the one fenced JSON block. Anything else is unavailable, never an empty
 * list: more or fewer than one block, bad JSON, a root other than `sources`, an
 * unknown field, an invalid or repeated entry, more than eight entries, or a
 * document over its size limit.
 * @param {string | Buffer} content
 * @returns {PackSource[]}
 */
export function parsePackSourcesDocument(content) {
  const bytes = typeof content === 'string' ? Buffer.from(content, 'utf8') : content;
  if (bytes.length > MAX_DOCUMENT_BYTES) throw unavailable(`is larger than ${MAX_DOCUMENT_BYTES} bytes`);
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw unavailable('is not valid UTF-8');
  }
  const blocks = [...text.matchAll(JSON_BLOCK_RE)];
  if (blocks.length !== 1) throw unavailable(`must contain exactly one fenced JSON block (found ${blocks.length})`);
  let payload;
  try {
    payload = JSON.parse(blocks[0][1]);
  } catch {
    throw unavailable('has malformed JSON');
  }
  if (!isObject(payload) || !hasExactKeys(payload, ['sources'])) throw unavailable('JSON must contain only sources');
  return readEntries(payload.sources);
}

/**
 * The canonical document for a list of added sources. It refuses what the parser
 * would refuse, including fields beyond the two entry shapes.
 * @param {PackSource[]} sources
 * @returns {string}
 */
export function serializePackSourcesDocument(sources) {
  return `${DOCUMENT_HEAD}\`\`\`json\n${JSON.stringify({ sources: readEntries(sources) }, null, 2)}\n\`\`\`\n`;
}

/* ------------------------------------------------------------ read and write */

/**
 * @param {string} file
 * @returns {Buffer | null} null when the file is over the size limit
 */
function readBounded(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const buffer = Buffer.alloc(MAX_DOCUMENT_BYTES + 1);
    let length = 0;
    while (length < buffer.length) {
      const read = fs.readSync(fd, buffer, length, buffer.length - length, length);
      if (read === 0) break;
      length += read;
    }
    return length > MAX_DOCUMENT_BYTES ? null : buffer.subarray(0, length);
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * The raw bytes behind a revision. A missing file is `absent`, not an error.
 * @param {string} file an absolute path already checked by `resolveMutationPath`
 * @returns {{ bytes: Buffer | null, revision: string }}
 */
function readPreimage(file) {
  let stat;
  try {
    stat = fs.lstatSync(file);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error)?.code === 'ENOENT') return { bytes: null, revision: ABSENT };
    throw unavailable('could not be read');
  }
  if (!stat.isFile()) throw unavailable('must be a regular file');
  let bytes;
  try {
    bytes = readBounded(file);
  } catch {
    throw unavailable('could not be read');
  }
  if (!bytes) throw unavailable(`is larger than ${MAX_DOCUMENT_BYTES} bytes`);
  return { bytes, revision: revisionOf(bytes) };
}

/**
 * Read the project's saved sources. A missing file is an empty list with
 * revision `absent`; the revision of an existing file is the SHA-256 of its raw
 * bytes, surrounding Markdown included. A file that cannot be trusted is
 * `ok: false`, which callers must not treat as an empty list.
 * @param {string} root
 * @returns {{ ok: true, sources: PackSource[], revision: string } | { ok: false, error: string }}
 */
export function readPackSources(root) {
  try {
    const { bytes, revision } = readPreimage(resolveMutationPath(root, PACK_SOURCES_PATH));
    return { ok: true, sources: bytes ? parsePackSourcesDocument(bytes) : [], revision };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'The saved sources could not be read.' };
  }
}

/**
 * Replace the saved sources, only if the file is still exactly the revision the
 * caller read (`absent` to create it). This is the one place that writes the
 * sources file, and it is synchronous from the final comparison through the swap,
 * so writers in this process cannot interleave. A stale revision is refused,
 * never merged or retried. Like the install profile, the write goes to a sibling
 * temporary file and is swapped in with a backup; a caught failure leaves or
 * restores the previous bytes. That is not crash recovery, and it does not stop
 * another program from editing the file at the same moment.
 * @param {string} root
 * @param {PackSource[]} sources
 * @param {string} expectedRevision `absent` or `sha256:<hex>` from `readPackSources`
 * @returns {{ revision: string }}
 */
export function writePackSources(root, sources, expectedRevision) {
  const body = serializePackSourcesDocument(sources);
  const target = resolveMutationPath(root, PACK_SOURCES_PATH);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const nonce = `${process.pid}-${crypto.randomUUID()}`;
  const temporary = `${target}.tmp-${nonce}`;
  const backup = `${target}.backup-${nonce}`;
  try {
    fs.writeFileSync(temporary, body);
    const current = readPreimage(target);
    if (current.revision !== expectedRevision) {
      throw new PackSourceError('stale', 'The saved sources changed after they were read.');
    }
    // An unreadable list is reported, never silently reset.
    if (current.bytes) parsePackSourcesDocument(current.bytes);
    if (current.bytes) fs.renameSync(target, backup);
    try {
      fs.renameSync(temporary, target);
    } catch (error) {
      if (current.bytes) {
        try {
          fs.renameSync(backup, target);
        } catch (restoreError) {
          throw new Error(
            `${PACK_SOURCES_PATH} could not be replaced or restored; its previous bytes remain in ${path.basename(backup)}`,
            { cause: restoreError },
          );
        }
      }
      throw error;
    }
    // The new bytes are already in place, so a backup that will not delete is only residue.
    if (current.bytes) {
      try {
        fs.rmSync(backup, { force: true });
      } catch { /* residue only */ }
    }
  } finally {
    fs.rmSync(temporary, { force: true });
  }
  return { revision: revisionOf(Buffer.from(body, 'utf8')) };
}

/* ------------------------------------------------------- identity and matching */

/**
 * Folders compare by real path, and case-insensitively on Windows.
 * @param {string} folder
 */
function folderIdentity(folder) {
  const resolved = path.resolve(folder);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/** @param {string} folder @returns {string | null} the real path of an existing folder */
function realFolder(folder) {
  try {
    const real = fs.realpathSync(folder);
    return fs.statSync(real).isDirectory() ? real : null;
  } catch {
    return null;
  }
}

/** @param {string} identity */
function sourceKey(identity) {
  return `src_${crypto.createHash('sha256').update(identity).digest('hex').slice(0, 32)}`;
}

/**
 * A repository's identity in a profile record or manifest. Public GitHub forms
 * ignore case, `.git` and a trailing slash; any other value is its exact text.
 * @param {string} repository
 */
function repositoryIdentity(repository) {
  const read = readGitHubRepository(repository);
  return 'code' in read ? `url:${repository}` : read.identity;
}

/**
 * @param {PackSource} entry
 * @param {string} identity
 * @param {string | null} [root]
 * @returns {DescribedSource}
 */
function describe(entry, identity, root) {
  /** @type {DescribedSource} */
  const described = { ...entry, identity, key: sourceKey(identity) };
  if (root !== undefined) described.root = root;
  return described;
}

/**
 * The project's catalog setting, as the built-in sources read and show it.
 * `packsPath` is the folder that the bundle manifest's `packs_path` selects,
 * `packs` when it names none (see `readProjectPacksPath`), or null when that
 * setting cannot be used. `written` is how a display names it: the selected
 * folder, or, for a setting that cannot be used, the value exactly as the
 * manifest holds it, a string as it is and any other value as its JSON text,
 * never a default. It is null only when the manifest holds no such value.
 * @param {string} root
 * @returns {BuiltinCatalog}
 */
export function readBuiltinCatalog(root) {
  try {
    const packsPath = readProjectPacksPath(root);
    return { packsPath, written: packsPath };
  } catch {
    return { packsPath: null, written: writtenPacksPath(root) };
  }
}

/**
 * The manifest's `packs_path` exactly as it is written, for a setting that
 * cannot be used, or null when the manifest cannot be read or holds none.
 * @param {string} root
 * @returns {string | null}
 */
function writtenPacksPath(root) {
  try {
    const block = MANIFEST_JSON_RE.exec(fs.readFileSync(resolveMutationPath(root, WORKSPACE_PATHS.BUNDLE_MANIFEST), 'utf8'));
    const data = block ? JSON.parse(block[1]) : null;
    if (!isObject(data) || !Object.hasOwn(data, PACKS_PATH_FIELD)) return null;
    const value = data[PACKS_PATH_FIELD];
    return typeof value === 'string' ? value : JSON.stringify(value);
  } catch {
    return null;
  }
}

/**
 * The workspace library as Compose's default resolution meets it: the real
 * folder at the selected catalog path, null when that path cannot be safely
 * resolved (a link or a non-folder on the way), which Compose refuses, or
 * undefined when no folder is there, which leaves Compose to the upstream.
 * @param {string} root
 * @param {string} packsPath
 * @returns {string | null | undefined}
 */
function libraryFolder(root, packsPath) {
  let catalog;
  try {
    catalog = resolvePackCatalog(root, packsPath);
  } catch {
    return null;
  }
  return realFolder(catalog) ?? undefined;
}

/**
 * The two derived sources, which follow the project's catalog setting
 * (`catalog`, read from the bundle manifest when omitted). The workspace library
 * is the selected catalog folder: it is listed while that folder exists and is
 * identified by its real path. While the setting cannot be used, or its path
 * cannot be safely resolved, it is still listed, unresolved and named by the
 * setting as written, so that its read reports the refusal and no default or
 * normalized replacement stands in. The bundle upstream is the manifest's
 * `source_repo` and `source_ref`, as read by Compose's `readManifestSource`;
 * its `folder` is the catalog folder it is read at, while the setting can be
 * used. It is identified by its repository alone, whatever folder it is read
 * at, so a change of the setting never makes it repeat a saved entry.
 * @param {{ root: string, upstream: { source_repo: string, source_ref?: string } | null, catalog?: BuiltinCatalog }} input
 * @returns {DescribedSource[]}
 */
export function describeBuiltinSources({ root, upstream, catalog = readBuiltinCatalog(root) }) {
  /** @type {DescribedSource[]} */
  const builtins = [];
  const { packsPath, written } = catalog;
  const library = packsPath === null ? null : libraryFolder(root, packsPath);
  if (library) {
    builtins.push({
      builtin: 'local-library',
      ...describe({ type: 'local', location: /** @type {string} */ (packsPath) }, `library:${folderIdentity(library)}`, library),
    });
  } else if (library === null && written !== null) {
    builtins.push({ builtin: 'local-library', ...describe({ type: 'local', location: written }, `library:${written}`, null) });
  }
  if (upstream && typeof upstream.source_repo === 'string' && upstream.source_repo) {
    /** @type {RemoteSource} */
    const entry = { type: 'remote', repository: upstream.source_repo, ref: upstream.source_ref || DEFAULT_REF };
    if (packsPath !== null) entry.folder = packsPath;
    builtins.push({ builtin: 'bundle-upstream', ...describe(entry, repositoryIdentity(upstream.source_repo)) });
  }
  return builtins;
}

/**
 * @param {string} root
 * @param {RemoteSource | LocalSource} entry
 * @returns {DescribedSource}
 */
function describeEntry(root, entry) {
  if (entry.type === 'remote') {
    return describe(entry, savedRemoteIdentity(repositoryIdentity(entry.repository), entry.folder));
  }
  // A relative location is relative to the workspace. A folder that cannot be
  // resolved keeps a key from its spelling, so the saved entry is never dropped.
  const resolved = path.resolve(root, entry.location);
  const real = realFolder(resolved);
  return describe(entry, `local:${folderIdentity(real ?? resolved)}`, real);
}

/**
 * Identity and opaque key for each saved source. A key is a short hash of the
 * normalized repository and folder, or of the real folder, so it ignores the ref
 * and the display name. Two sources, or a source and a built-in, that share an
 * identity make the list `ok: false`: rows are selected by key, so they must be
 * distinct.
 * @param {{ root: string, sources: PackSource[], builtins: DescribedSource[] }} input
 * @returns {{ ok: true, sources: DescribedSource[] } | { ok: false, error: string }}
 */
export function describePackSources({ root, sources, builtins }) {
  const taken = new Set(builtins.map((builtin) => builtin.key));
  /** @type {DescribedSource[]} */
  const described = [];
  for (const [index, entry] of sources.entries()) {
    const source = describeEntry(root, entry);
    if (taken.has(source.key)) {
      return { ok: false, error: `${path.posix.basename(PACK_SOURCES_PATH)} sources[${index}] repeats another source` };
    }
    taken.add(source.key);
    described.push(source);
  }
  return { ok: true, sources: described };
}

/**
 * Does a profile's recorded install source come from this source? An unmarked
 * record is a built-in install and comes only from a built-in source, never from
 * a saved one, whatever location it records: the upstream at the same repository,
 * at any ref and whatever catalog folder it was read from, or the library at its
 * real folder. A record marked custom comes only from a saved source at the full
 * location it names, never from a built-in one: a repository at the same
 * repository and folder, or a folder at its real path, which is what Compose
 * records for each.
 * @param {DescribedSource} source
 * @param {unknown} recorded `installed.<name>.source` from the profile
 * @returns {boolean}
 */
export function matchesRecordedSource(source, recorded) {
  if (!isObject(recorded)) return false;
  if ((recorded.custom === true) === Boolean(source.builtin)) return false;
  if (source.type === 'remote') {
    return recorded.type === 'remote' && typeof recorded.repository === 'string'
      && repositoryIdentity(recorded.repository) === repositoryIdentity(source.repository)
      && (Boolean(source.builtin) || (recorded.folder ?? null) === (source.folder ?? null));
  }
  return recorded.type === 'local' && typeof recorded.location === 'string'
    && path.isAbsolute(recorded.location) && Boolean(source.root)
    && folderIdentity(recorded.location) === folderIdentity(/** @type {string} */ (source.root));
}

/* --------------------------------------------------------------- adding one */

/**
 * Whether a folder is read as one pack, its own `pack.md`, or as a folder of
 * packs with at least one direct pack folder. Nothing deeper is looked at, and
 * no pack metadata is read.
 * @param {string} folder a real folder
 */
function holdsPacks(folder) {
  if (fs.existsSync(path.join(folder, 'pack.md'))) return true;
  try {
    return fs.readdirSync(folder, { withFileTypes: true })
      .some((entry) => entry.isDirectory() && fs.existsSync(path.join(folder, entry.name, 'pack.md')));
  } catch {
    return false;
  }
}

/**
 * A new local source is the folder itself, read as given: an existing folder
 * that is one pack or a folder of packs, and not the workspace library.
 * @param {string} root
 * @param {string} location one valid line
 * @param {DescribedSource[]} builtins
 * @returns {DescribedSource}
 */
function describeNewLocalSource(root, location, builtins) {
  const real = realFolder(path.resolve(root, location));
  if (!real) throw new PackSourceError('local_missing', 'The location is not an existing folder.');
  const own = builtins.find((builtin) => builtin.builtin === 'local-library' && builtin.root
    && folderIdentity(builtin.root) === folderIdentity(real));
  if (own) throw new PackSourceError('own_library', 'This is the workspace\'s own library, which is already a source.');
  if (!holdsPacks(real)) throw new PackSourceError('local_layout', NOT_PACKS);
  return describe({ type: 'local', location }, `local:${folderIdentity(real)}`, real);
}

/**
 * Check one source before anything is read from it or saved: the limit, the
 * location and ref, the layout of a local folder, and whether it repeats a
 * saved source, by identity (a different ref is still the same source), or the
 * location of a built-in one: the workspace library's folder, or the upstream's
 * repository at the catalog folder it is read at. Another folder of the
 * upstream's repository is not a repeat. Nothing is fetched, so reachability and
 * pack metadata remain the caller's candidate read. A remote ref is the one
 * supplied, else a folder URL's own, else `main`; a local source has none, and a
 * supplied one is refused.
 * @param {{ root: string, sources: PackSource[], builtins: DescribedSource[], location: unknown, ref?: unknown }} input
 * @returns {{ entry: PackSource, source: DescribedSource }}
 * @throws {PackSourceError}
 */
export function validateNewSource({ root, sources, builtins, location, ref }) {
  if (sources.length >= MAX_ADDED_SOURCES) {
    throw new PackSourceError('limit', `At most ${MAX_ADDED_SOURCES} sources can be added to a project.`);
  }
  const problem = locationProblem(location);
  if (problem) throw new PackSourceError('invalid_location', problem);
  const text = /** @type {string} */ (location);
  const omitted = ref === undefined || ref === null || ref === '';
  /** @type {PackSource} */
  let entry;
  /** @type {DescribedSource} */
  let source;
  if (isUrlShaped(text)) {
    const read = readSourceUrl(text);
    if ('code' in read) throw new PackSourceError(read.code, read.message);
    const refText = omitted ? read.ref ?? DEFAULT_REF : ref;
    const refIssue = refProblem(refText);
    if (refIssue) throw new PackSourceError('invalid_ref', refIssue);
    entry = { type: 'remote', repository: read.repository, ref: /** @type {string} */ (refText) };
    if (read.folder !== null) entry.folder = read.folder;
    source = describe(entry, savedRemoteIdentity(read.identity, read.folder));
    const upstream = builtins.find((builtin) => builtin.builtin === 'bundle-upstream');
    if (upstream?.type === 'remote' && upstream.folder !== undefined && upstream.folder === read.folder
      && repositoryIdentity(upstream.repository) === read.identity) {
      throw new PackSourceError('duplicate', 'This source is already configured.', upstream.key);
    }
  } else {
    if (!omitted) throw new PackSourceError('ref_not_applicable', 'A local folder has no ref.');
    source = describeNewLocalSource(root, text, builtins);
    entry = { type: 'local', location: text };
  }
  const saved = describePackSources({ root, sources, builtins });
  if (!saved.ok) throw new PackSourceError('unavailable', saved.error);
  const repeated = [...builtins, ...saved.sources].find((existing) => existing.key === source.key);
  if (repeated) throw new PackSourceError('duplicate', 'This source is already configured.', repeated.key);
  return { entry, source };
}
