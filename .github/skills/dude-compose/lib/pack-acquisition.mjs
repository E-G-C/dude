// @ts-check
/**
 * Remote pack-catalog acquisition for Compose. A remote source is either a public
 * GitHub repository, read over anonymous HTTPS, or another Git remote, cloned
 * whole. Local folders never reach this module: Compose reads them in place.
 *
 * The catalog is the folder Compose selects (`packsPath`, relative to the
 * source's root; `packs` when a caller passes none). This module validates that
 * path before anything is created or requested and reads that folder alone: the
 * source's own configuration is never consulted, and no other folder is tried
 * when it is missing.
 *
 * A custom location (`custom`) is read as given instead: the folder `packsPath`
 * names, or with none the repository root itself, never with a catalog folder
 * appended. It holds one pack, its own `pack.md`, or direct pack folders. A
 * GitHub folder URL, `https://github.com/<owner>/<repo>/tree/<ref>/<folder>`, is
 * read into its repository, ref and folder by `readCustomRemote` before any
 * classifier sees it. Its record is marked custom and keeps that folder.
 *
 * GitHub. One commit is resolved before any content is read; every tree is then
 * addressed by its object ID and every file by that commit. Discovery walks the
 * nonrecursive trees from the root to the catalog folder, one per path segment,
 * reads one recursive listing of that folder, then downloads only each direct
 * `pack.md`. Its API request count, which GitHub limits to 60 an hour for an
 * anonymous address, grows with the catalog path's depth but not with the number
 * of packs. A selected pack walks the same trees, reads one recursive tree for
 * `<catalog>/<name>`, and downloads that subtree's regular files. Each file is
 * checked against its tree size and Git blob ID before it is written. A mutable
 * selector (a branch, tag or `latest`) is resolved again before the material is
 * returned, and a different answer is refused as ref drift. This path never runs
 * Git: a GitHub source is not cloned, not even after a failure, and its SSH
 * spellings are read over HTTPS too. A read is anonymous unless its caller passes
 * explicit `GitHubAccess`, which only the API requests carry; the raw downloads
 * never do. Git's sign-in is never reached, so a repository that the access does
 * not reach, such as a private one read anonymously, fails rather than being read.
 * A rate limit, or a rejection of the access, is named on the failure as its
 * `reason` and is never retried.
 *
 * Other hosts. The repository is cloned whole, as before: a shallow clone of the
 * ref, else a full clone and checkout, and `latest` selects the highest stable
 * `vX.Y.Z` tag that `git ls-remote` lists. Git runs synchronously within one
 * 60-second deadline and 1 MiB of captured output for the whole acquisition, so
 * this path belongs only in a process its owner can stop as a whole: the Canvas
 * catalog helper or a foreground Compose or upgrade command, never an interactive
 * event loop. `spawnSync` is called through this module's live import, so the
 * catalog helper's stop gate also holds a fallback clone. A cancellation between
 * the shallow attempt and the fallback ends the acquisition before the fallback.
 * When the deadline or output bound stops Git, a descendant may still be writing,
 * so that material is kept and reported instead of removed. The catalog folder
 * is resolved inside the checkout with the shared path-safety checks, so a
 * symbolic link or a non-directory on the way to it is refused, not followed.
 *
 * Each acquisition owns one new temporary root under `os.tmpdir()` until the
 * caller awaits `dispose()`. A failed acquisition removes its root before it
 * rejects, except in the kept case above.
 *
 * Dependency-free ESM (node:* only). Targets Node >= 24.
 */
import fs from 'node:fs';
import { isIP } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  GITHUB_API_HEADERS,
  GitHubAccess,
  createReadBudget,
  fetchGitHubBytes,
  fetchGitHubJson,
  gitBlobSha1,
  validateGitObjectId,
  validateGitTree,
} from '../../dude-engine/lib/github-content.mjs';
import { PACK_NAME_RE, normalizeGitObjectId } from '../../dude-engine/lib/profile.mjs';
import { DEFAULT_PACKS_PATH, normalizePacksPath, resolvePackCatalog } from '../../dude-engine/lib/pack-catalog.mjs';
import { readGitHubFolderUrl } from '../../dude-engine/lib/pack-sources.mjs';
import { RELEASE_CHANNEL, pickLatestReleaseTag } from '../../dude-engine/lib/release-channel.mjs';

const KIB = 1_024;
const MIB = 1_048_576;

// Chosen safety bounds. They leave headroom over the current catalog; exceeding
// one fails the acquisition without truncation, fallback or workspace change.
// The request budgets cover the largest walk the other bounds admit, so those
// bounds, checked before anything is scheduled, also reserve the requests. That
// holds for a catalog folder up to 21 path segments deep, each segment adding one
// tree read; a deeper folder can exceed a metadata budget, which then refuses
// the read rather than cutting it short.
const CATALOG_LIMITS = Object.freeze({
  label: 'catalog',
  totalMs: 30_000,
  requestTimeoutMs: 15_000,
  metadataRequests: 176,
  rawRequests: 128,
  rawResponseBytes: 64 * KIB,
  rawTotalBytes: 1 * MIB,
  directories: 128,
});
const PACK_LIMITS = Object.freeze({
  label: 'pack',
  totalMs: 120_000,
  requestTimeoutMs: 30_000,
  metadataRequests: 64,
  rawRequests: 512,
  rawResponseBytes: 8 * MIB,
  rawTotalBytes: 64 * MIB,
  entries: 1_024,
  regularFiles: 512,
  depth: 16,
});
const METADATA_RESPONSE_BYTES = 2 * MIB;
const METADATA_TOTAL_BYTES = 8 * MIB;
const MAX_IN_FLIGHT = 4;
const TAGS_PER_PAGE = 100;
const MAX_TAG_PAGES = 20;
const GIT_DEADLINE_MS = 60_000;
const GIT_OUTPUT_BYTES = 1 * MIB;
const ROOT_PREFIX = 'dude-pack-';

const GITHUB_COMMIT_SHA_HEADERS = Object.freeze({
  accept: 'application/vnd.github.sha',
  'x-github-api-version': '2022-11-28',
});
const FULL_COMMIT_RE = /^[0-9a-f]{40}$/i;
// The repository grammar Canvas's saved sources use (pack-sources.mjs).
const OWNER_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const REPOSITORY_RE = /^[A-Za-z0-9._-]{1,100}$/;
const URL_RE = /^([A-Za-z][A-Za-z0-9+.-]*):\/\/([^/?#\\]*)(.*)$/s;
// Git reads `[user@]host:path` as SSH when no slash precedes the first colon.
const SCP_RE = /^(?:([^@/\\:]+)@)?([^@/\\:]+):(.*)$/s;
// Git hands `<transport>::<address>` to the remote helper git-remote-<transport>, even an unnamed one.
const REMOTE_HELPER_RE = /^(?:[A-Za-z0-9][A-Za-z0-9+.-]*)?::/;
// A bracketed host: a URL's, before any port, or an SSH location's leading `[host]` or `user@[host]`.
const URL_BRACKETED_HOST_RE = /^\[([^\]]*)\](?::\d*)?$/;
const SCP_BRACKETED_HOST_RE = /^(?:[^@/\\:[\]]+@)?\[([^\]]*)\]:/;
const SSH_SCHEMES = new Set(['ssh', 'git+ssh', 'ssh+git']);
const WINDOWS_RESERVED_NAME_RE = /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)(?:\..*)?$/i;

const UNSUPPORTED_GITHUB_ADDRESS = 'A GitHub pack source must be https://github.com/<owner>/<repo>, '
  + 'ssh://git@github.com/<owner>/<repo> or git@github.com:<owner>/<repo>; other GitHub address forms are not read.';
const CREDENTIAL_ADDRESS = 'A pack source address must not contain a user name or password; '
  + 'Dude never sends credentials from a source address.';
const AMBIGUOUS_URL_ADDRESS = 'A remote pack source URL must name its host directly after "://", with no backslash before its path; '
  + 'Git can read other spellings as a different host.';
const REMOTE_HELPER_ADDRESS = 'A remote pack source must not use Git\'s "<transport>::<address>" remote-helper form; '
  + 'Dude does not hand a source to a Git remote helper.';
const BRACKETED_HOST_ADDRESS = 'A remote pack source may enclose only an IPv6 address in brackets, as in [2001:db8::1]; '
  + 'Git would connect to any other bracketed name as the host.';
const LOCAL_PATH_ADDRESS = 'A custom pack source that is not a local folder must be a remote address, not a local path.';

/** A failure whose message already names its source, so it is reported unchanged. */
class ReportedError extends Error {}

/** Failures whose temporary material must be kept because a process may still use it. */
const keptFailures = new WeakSet();

/**
 * What a read records. Only a custom location carries `custom: true`, and,
 * when it is below the repository root, its `folder`.
 * @typedef {{ type: 'remote', repository: string, requested_ref: string, resolved_commit: string, custom?: true, folder?: string }} RemoteSourceIdentity
 * @typedef {{ kind: 'github', owner: string, repository: string } | { kind: 'git' } | { kind: 'path' }} RemoteKind
 * @typedef {'pack' | 'catalog'} Layout one pack at the location, or a folder of direct pack folders
 * @typedef {import('../../dude-engine/lib/github-content.mjs').GitTreeRecord} GitTreeRecord
 * @typedef {import('../../dude-engine/lib/github-content.mjs').ReadBudget} ReadBudget
 */

/** @param {number} byteCount */
function byteLimit(byteCount) {
  return byteCount % MIB === 0 ? `${byteCount}-byte (${byteCount / MIB} MiB)` : `${byteCount}-byte (${byteCount / KIB} KiB)`;
}

/* ------------------------------------------------------------ classification */

/** @param {string} host */
function isGitHubShapedHost(host) {
  const lower = host.toLowerCase();
  return lower === 'github.com' || lower.endsWith('.github.com');
}

/**
 * `owner/repo`, with one optional `.git` and one optional trailing slash.
 * @param {string} text
 * @returns {{ owner: string, repository: string } | null}
 */
function readOwnerAndRepository(text) {
  const parts = text.replace(/\/$/, '').split('/');
  if (parts.length !== 2) return null;
  const [owner, spelled] = parts;
  const repository = spelled.replace(/\.git$/i, '');
  if (!OWNER_RE.test(owner) || !REPOSITORY_RE.test(repository) || /^\.+$/.test(repository) || /\.git$/i.test(repository)) {
    return null;
  }
  return { owner, repository };
}

/**
 * Whether `pattern` finds a bracketed IPv6 address in `text`. Git connects to
 * whatever a host's brackets hold, so a bracketed name is neither read nor taken
 * for GitHub.
 * @param {RegExp} pattern
 * @param {string} text
 */
function bracketsIPv6(pattern, text) {
  const bracketed = pattern.exec(text);
  return bracketed !== null && isIP(bracketed[1]) === 6;
}

/**
 * Decide how a remote source is read. A refusal never repeats the address, so a
 * credential typed into it cannot reach a message. `path` is a spelling Git
 * reads as a local path, which it clones like any other repository.
 * @param {unknown} location
 * @returns {RemoteKind}
 */
function classifyRemote(location) {
  if (typeof location !== 'string' || location.length === 0) {
    throw new TypeError('A remote pack source must be a non-empty string.');
  }
  if (location !== location.trim() || /\p{Cc}/u.test(location)) {
    throw new Error('A remote pack source must be one line without surrounding spaces or control characters.');
  }
  if (location.startsWith('-')) throw new Error('A remote pack source must not begin with "-".');
  // Git would run a remote helper on this, whatever address follows the "::".
  if (REMOTE_HELPER_RE.test(location)) throw new Error(REMOTE_HELPER_ADDRESS);

  const url = URL_RE.exec(location);
  if (url) {
    const [, rawScheme, authority, rest] = url;
    const scheme = rawScheme.toLowerCase();
    const at = authority.lastIndexOf('@');
    const user = at >= 0 ? authority.slice(0, at) : null;
    const hostAndPort = at >= 0 ? authority.slice(at + 1) : authority;
    if (user !== null && (!SSH_SCHEMES.has(scheme) || user.includes(':'))) throw new Error(CREDENTIAL_ADDRESS);
    if (/[[\]]/.test(hostAndPort) && !bracketsIPv6(URL_BRACKETED_HOST_RE, hostAndPort)) {
      throw new Error(BRACKETED_HOST_ADDRESS);
    }
    const host = hostAndPort.startsWith('[') ? hostAndPort : hostAndPort.replace(/:[^:]*$/, '');
    if (!isGitHubShapedHost(host)) {
      // Git finds a host after an extra slash or past a backslash, where this parse
      // sees none or a different one, so the address could reach GitHub or hide credentials.
      if (scheme !== 'file' && (authority === '' || rest.startsWith('\\'))) throw new Error(AMBIGUOUS_URL_ADDRESS);
      return { kind: 'git' };
    }
    const exactAddress = (scheme === 'https' ? user === null : SSH_SCHEMES.has(scheme) && user === 'git')
      && host.toLowerCase() === 'github.com'
      && hostAndPort === host
      && rest.startsWith('/')
      && !/[?#%\\]/.test(rest);
    const parsed = exactAddress ? readOwnerAndRepository(rest.slice(1)) : null;
    if (!parsed) throw new Error(UNSUPPORTED_GITHUB_ADDRESS);
    return { kind: 'github', ...parsed };
  }

  // Git reads this as SSH when a colon precedes any slash, and then unwraps a host
  // bracketed at its start or after an `@`.
  if (/^[^/:]*:/.test(location) && /^\[|@\[/.test(location)) {
    if (!bracketsIPv6(SCP_BRACKETED_HOST_RE, location)) throw new Error(BRACKETED_HOST_ADDRESS);
    return { kind: 'git' };
  }

  const scp = SCP_RE.exec(location);
  // A single letter before the colon is a Windows drive, not a host.
  if (scp && scp[2].length > 1) {
    const [, user, host, rest] = scp;
    if (!isGitHubShapedHost(host)) return { kind: 'git' };
    const parsed = user === 'git' && host.toLowerCase() === 'github.com' ? readOwnerAndRepository(rest) : null;
    if (!parsed) throw new Error(UNSUPPORTED_GITHUB_ADDRESS);
    return { kind: 'github', ...parsed };
  }

  // Git would read this as a missing local path; it is a GitHub address without its scheme.
  if (/^(?:www\.)?github\.com[/\\]/i.test(location)) throw new Error(UNSUPPORTED_GITHUB_ADDRESS);
  return { kind: 'path' };
}

/** @param {unknown} ref */
function checkGitHubRef(ref) {
  if (typeof ref !== 'string' || ref.length === 0) throw new TypeError('A pack source ref must be a non-empty string.');
  if (ref === RELEASE_CHANNEL || FULL_COMMIT_RE.test(ref)) return;
  const invalid = Buffer.byteLength(ref, 'utf8') > 255
    || /[\p{Cc}\s~^:?*[\\]/u.test(ref)
    || ref === '@'
    || ref.includes('..')
    || ref.includes('@{')
    || /^[-./]|[/.]$|\/\/|\/\.|\.lock(?:\/|$)/.test(ref);
  if (invalid) throw new Error('A GitHub pack source ref must be a valid branch, tag or full commit name.');
}

/** @param {unknown} ref */
function checkGitRef(ref) {
  if (typeof ref !== 'string' || ref.length === 0) throw new TypeError('A pack source ref must be a non-empty string.');
  if (ref.startsWith('-') || /[\p{Cc}\s]/u.test(ref)) {
    throw new Error('A pack source ref must not begin with "-" or contain spaces or control characters.');
  }
}

/* ------------------------------------------------------------- path policy */

/**
 * Structure every tree read must have: a relative path of nonempty, non-dot
 * segments without backslashes or control characters.
 * @param {unknown} relativePath
 */
function validateTreePath(relativePath) {
  if (typeof relativePath !== 'string' || relativePath.length === 0 || relativePath.startsWith('/')) {
    throw new Error('Git tree path must be a nonempty relative path');
  }
  for (const segment of relativePath.split('/')) {
    if (segment === '' || segment === '.' || segment === '..' || segment.includes('\\') || /\p{Cc}/u.test(segment)) {
      throw new Error(`Git tree path has an empty, dot, backslash or control-character segment: ${JSON.stringify(relativePath)}`);
    }
  }
}

/**
 * A segment this module writes must be a name every supported platform can hold,
 * so a pack is never renamed, dropped or redirected to a Windows device.
 * @param {string} segment
 * @param {string} relativePath
 */
function checkPortableSegment(segment, relativePath) {
  if (/[<>:"|?*]/.test(segment) || /[. ]$/.test(segment) || WINDOWS_RESERVED_NAME_RE.test(segment)) {
    throw new Error(`pack path is not representable on Windows: ${JSON.stringify(relativePath)}`);
  }
}

/** @param {unknown} relativePath */
function validatePackPath(relativePath) {
  validateTreePath(relativePath);
  const text = /** @type {string} */ (relativePath);
  for (const segment of text.split('/')) checkPortableSegment(segment, text);
}

/* ----------------------------------------------------------- GitHub reading */

/**
 * @typedef {{
 *   repository: string,
 *   display: string,
 *   apiBase: string,
 *   rawBase: string,
 *   metadata: ReadBudget,
 *   raw: ReadBudget,
 *   operation: AbortController,
 *   access: GitHubAccess | null,
 * }} GitHubContext
 */

/**
 * Run one GitHub step. Its failure ends the whole operation, which aborts every
 * sibling request, and the operation's first reason is what every step reports.
 * @template T
 * @param {GitHubContext} context
 * @param {() => Promise<T>} work
 * @returns {Promise<T>}
 */
async function step(context, work) {
  const { signal } = context.operation;
  if (signal.aborted) throw signal.reason;
  try {
    return await work();
  } catch (error) {
    if (!signal.aborted) context.operation.abort(error);
    throw signal.reason;
  }
}

/**
 * Run `task` over `items` with at most four in flight. The first failure ends the
 * operation; every started task settles before the failure is reported, so no
 * request or write outlives the acquisition.
 * @template T, R
 * @param {GitHubContext} context
 * @param {readonly T[]} items
 * @param {(item: T) => Promise<R>} task
 * @returns {Promise<R[]>}
 */
async function mapBounded(context, items, task) {
  const { signal } = context.operation;
  /** @type {R[]} */
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length && !signal.aborted) {
      const index = next;
      next += 1;
      try {
        results[index] = await task(items[index]);
      } catch (error) {
        if (!signal.aborted) context.operation.abort(error);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(MAX_IN_FLIGHT, items.length) }, worker));
  if (signal.aborted) throw signal.reason;
  return results;
}

/** @param {string} ref */
function encodeRef(ref) {
  return ref.split('/').map((segment) => encodeURIComponent(segment)).join('/');
}

/** @param {GitHubContext} context @param {string} ref */
function readCommitSha(context, ref) {
  return step(context, async () => {
    const bytes = await fetchGitHubBytes(`${context.apiBase}/commits/${encodeRef(ref)}`, context.metadata, {
      headers: GITHUB_COMMIT_SHA_HEADERS,
      signal: context.operation.signal,
      access: context.access,
    });
    const text = bytes.toString('latin1');
    if (!/^[0-9a-f]{40}\n?$/.test(text)) throw new Error('GitHub commit lookup did not return one full commit ID');
    return text.slice(0, 40);
  });
}

/** @param {GitHubContext} context @param {string} commit */
function readRootTree(context, commit) {
  return step(context, async () => {
    const value = /** @type {any} */ (await fetchGitHubJson(`${context.apiBase}/git/commits/${commit}`, context.metadata, {
      headers: GITHUB_API_HEADERS,
      signal: context.operation.signal,
      access: context.access,
    }));
    if (!value || typeof value !== 'object' || Array.isArray(value) || !value.tree || typeof value.tree !== 'object') {
      throw new Error('GitHub commit object is malformed');
    }
    if (validateGitObjectId(value.sha, 'commit') !== commit) {
      throw new Error('GitHub commit object identity does not match the resolved commit');
    }
    return validateGitObjectId(value.tree.sha, 'commit tree');
  });
}

/**
 * @param {GitHubContext} context
 * @param {string} treeSha
 * @param {boolean} recursive
 * @param {(relativePath: unknown) => void} validatePath
 * @returns {Promise<GitTreeRecord[]>}
 */
function readTree(context, treeSha, recursive, validatePath) {
  return step(context, async () => validateGitTree(
    await fetchGitHubJson(`${context.apiBase}/git/trees/${treeSha}${recursive ? '?recursive=1' : ''}`, context.metadata, {
      headers: GITHUB_API_HEADERS,
      signal: context.operation.signal,
      access: context.access,
    }),
    treeSha,
    recursive,
    validatePath,
  ));
}

/**
 * The highest stable `vX.Y.Z` tag and its commit, from every tag page. A page
 * shorter than a full page proves the end; a full last permitted page does not.
 * @param {GitHubContext} context
 * @returns {Promise<{ tag: string, commit: string }>}
 */
async function selectLatestRelease(context) {
  /** @type {Map<string, string>} */
  const commits = new Map();
  for (let page = 1; ; page += 1) {
    if (page > MAX_TAG_PAGES) {
      throw new Error(`the GitHub tag list did not end within ${MAX_TAG_PAGES} pages of ${TAGS_PER_PAGE} tags`);
    }
    const tags = await step(context, async () => {
      const value = await fetchGitHubJson(
        `${context.apiBase}/tags?per_page=${TAGS_PER_PAGE}&page=${page}`,
        context.metadata,
        { headers: GITHUB_API_HEADERS, signal: context.operation.signal, access: context.access },
      );
      if (!Array.isArray(value) || value.length > TAGS_PER_PAGE) throw new Error('GitHub tag list page is malformed');
      return value.map((item) => {
        if (!item || typeof item !== 'object' || typeof item.name !== 'string' || !item.commit || typeof item.commit !== 'object') {
          throw new Error('GitHub tag list contains a malformed tag');
        }
        return { name: item.name, commit: validateGitObjectId(item.commit.sha, 'tag commit') };
      });
    });
    for (const tag of tags) {
      if (commits.has(tag.name)) throw new Error('the GitHub tag list repeated a tag while it was read');
      commits.set(tag.name, tag.commit);
    }
    if (tags.length < TAGS_PER_PAGE) break;
  }
  const tag = pickLatestReleaseTag([...commits.keys()]);
  if (!tag) throw new ReportedError(`no releases published yet at ${context.repository} (channel: ${RELEASE_CHANNEL})`);
  return { tag, commit: /** @type {string} */ (commits.get(tag)) };
}

/**
 * @param {GitHubContext} context
 * @param {string} ref
 * @returns {Promise<{ commit: string, tag: string | null }>}
 */
async function resolveRevision(context, ref) {
  if (ref === RELEASE_CHANNEL) return selectLatestRelease(context);
  const commit = await readCommitSha(context, ref);
  if (FULL_COMMIT_RE.test(ref) && commit !== ref.toLowerCase()) {
    throw new Error('GitHub resolved the requested commit to a different commit');
  }
  return { commit, tag: null };
}

/**
 * Resolve a mutable selector again and refuse any different answer.
 * @param {GitHubContext} context
 * @param {string} ref
 * @param {{ commit: string, tag: string | null }} opening
 */
async function recheckRevision(context, ref, opening) {
  if (FULL_COMMIT_RE.test(ref)) return;
  const closing = await resolveRevision(context, ref);
  if (closing.commit !== opening.commit || closing.tag !== opening.tag) {
    const describe = (/** @type {{ commit: string, tag: string | null }} */ revision) => (
      revision.tag ? `${revision.tag} at ${revision.commit}` : revision.commit);
    throw new Error(`the requested ref changed during acquisition (from ${describe(opening)} to ${describe(closing)}); nothing was kept`);
  }
}

/**
 * The tree of the selected folder at `rootTree`, or the root tree itself when a
 * custom location is the repository root. One nonrecursive tree is read for each
 * segment of the folder's path, so the walk grows with that path's depth and
 * never with the packs. A missing folder is reported with the source and path;
 * no other folder is tried.
 * @param {GitHubContext} context
 * @param {string} rootTree
 * @param {string | null} folder the validated folder, or null for the repository root
 * @returns {Promise<string>}
 */
async function walkToFolder(context, rootTree, folder) {
  let treeSha = rootTree;
  for (const segment of folder === null ? [] : folder.split('/')) {
    const records = await readTree(context, treeSha, false, validateTreePath);
    const child = records.find((record) => record.path === segment);
    if (!child) throw new ReportedError(`no pack catalog found in ${context.display} at ${folder}`);
    if (child.entryType !== 'directory') throw new Error(`the catalog's ${segment} entry is not a directory`);
    treeSha = child.sha;
  }
  return treeSha;
}

/**
 * How a report names a read's location: its source and ref, and its folder
 * unless it is the repository root.
 * @param {string} display
 * @param {string | null} folder
 */
function placeOf(display, folder) {
  return folder === null ? display : `${display} at ${folder}`;
}

/**
 * Download one blob at the resolved commit and verify it against its tree record.
 * A raw download is anonymous whatever access the operation has.
 * @param {GitHubContext} context
 * @param {string} commit
 * @param {string[]} segments path from the repository root
 * @param {GitTreeRecord} record
 */
async function fetchVerifiedBlob(context, commit, segments, record) {
  const relativePath = segments.join('/');
  const bytes = await fetchGitHubBytes(
    `${context.rawBase}/${commit}/${segments.map((segment) => encodeURIComponent(segment)).join('/')}`,
    context.raw,
    { signal: context.operation.signal },
  );
  if (bytes.length !== record.size) {
    throw new Error(`raw file size does not match Git tree metadata for ${JSON.stringify(relativePath)}`);
  }
  if (gitBlobSha1(bytes) !== record.sha) {
    throw new Error(`raw file Git blob SHA-1 integrity mismatch for ${JSON.stringify(relativePath)}`);
  }
  return bytes;
}

/** @param {GitTreeRecord} record */
function fileMode(record) {
  return record.mode === '100755' ? 0o755 : 0o644;
}

/**
 * Discovery: the location's direct manifests, written at the location's own
 * path below the acquisition root. A custom location that lists its own
 * `pack.md` is one pack, and that manifest alone is downloaded: its siblings and
 * parent are never listed. Any other location is a folder of direct packs.
 * @param {GitHubContext} context
 * @param {string} ref
 * @param {string | null} folder the validated folder, or null for the repository root
 * @param {string} root
 * @param {boolean} custom
 * @returns {Promise<{ catalogDir: string, sourceRoot: string, resolvedCommit: string, layout: Layout }>}
 */
async function readGitHubCatalog(context, ref, folder, root, custom) {
  const opening = await resolveRevision(context, ref);
  const rootTree = await readRootTree(context, opening.commit);
  // One listing finds every direct manifest, so the API request count does not grow with the packs.
  const records = await readTree(context, await walkToFolder(context, rootTree, folder), true, validateTreePath);
  const segments = folder === null ? [] : folder.split('/');
  const catalogDir = path.join(root, ...segments);
  await fs.promises.mkdir(catalogDir, { recursive: true });

  const byPath = new Map(records.map((record) => [record.path, record]));
  /** @type {{ name: string | null, record: GitTreeRecord }[]} */
  const manifests = [];
  let declaredBytes = 0;
  /** @param {string | null} name the pack directory, or null for the location's own manifest @param {GitTreeRecord} manifest */
  const admit = (name, manifest) => {
    const label = name === null ? 'the location' : `pack ${JSON.stringify(name)}`;
    if (manifest.entryType !== 'regular-file') {
      throw new Error(`${label} has a pack.md that is not a regular file`);
    }
    const size = /** @type {number} */ (manifest.size);
    if (size > CATALOG_LIMITS.rawResponseBytes) {
      throw new Error(`${label} has a pack.md over the ${byteLimit(CATALOG_LIMITS.rawResponseBytes)} manifest limit`);
    }
    declaredBytes += size;
    if (declaredBytes > CATALOG_LIMITS.rawTotalBytes) {
      throw new Error(`the catalog manifests exceed the ${byteLimit(CATALOG_LIMITS.rawTotalBytes)} aggregate limit`);
    }
    manifests.push({ name, record: manifest });
  };
  const own = custom ? byPath.get('pack.md') : undefined;
  if (own) {
    admit(null, own);
  } else {
    const directories = records.filter((record) => record.entryType === 'directory' && !record.path.includes('/'));
    if (directories.length > CATALOG_LIMITS.directories) {
      throw new Error(`the catalog has more than ${CATALOG_LIMITS.directories} direct pack directories`);
    }
    for (const directory of directories) {
      const manifest = byPath.get(`${directory.path}/pack.md`);
      if (!manifest) continue;
      checkPortableSegment(directory.path, directory.path);
      admit(directory.path, manifest);
    }
  }

  await mapBounded(context, manifests, ({ name, record }) => step(context, async () => {
    const at = name === null ? [] : [name];
    const bytes = await fetchVerifiedBlob(context, opening.commit, [...segments, ...at, 'pack.md'], record);
    if (name !== null) await fs.promises.mkdir(path.join(catalogDir, name));
    await fs.promises.writeFile(path.join(catalogDir, ...at, 'pack.md'), bytes, { flag: 'wx', mode: fileMode(record) });
  }));

  await recheckRevision(context, ref, opening);
  return { catalogDir, sourceRoot: root, resolvedCommit: opening.commit, layout: own ? 'pack' : 'catalog' };
}

/**
 * Refuse a selected pack's inventory before any file is downloaded.
 * @param {GitTreeRecord[]} records
 * @param {string} name
 */
function checkPackInventory(records, name) {
  const label = `pack ${JSON.stringify(name)}`;
  if (records.length > PACK_LIMITS.entries) throw new Error(`${label} has more than ${PACK_LIMITS.entries} entries`);
  const byPath = new Map(records.map((record) => [record.path, record]));
  let regularFiles = 0;
  let totalBytes = 0;
  for (const record of records) {
    const segments = record.path.split('/');
    if (segments.length > PACK_LIMITS.depth) {
      throw new Error(`${label} is deeper than ${PACK_LIMITS.depth} levels at ${JSON.stringify(record.path)}`);
    }
    for (let index = 1; index < segments.length; index += 1) {
      if (byPath.get(segments.slice(0, index).join('/'))?.entryType !== 'directory') {
        throw new Error(`Git tree path has a missing or non-directory parent: ${JSON.stringify(record.path)}`);
      }
    }
    if (record.entryType === 'symbolic-link') {
      throw new Error(`${label} contains a symbolic link at ${JSON.stringify(record.path)}, which is not followed`);
    }
    if (record.entryType === 'non-regular') {
      throw new Error(`${label} contains a submodule at ${JSON.stringify(record.path)}, which is not read`);
    }
    if (record.entryType !== 'regular-file') continue;
    regularFiles += 1;
    if (regularFiles > PACK_LIMITS.regularFiles) {
      throw new Error(`${label} has more than ${PACK_LIMITS.regularFiles} regular files`);
    }
    const size = /** @type {number} */ (record.size);
    if (size > PACK_LIMITS.rawResponseBytes) {
      throw new Error(`${label} file ${JSON.stringify(record.path)} exceeds the ${byteLimit(PACK_LIMITS.rawResponseBytes)} per-file limit`);
    }
    totalBytes += size;
    if (totalBytes > PACK_LIMITS.rawTotalBytes) {
      throw new Error(`${label} exceeds the ${byteLimit(PACK_LIMITS.rawTotalBytes)} aggregate file limit`);
    }
  }
}

/**
 * One selected pack's complete subtree, written at its own path below the
 * acquisition root: the pack's directory in a folder of packs, or a custom
 * location that holds its own `pack.md` and so is that one pack. Its siblings
 * and parent are never read, and whether it is the requested pack is the
 * caller's check of its manifest.
 * @param {GitHubContext} context
 * @param {string} ref
 * @param {string} name
 * @param {string | null} folder the validated folder, or null for the repository root
 * @param {string} root
 * @param {boolean} custom
 * @returns {Promise<{ packDir: string, resolvedCommit: string, layout: Layout }>}
 */
async function readGitHubPack(context, ref, name, folder, root, custom) {
  const opening = await resolveRevision(context, ref);
  const rootTree = await readRootTree(context, opening.commit);
  const locationTree = await walkToFolder(context, rootTree, folder);
  const entries = await readTree(context, locationTree, false, validateTreePath);
  const notFound = `pack "${name}" not found in source ${placeOf(context.display, folder)}`;
  const segments = folder === null ? [] : folder.split('/');
  const single = custom && entries.some((record) => record.path === 'pack.md');
  let packTree = locationTree;
  let packSegments = segments;
  if (!single) {
    const entry = entries.find((record) => record.path === name);
    if (!entry) throw new ReportedError(notFound);
    if (entry.entryType !== 'directory') throw new Error(`pack ${JSON.stringify(name)} is not a directory in the catalog`);
    packTree = entry.sha;
    packSegments = [...segments, name];
  }

  const records = await readTree(context, packTree, true, validatePackPath);
  const manifest = records.find((record) => record.path === 'pack.md');
  if (manifest?.entryType !== 'regular-file') throw new ReportedError(notFound);
  checkPackInventory(records, name);

  const packDir = path.join(root, ...packSegments);
  await fs.promises.mkdir(packDir, { recursive: true });
  // Sorted paths put every directory before its contents.
  for (const record of records) {
    if (record.entryType === 'directory') await fs.promises.mkdir(path.join(packDir, ...record.path.split('/')));
  }
  const files = records.filter((record) => record.entryType === 'regular-file');
  await mapBounded(context, files, (record) => step(context, async () => {
    const fileSegments = record.path.split('/');
    const bytes = await fetchVerifiedBlob(context, opening.commit, [...packSegments, ...fileSegments], record);
    await fs.promises.writeFile(path.join(packDir, ...fileSegments), bytes, { flag: 'wx', mode: fileMode(record) });
  }));

  await recheckRevision(context, ref, opening);
  return { packDir, resolvedCommit: opening.commit, layout: single ? 'pack' : 'catalog' };
}

/**
 * Run one GitHub acquisition under its total deadline and the caller's signal.
 * @template T
 * @param {{ owner: string, repository: string }} github
 * @param {string} repository the configured source, as reported
 * @param {string} display
 * @param {typeof CATALOG_LIMITS | typeof PACK_LIMITS} limits
 * @param {AbortSignal | undefined} signal
 * @param {GitHubAccess | null} access what the API requests carry, if anything
 * @param {(context: GitHubContext) => Promise<T>} work
 * @returns {Promise<T>}
 */
async function withGitHubOperation(github, repository, display, limits, signal, access, work) {
  const operation = new AbortController();
  const deadline = globalThis.setTimeout(() => {
    operation.abort(new Error(`the GitHub ${limits.label} acquisition did not finish within its ${limits.totalMs / 1_000}-second deadline`));
  }, limits.totalMs);
  const cancel = () => operation.abort(new Error(`the GitHub ${limits.label} acquisition was cancelled`, { cause: signal?.reason }));
  signal?.addEventListener('abort', cancel, { once: true });
  if (signal?.aborted) cancel();
  const repositoryPath = `${encodeURIComponent(github.owner)}/${encodeURIComponent(github.repository)}`;
  /** @type {GitHubContext} */
  const context = {
    repository,
    display,
    apiBase: `https://api.github.com/repos/${repositoryPath}`,
    rawBase: `https://raw.githubusercontent.com/${repositoryPath}`,
    metadata: createReadBudget('metadata', {
      maxRequests: limits.metadataRequests,
      maxResponseBytes: METADATA_RESPONSE_BYTES,
      maxTotalBytes: METADATA_TOTAL_BYTES,
      requestTimeoutMs: limits.requestTimeoutMs,
    }),
    raw: createReadBudget('raw', {
      maxRequests: limits.rawRequests,
      maxResponseBytes: limits.rawResponseBytes,
      maxTotalBytes: limits.rawTotalBytes,
      requestTimeoutMs: limits.requestTimeoutMs,
    }),
    operation,
    access,
  };
  try {
    return await work(context);
  } finally {
    globalThis.clearTimeout(deadline);
    signal?.removeEventListener('abort', cancel);
  }
}

/* -------------------------------------------------------------- Git cloning */

/**
 * Clone an other-host repository whole into `<root>/repo` within the shared Git
 * deadline and output bound.
 * @param {string} repository
 * @param {string} ref
 * @param {string} root
 * @param {AbortSignal | undefined} signal
 * @returns {{ checkout: string, resolvedCommit: string }}
 */
function cloneWithGit(repository, ref, root, signal) {
  const deadline = Date.now() + GIT_DEADLINE_MS;
  let captured = 0;
  let fetchRef = ref;
  const fail = (/** @type {string} */ detail = '') => new ReportedError(
    `failed to fetch source ${repository} @ ${fetchRef}${detail ? `: ${detail}` : ''}`,
  );
  /**
   * @param {string[]} args
   * @param {{ cwd?: string, capture?: boolean }} [options]
   */
  const git = (args, { cwd, capture = false } = {}) => {
    if (signal?.aborted) throw fail('the acquisition was cancelled');
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) throw fail(`Git did not finish within the ${GIT_DEADLINE_MS / 1_000}-second acquisition deadline`);
    const result = spawnSync('git', args, {
      cwd,
      windowsHide: true,
      timeout: remainingMs,
      killSignal: 'SIGKILL',
      maxBuffer: Math.max(1, GIT_OUTPUT_BYTES - captured),
      stdio: ['ignore', capture ? 'pipe' : 'ignore', 'ignore'],
    });
    const code = /** @type {NodeJS.ErrnoException | undefined} */ (result.error)?.code;
    if (code === 'ENOENT') throw new ReportedError('git is required to fetch a pack from a remote source');
    const stopped = code === 'ETIMEDOUT' ? `Git did not finish within the ${GIT_DEADLINE_MS / 1_000}-second acquisition deadline`
      : code === 'ENOBUFS' ? `Git wrote more than the ${byteLimit(GIT_OUTPUT_BYTES)} output limit`
        : result.signal ? `Git was stopped by ${result.signal}`
          : null;
    if (stopped) {
      const error = fail(`${stopped}; its process tree could not be confirmed stopped, so its temporary material was kept at ${root}`);
      keptFailures.add(error);
      throw error;
    }
    if (result.error) throw fail(`Git could not be started: ${result.error.message}`);
    if (capture) captured += result.stdout.length;
    return { status: result.status, stdout: capture ? result.stdout.toString('utf8') : '' };
  };

  if (ref === RELEASE_CHANNEL) {
    const listed = git(['ls-remote', '--tags', '--refs', '--', repository], { capture: true });
    if (listed.status !== 0) throw fail('git ls-remote could not list its tags');
    /** @type {string[]} */
    const names = [];
    for (const line of listed.stdout.split('\n')) {
      const match = /refs\/tags\/(\S+)$/.exec(line.trim());
      if (match) names.push(match[1]);
    }
    const tag = pickLatestReleaseTag(names);
    if (!tag) throw new ReportedError(`no releases published yet at ${repository} (channel: ${ref})`);
    fetchRef = tag;
  }

  const checkout = path.join(root, 'repo');
  let cloned = git(['clone', '--quiet', '--depth=1', '--branch', fetchRef, '--', repository, checkout]).status === 0;
  if (!cloned) {
    // That Git exited by itself, so nothing still writes into its partial checkout.
    fs.rmSync(checkout, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    cloned = git(['clone', '--quiet', '--', repository, checkout]).status === 0
      && git(['checkout', '--quiet', fetchRef], { cwd: checkout }).status === 0;
  }
  if (!cloned) throw fail();
  const head = git(['rev-parse', '--verify', 'HEAD^{commit}'], { cwd: checkout, capture: true });
  const resolvedCommit = head.status === 0 ? normalizeGitObjectId(head.stdout.trim()) : null;
  if (!resolvedCommit) throw fail();
  return { checkout, resolvedCommit };
}

/** @param {string} directory */
function isDirectory(directory) {
  try {
    return fs.statSync(directory).isDirectory();
  } catch {
    return false;
  }
}

/* -------------------------------------------------------------- ownership */

/** @param {string} root */
function removeRoot(root) {
  return fs.promises.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

/**
 * Point a refusal at its usual cause: a rejected access, or a repository or ref
 * that is not public, which neither an anonymous read nor public-only access
 * reaches. A rate limit names itself.
 * @param {unknown} error
 * @param {boolean} authenticated whether the read was given access
 */
function accessHint(error, authenticated) {
  for (let cause = error; cause instanceof Error; cause = /** @type {any} */ (cause).cause) {
    const { status, rateLimited, credentialRejected } = /** @type {any} */ (cause);
    if (credentialRejected) return ' (GitHub rejected the access this read was given)';
    if ([401, 403, 404].includes(status) && !rateLimited) {
      return authenticated
        ? ' (GitHub sources are read with public-only access, so the repository and ref must be public)'
        : ' (GitHub sources are read anonymously, so the repository and ref must be public)';
    }
  }
  return '';
}

/**
 * The closed reason a caller acts on when GitHub refused a read: its rate limit,
 * or the access the read was given. Any other failure has none.
 * @param {unknown} error
 * @returns {'rate_limited' | 'credential_rejected' | null}
 */
function refusalReason(error) {
  for (let cause = error; cause instanceof Error; cause = /** @type {any} */ (cause).cause) {
    if (/** @type {any} */ (cause).rateLimited === true) return 'rate_limited';
    if (/** @type {any} */ (cause).credentialRejected === true) return 'credential_rejected';
  }
  return null;
}

/**
 * Own one new temporary root for `work`. Success hands the root to the caller's
 * `dispose`; failure removes it first, unless a process may still be using it. A
 * failure GitHub refused for a rate limit or a rejected access carries that as its
 * `reason`.
 * @template {object} T
 * @param {string} display
 * @param {boolean} authenticated whether the read was given access
 * @param {(root: string) => Promise<T>} work
 * @returns {Promise<T & { dispose: () => Promise<void> }>}
 */
async function acquireInOwnedRoot(display, authenticated, work) {
  const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), ROOT_PREFIX));
  /** @type {T} */
  let result;
  try {
    result = await work(root);
  } catch (error) {
    const reason = refusalReason(error);
    /** @param {Error} failure */
    const withReason = (failure) => (reason ? Object.assign(failure, { reason }) : failure);
    const reported = error instanceof ReportedError
      ? error
      : withReason(new Error(`failed to fetch source ${display}: ${error instanceof Error ? error.message : String(error)}${
        accessHint(error, authenticated)}`, { cause: error }));
    if (keptFailures.has(error)) throw reported;
    try {
      await removeRoot(root);
    } catch (removalError) {
      throw withReason(new Error(`${reported.message}; its temporary material at ${root} could not be removed: ${
        removalError instanceof Error ? removalError.message : String(removalError)}`, { cause: error }));
    }
    throw reported;
  }
  /** @type {Promise<void> | null} */
  let disposal = null;
  return { ...result, dispose: () => (disposal ??= removeRoot(root)) };
}

/**
 * @param {unknown} signal
 * @returns {AbortSignal | undefined}
 */
function checkSignal(signal) {
  if (signal !== undefined && !(signal instanceof AbortSignal)) throw new TypeError('signal must be an AbortSignal');
  if (signal?.aborted) throw new Error('the pack acquisition was cancelled before it started', { cause: signal.reason });
  return signal;
}

/**
 * @param {unknown} access
 * @returns {GitHubAccess | null}
 */
function checkAccess(access) {
  if (access === undefined || access === null) return null;
  if (!(access instanceof GitHubAccess)) throw new TypeError('access must be explicit GitHub access');
  return access;
}

/**
 * The validated catalog folder. A GitHub catalog is written below the
 * acquisition root at that same path, so there each segment must also be a name
 * every supported platform can hold.
 * @param {unknown} packsPath
 * @param {RemoteKind} kind
 */
function checkCatalogPath(packsPath, kind) {
  const catalogPath = normalizePacksPath(packsPath, 'packsPath');
  if (kind.kind === 'github') {
    for (const segment of catalogPath.split('/')) checkPortableSegment(segment, catalogPath);
  }
  return catalogPath;
}

/**
 * Classify the source and check its refs and folder before anything is created
 * or requested. A built-in read selects a catalog folder, `packs` when it names
 * none. A custom location is the folder it names below the repository root, or
 * that root itself, and must name a remote: a spelling Git would read as a
 * local path is refused rather than cloned.
 * @param {{ repository: unknown, ref: unknown, signal: unknown, access: unknown, packsPath: unknown, custom: boolean, trackedRef?: unknown }} input
 */
function prepare({ repository, ref, signal, access, packsPath, custom, trackedRef }) {
  const kind = classifyRemote(repository);
  if (custom && kind.kind === 'path') throw new Error(LOCAL_PATH_ADDRESS);
  const checkRef = kind.kind === 'github' ? checkGitHubRef : checkGitRef;
  checkRef(ref);
  if (trackedRef !== undefined) checkRef(trackedRef);
  const folder = custom && (packsPath === undefined || packsPath === null)
    ? null
    : checkCatalogPath(packsPath === undefined ? DEFAULT_PACKS_PATH : packsPath, kind);
  return {
    kind,
    signal: checkSignal(signal),
    access: checkAccess(access),
    display: `${repository} @ ${ref}`,
    folder,
  };
}

/**
 * The selected folder in a whole clone, resolved with the shared path-safety
 * checks: a symbolic link or a non-directory on the way to it is refused, never
 * followed out of the checkout. A custom location without a folder is the
 * checkout itself.
 * @param {string} checkout
 * @param {string | null} folder
 * @param {string} display
 */
function cloneLocation(checkout, folder, display) {
  if (folder === null) return checkout;
  const location = resolvePackCatalog(checkout, folder);
  if (!isDirectory(location)) throw new ReportedError(`no pack catalog found in ${display} at ${folder}`);
  return location;
}

/**
 * A custom location that holds its own `pack.md` is one pack. Anything else,
 * and every built-in catalog, is a folder of direct pack folders.
 * @param {string} directory
 * @param {boolean} custom
 * @returns {Layout}
 */
function layoutOf(directory, custom) {
  return custom && fs.existsSync(path.join(directory, 'pack.md')) ? 'pack' : 'catalog';
}

/**
 * The source a read records. `requested_ref` is the ref the record tracks:
 * `trackedRef` when a caller pinned the read itself to another, such as a
 * commit it previewed. A custom location also carries its marker and, unless it
 * is the repository root, its folder.
 * @param {{ repository: string, ref: string, trackedRef?: string, resolvedCommit: string, custom: boolean, folder: string | null }} read
 * @returns {RemoteSourceIdentity}
 */
function remoteIdentity({ repository, ref, trackedRef, resolvedCommit, custom, folder }) {
  /** @type {RemoteSourceIdentity} */
  const identity = { type: 'remote', repository, requested_ref: trackedRef ?? ref, resolved_commit: resolvedCommit };
  if (!custom) return identity;
  return folder === null ? { ...identity, custom: true } : { ...identity, custom: true, folder };
}

/* ------------------------------------------------------------------- API */

/**
 * Read a custom source that is not an existing local folder as the remote it
 * names. A GitHub folder URL is read first, by the shared location parser, so
 * it is never handed to the classifier as a repository to clone: it names its
 * repository, ref and folder. Any other address names its repository alone,
 * judged as every remote source is. Null means Git would read the spelling as
 * a local path, which the caller reports as a missing folder rather than
 * guessing at a remote. Nothing is created, requested or run.
 * @param {string} location
 * @returns {{ repository: string, ref: string | null, folder: string | null } | null}
 * @throws {Error} for an address that cannot be read, without repeating it
 */
export function readCustomRemote(location) {
  const folderUrl = readGitHubFolderUrl(location);
  if (folderUrl && 'code' in folderUrl) throw new Error(folderUrl.message);
  if (folderUrl) return { repository: folderUrl.repository, ref: folderUrl.ref, folder: folderUrl.folder };
  return classifyRemote(location).kind === 'path' ? null : { repository: location, ref: null, folder: null };
}

/**
 * Acquire a remote source's catalog. A built-in read (the default) selects the
 * folder at `packsPath` beneath the repository root, `packs` when omitted;
 * Compose passes the folder it selected. A `custom` read is the location as
 * given: the folder at `packsPath`, or the repository root itself when there is
 * none, holding one pack (`layout: 'pack'`, its own `pack.md`) or direct pack
 * folders (`layout: 'catalog'`); its record is marked custom.
 *
 * At one commit, `catalogDir` holds the location's direct manifests (GitHub) or
 * is the location in a whole clone (other hosts). `sourceRoot` is the root that
 * folder lies beneath: the GitHub acquisition's temporary root, which mirrors the
 * folder's path, or the clone's checkout. The caller must await `dispose()`
 * after reading it. Explicit `access` reaches only GitHub's API requests;
 * another host's clone never receives it.
 * @param {{ repository: string, ref: string, packsPath?: string | null, custom?: boolean, signal?: AbortSignal, access?: GitHubAccess | null }} input
 * @returns {Promise<{ catalogDir: string, sourceRoot: string, layout: Layout, sourceIdentity: RemoteSourceIdentity, dispose: () => Promise<void> }>}
 */
export async function acquireRemoteCatalog({ repository, ref, packsPath, custom = false, signal, access }) {
  const { kind, signal: callerSignal, access: github, display, folder } = prepare({ repository, ref, signal, access, packsPath, custom });
  const acquired = await acquireInOwnedRoot(display, github !== null, async (root) => {
    if (kind.kind === 'github') {
      return withGitHubOperation(kind, repository, display, CATALOG_LIMITS, callerSignal, github,
        (context) => readGitHubCatalog(context, ref, folder, root, custom));
    }
    const { checkout, resolvedCommit } = cloneWithGit(repository, ref, root, callerSignal);
    const catalogDir = cloneLocation(checkout, folder, display);
    return { catalogDir, sourceRoot: checkout, resolvedCommit, layout: layoutOf(catalogDir, custom) };
  });
  return {
    catalogDir: acquired.catalogDir,
    sourceRoot: acquired.sourceRoot,
    layout: acquired.layout,
    sourceIdentity: remoteIdentity({ repository, ref, resolvedCommit: acquired.resolvedCommit, custom, folder }),
    dispose: acquired.dispose,
  };
}

/**
 * Acquire one pack. A built-in read takes it from the catalog at `packsPath`
 * (`packs` when omitted; Compose passes the folder it selected). A `custom`
 * read takes it from the location as given (see `acquireRemoteCatalog`): a
 * location that holds its own `pack.md` is that one pack (`layout: 'pack'`),
 * whose declared name the caller checks, and otherwise the pack is the
 * location's direct folder `name`. `packDir` holds the pack's complete subtree
 * at one commit (GitHub) or lies in a whole clone (other hosts). A missing
 * location and a missing pack are reported apart, each with the source and
 * folder searched. `trackedRef` is the ref the record tracks when `ref` pins the
 * read to another. The caller must await `dispose()` after reading it. Explicit
 * `access` reaches only GitHub's API requests; another host's clone never
 * receives it.
 * @param {{ repository: string, ref: string, name: string, packsPath?: string | null, custom?: boolean, trackedRef?: string, signal?: AbortSignal, access?: GitHubAccess | null }} input
 * @returns {Promise<{ packDir: string, layout: Layout, sourceIdentity: RemoteSourceIdentity, dispose: () => Promise<void> }>}
 */
export async function acquireRemotePack({ repository, ref, name, packsPath, custom = false, trackedRef, signal, access }) {
  if (typeof name !== 'string' || !PACK_NAME_RE.test(name)) throw new Error('A pack name must be a valid pack identifier.');
  const { kind, signal: callerSignal, access: github, display, folder } = prepare({
    repository, ref, signal, access, packsPath, custom, trackedRef,
  });
  // A GitHub pack is written under its own name, which discovery also requires to be portable.
  if (kind.kind === 'github') checkPortableSegment(name, name);
  const acquired = await acquireInOwnedRoot(display, github !== null, async (root) => {
    if (kind.kind === 'github') {
      return withGitHubOperation(kind, repository, display, PACK_LIMITS, callerSignal, github,
        (context) => readGitHubPack(context, ref, name, folder, root, custom));
    }
    const { checkout, resolvedCommit } = cloneWithGit(repository, ref, root, callerSignal);
    const location = cloneLocation(checkout, folder, display);
    /** @type {Layout} */
    const layout = layoutOf(location, custom);
    if (layout === 'pack') return { packDir: location, resolvedCommit, layout };
    const packDir = path.join(location, name);
    if (!isDirectory(packDir) || !fs.existsSync(path.join(packDir, 'pack.md'))) {
      throw new ReportedError(`pack "${name}" not found in source ${placeOf(display, folder)}`);
    }
    return { packDir, resolvedCommit, layout };
  });
  return {
    packDir: acquired.packDir,
    layout: acquired.layout,
    sourceIdentity: remoteIdentity({ repository, ref, trackedRef, resolvedCommit: acquired.resolvedCommit, custom, folder }),
    dispose: acquired.dispose,
  };
}
