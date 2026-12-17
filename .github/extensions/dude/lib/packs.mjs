// @ts-check
/**
 * Private Canvas pack-read boundary. Compose owns parsing and source resolution;
 * this adapter owns read lifetime, safe paths and the joined snapshot's preimage.
 *
 * Every catalog read runs in a short-lived helper process (catalog-reader.mjs),
 * and there are three reads: the default catalog (the local library, else the
 * recorded upstream), a source being added, and an explicit discovery of the
 * default, of the recorded upstream too while a local library is the default,
 * and of each saved source. At most four helpers are ever active in this process,
 * and at most sixteen more wait for one. A helper's deadline follows from what it
 * reads: a folder, a public GitHub catalog, or another host's whole clone. Every
 * helper one operation starts, and every wait for a helper, also ends within that
 * operation's one acquisition window, so no Git runs on the Canvas thread and no
 * read outlives its bounds.
 *
 * Source identity of a saved local folder needs its real path, and a path on an
 * unreachable share can block a synchronous call for as long as the OS waits. So
 * the Canvas thread never resolves one: a helper per folder does, behind the
 * folder deadline. A folder that does not answer costs only its own slot, and an
 * operation that does not need it does not wait for it:
 *
 * - a pack action or a removal that names a source by key describes every saved
 *   folder at once and stops at the first answer that carries the key, which
 *   stops the others;
 * - adding a repository never looks at a saved folder, because a repository can
 *   only repeat another repository;
 * - only an operation that must know every folder (the source rows, a refresh
 *   whose recorded source may be a folder, a discovery) waits for all of them,
 *   each for at most its own deadline.
 *
 * A folder that did not answer keeps the key the shared module gives any folder
 * it cannot resolve, the one from its spelling, so its saved entry stays
 * addressable and removable.
 *
 * A pack action (`runPackAction`) runs one Compose preview or apply in a child of
 * its own (pack-action.mjs), launched as a reader is, outside the reader slots.
 *
 * GitHub access. Every read is anonymous unless its caller passes explicit
 * `github` access for that one operation. Only a child whose read this module
 * classifies as a GitHub acquisition receives it, in the one start message every
 * child is sent over its private IPC channel once it is launched (see
 * catalog-reader.mjs); a folder, another host, a validation or a removal gets a
 * start message without it. It is never put in a child's environment, arguments,
 * request, files or answer, nor in a source, a binding or a result. A child that
 * is already being stopped is sent no start, so a cancelled operation hands its
 * access to no further child. A read GitHub refused is reported with the closed
 * reason `rate_limited` or `credential_rejected`, which the caller that owns the
 * access acts on; nothing here retries it. `readPacks` also tells its caller of
 * each GitHub reader's `credential_rejected` as that reader answers, before its
 * slot can admit another reader.
 *
 * A caller may also pass `forgotten`, its signal that aborts once it forgets
 * that access, as Canvas does when GitHub rejects it. Only what is given the
 * access joins that signal to the operation's, and it stops through the same
 * ownership as a cancellation: a GitHub reader still waiting for its slot leaves
 * the queue and never starts, a running one has its whole tree stopped, and a
 * pack action child is stopped until its write gate said go. A running child
 * given the access is first sent a release message, so that it releases its own
 * copy and starts no further request with it while it is stopped; a request
 * already on its way may finish. It is sent one too when the operation's own
 * cancellation stops it, as Canvas's sign-out and session end do. While the
 * operation itself goes on, each of them answers `credential_rejected`, and so
 * does a GitHub child given access its owner released before it started, which
 * reads nothing rather than read anonymously. Folder reads and the rest of the
 * operation go on. A caller that means to end the whole operation, as Canvas
 * does on sign-out, cancels the operation's own signal, and only that
 * propagates. A stop whose cleanup cannot be confirmed is reported as such, and
 * keeps its root and slot (see `runReader`).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import childProcess from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { cmdStatus, readManifestSource } from '../../../skills/dude-compose/compose.mjs';
import { GitHubAccess } from '../../../skills/dude-engine/lib/github-content.mjs';
import {
  MAX_ADDED_SOURCES,
  PACK_SOURCES_PATH,
  PackSourceError,
  describeBuiltinSources,
  describePackSources,
  matchesRecordedSource,
  readBuiltinCatalog,
  readPackSources,
  serializePackSourcesDocument,
  validateNewSource,
  writePackSources,
} from '../../../skills/dude-engine/lib/pack-sources.mjs';
import { resolveMutationPath, WORKSPACE_PATHS } from '../../../skills/dude-engine/lib/workspace-paths.mjs';
import { CANDIDATE_DOCUMENT, CATALOG_GIT_HOME_ENV, CATALOG_REQUEST_ENV, CATALOG_STOP_MARKER, readDocument } from './catalog-reader.mjs';
import { PACK_ACTION_REQUEST_ENV } from './pack-action.mjs';

// How long one reader may run before it is stopped, by what it reads, counted
// from its slot's admission rather than its launch. Each budget follows from the
// validated source and the operation, never from a caller: a folder is
// described, validated or read within the local bound, and a public GitHub
// catalog within Compose's own 30-second catalog acquisition. Another host's
// whole clone gets 55 seconds, five fewer than Compose's own 60-second Git
// deadline, which starts later still, once the reader runs. So this process
// stops the reader's whole tree, within its two-second stop window, before
// Compose's deadline can stop only Git's launcher, which on Windows leaves the
// real Git running outside that tree. Never return a truncated catalog: one
// reader process carries the complete result, with O(record bytes) memory
// rather than per-row reads or a retained catalog cache.
const READER_BUDGET_MS = Object.freeze({ local: 5_000, github: 30_000, git: 55_000 });
// Every reader one operation starts, and every wait for a reader slot, ends
// within this one absolute window from the operation's start.
const ACQUISITION_WINDOW_MS = 60_000;
// A timed-out or cancelled reader has this long to confirm that its whole
// process tree stopped before its read reports unconfirmed cleanup.
export const STOP_CONFIRM_MS = 2_000;
// No more helpers than this are active at once, across every read in this process.
const MAX_READERS = 4;
// No more reads than this wait for a slot, across every read in this process. A
// further one is refused at once and never launches.
const MAX_WAITING_READERS = 16;
// A reader's own root, which holds any clone Compose makes, is observed while it
// runs, and a read whose root is seen at this size or entry count is stopped.
// Checks are asynchronous, skip the links they see in a listing, start every
// 250 ms and never overlap, so writes can overshoot between checks. They are a
// best-effort observation, not a quota or a race-proof boundary.
const ROOT_LIMITS = Object.freeze({ bytes: 1_073_741_824, entries: 65_536, intervalMs: 250 });
// Each read runs this module in its own helper process.
const READER = fileURLToPath(new URL('./catalog-reader.mjs', import.meta.url));
// Each pack action runs this module in its own child process.
const PACK_ACTION = fileURLToPath(new URL('./pack-action.mjs', import.meta.url));
// A pack action child has this long to reach its write gate, or to answer its
// preview: above Compose's own 120-second bound for one selected GitHub pack.
// A Canvas update preparation allows the same window for each pack it prepares.
export const PACK_ACTION_DEADLINE_MS = 130_000;
const CATALOG_FAILURES = Object.freeze({
  catalog_timeout: 'The catalog read timed out. Reload to try a fresh read.',
  catalog_cleanup_failed: 'The catalog reader could not confirm process cleanup.',
  catalog_busy: 'Too many catalog reads were waiting, so this one did not start. Reload to try a fresh read.',
  catalog_too_large: 'The source grew past 1 GiB or 65,536 files and folders while it was read, so the read was stopped.',
  credential_rejected: 'GitHub rejected the sign-in this read was given, so the source was not read. Reload to try a fresh read.',
});
// Compose's own test of a URL-shaped location, which the shared checks treat as a
// public repository and never resolve as a folder. A location that does not match
// is a folder path, which only a helper may resolve.
const URL_SCHEME_RE = /^[A-Za-z][A-Za-z0-9+.-]+:/;

/** @typedef {import('../../../skills/dude-engine/lib/pack-sources.mjs').PackSource} PackSource */
/** @typedef {import('../../../skills/dude-engine/lib/pack-sources.mjs').DescribedSource} DescribedSource */
/** What a reader reads, which alone decides its budget. @typedef {keyof typeof READER_BUDGET_MS} ReaderPurpose */
/** @typedef {{ type: 'remote', repository: string, ref: string, folder?: string } | { type: 'local', location: string }} BoundSource */
/** The closed value a pack action binds for a source the project added. @typedef {{ key: string, sourcesRevision: string, source: BoundSource }} CatalogSource */
/** @typedef {{ status: 'read' | 'unavailable', reason: string | null, message: string | null,
 *   result: { packs: any[], enabled_packs: string[], origin: string } | null }} SourceRead */
/**
 * One saved entry, as far as this read could describe it. `source` carries the
 * derived identity and key. A local folder that did not answer is described by
 * its spelling instead (`root` null) and carries the reason in `problem`, so it
 * still has a key. `described` is false for an entry this read deliberately left
 * alone, which has no `source`.
 * @typedef {object} SavedSource
 * @property {number} index
 * @property {PackSource} entry
 * @property {boolean} described
 * @property {DescribedSource | null} source
 * @property {{ reason: string, message: string } | null} problem
 * @property {SourceRead | null} read
 */

/** @param {string | Buffer} bytes */
function identity(bytes) {
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
}

/** @param {string} root */
function readRootIdentity(root) {
  const rootStat = fs.lstatSync(root);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new Error('The workspace root must be a non-linked directory.');
  return identity(JSON.stringify([fs.realpathSync(root), rootStat.dev, rootStat.ino]));
}

/** @param {string} root @param {string} [rootIdentity] */
function profilePreimage(root, rootIdentity = readRootIdentity(root)) {
  const profile = resolveMutationPath(root, WORKSPACE_PATHS.PROFILE);
  let stat;
  try { stat = fs.lstatSync(profile); }
  catch (error) {
    if (error?.code === 'ENOENT') return { rootIdentity, profileRevision: 'absent', stamp: null };
    throw error;
  }
  if (!stat.isFile()) throw new Error('The installed profile must be a regular file.');
  return {
    rootIdentity,
    profileRevision: identity(fs.readFileSync(profile)),
    stamp: JSON.stringify([stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs]),
  };
}

/**
 * The saved sources file as one input to a revision: its raw-byte revision
 * (`absent` when missing), or, when it cannot be trusted, a stamp that still
 * changes whenever the file does. Whether it parses never decides this input, so
 * a pack action's token is bound to the document even while it is unreadable.
 * @param {string} root
 */
function sourcesInput(root) {
  const saved = readPackSources(root);
  if (saved.ok) return saved.revision;
  try {
    const stat = fs.lstatSync(resolveMutationPath(root, PACK_SOURCES_PATH));
    return `unreadable:${identity(JSON.stringify([stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs]))}`;
  } catch { return 'unreadable:unsafe'; }
}

/**
 * A file's exact bytes as one input to a revision: their SHA-256 (`absent` when
 * missing), or, when the file cannot be read as a regular file, a stamp that
 * still changes whenever it does. It never throws, so a revision stays bound to
 * the file even while it is unreadable.
 * @param {string} root
 * @param {string} relative
 */
function fileInput(root, relative) {
  let file;
  try { file = resolveMutationPath(root, relative); }
  catch { return 'unreadable:unsafe'; }
  try {
    const stat = fs.lstatSync(file);
    if (stat.isFile()) return identity(fs.readFileSync(file));
    return `unreadable:${identity(JSON.stringify([stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs]))}`;
  } catch (error) {
    return error?.code === 'ENOENT' ? 'absent' : 'unreadable:unsafe';
  }
}

/**
 * Local acquisition inputs, not an integrity claim about installed/source
 * bytes: the bundle manifest, which holds the catalog setting, the local library
 * at that setting's folder and the saved sources file, so a saved-source or
 * setting change is an input change for every read of a catalog. This
 * synchronous check never fetches or scans a catalog.
 * @param {string} root
 */
function catalogInputsRevision(root) {
  const inspect = absolute => {
    let stat;
    try { stat = fs.lstatSync(absolute); }
    catch (error) {
      if (error?.code === 'ENOENT') return null;
      throw error;
    }
    return { directory: stat.isDirectory(), file: stat.isFile(), realpath: fs.realpathSync(absolute),
      stamp: [stat.dev, stat.ino, stat.mtimeMs, stat.ctimeMs],
      revision: stat.isFile() ? identity(fs.readFileSync(absolute)) : null };
  };
  const manifest = inspect(resolveMutationPath(root, WORKSPACE_PATHS.BUNDLE_MANIFEST));
  if (manifest && !manifest.file) throw new Error('The bundle manifest must be a regular file.');
  // A setting that cannot be used names no folder; the manifest's bytes above still bind it.
  const { packsPath } = readBuiltinCatalog(root);
  const library = packsPath === null ? null : inspect(resolveMutationPath(root, packsPath));
  return identity(JSON.stringify([manifest, library, ['sources', sourcesInput(root)]]));
}

/** @param {string} reason */
function catalogFailure(reason) {
  return { ok: false, reason,
    error: /** @type {Record<string, string>} */ (CATALOG_FAILURES)[reason]
      ?? 'The catalog reader is unavailable. Reload to try a fresh read.' };
}

/**
 * An operation's explicit GitHub access as its GitHub readers and children are
 * given it: `github`; `forgotten`, the caller's signal that aborts once it
 * forgets that access, if it passed one; and `rejected`, told of a reader's
 * `credential_rejected` before that reader's slot can admit another one.
 * @typedef {{ github: GitHubAccess, forgotten: AbortSignal | null,
 *   rejected: ((github: GitHubAccess) => void) | null }} ReadAccess
 */

/**
 * An operation's explicit GitHub access, or null for an anonymous one.
 * @param {unknown} github
 * @param {unknown} [forgotten]
 * @param {((github: GitHubAccess) => void) | null} [rejected]
 * @returns {ReadAccess | null}
 */
function checkAccess(github, forgotten = null, rejected = null) {
  if (github === undefined || github === null) return null;
  if (!(github instanceof GitHubAccess)) throw new TypeError('github must be explicit GitHub access.');
  if (forgotten !== null && !(forgotten instanceof AbortSignal)) throw new TypeError('forgotten must be an abort signal.');
  return { github, forgotten, rejected };
}

/**
 * The only code that knows the Copilot CLI extension launch contract. The CLI
 * starts an extension as `<execPath> <bootstrap>`, with EXTENSION_PATH naming
 * the extension and COPILOT_EXTENSION_PARENT_PID naming the CLI. `<bootstrap>`
 * is the path of `<runtime>/preloads/extension_bootstrap.mjs`, or that file
 * name alone. The CLI's single executable runs a script only through that
 * bootstrap: for an argument with the bootstrap's file name, it runs the
 * bootstrap its runtime ships, whatever the argument's folder or the working
 * directory. So relaunch a helper `script` (the reader, or the pack action) the
 * same way, as this process's child, with the argument as the CLI spelled it.
 * Override both variables: otherwise the bootstrap imports the extension again,
 * or exits because its parent is not the CLI. Use a path only if it exists,
 * because under plain Node execPath runs that file. A bare name is never
 * checked: Node lists the script it runs by its full path, so a bare name comes
 * only from the CLI, which resolves it itself. Otherwise, under plain Node,
 * execPath runs the script directly.
 * @param {string} root
 * @param {string} script the helper module's absolute path
 * @returns {{ args: string[], env: Record<string, string> }}
 */
function readerLaunch(root, script) {
  const bootstrap = process.argv.find(arg => path.basename(arg) === 'extension_bootstrap.mjs');
  return bootstrap && (bootstrap === path.basename(bootstrap) || fs.existsSync(bootstrap))
    ? { args: [bootstrap, script, root],
      env: { EXTENSION_PATH: script, COPILOT_EXTENSION_PARENT_PID: String(process.pid) } }
    : { args: [script, root], env: {} };
}

/**
 * How to run `script` as a plain Node child whose own children are started
 * with `process.execPath` too, as the bundle upgrade engine starts its linter
 * and Compose. A helper relaunched through the CLI's single executable (see
 * `readerLaunch`) would give those children that executable, which runs no
 * script of theirs, so a child that the CLI's executable would relaunch through
 * its bootstrap is the `node` on PATH instead, which the bundle-maintenance
 * scripts require (docs/setup.md). Spawning that bare name searches PATH from
 * the spawn's environment, after the spawn's working directory on Windows. A
 * host that is Node itself, with or without a bootstrap, runs the script with
 * its own executable. No launch variable is set either way: the script imports
 * no CLI or SDK module.
 * @param {string} root
 * @param {string} script the helper module's absolute path
 * @returns {{ command: string, args: string[] }}
 */
export function nodeChildLaunch(root, script) {
  const relaunched = readerLaunch(root, script).args[0] !== script;
  const executable = path.basename(process.execPath).toLowerCase();
  const node = executable === 'node' || executable === 'node.exe';
  return { command: relaunched && !node ? 'node' : process.execPath, args: [script, root] };
}

/** An empty `credential.helper` in `GIT_CONFIG_PARAMETERS`' oldest format, which every Git reads. */
const CREDENTIAL_HELPER_RESET = "'credential.helper='";
/** In a reader's temporary root: the empty folder that is its Git's home (named to the reader by `CATALOG_GIT_HOME_ENV`), and the file that carries the user's own Git configuration. */
const READER_HOME = 'home';
const READER_GLOBAL_CONFIG = 'global.gitconfig';

/**
 * Where Git finds the user's own global configuration from their environment:
 * the XDG file, then `~/.gitconfig`, which is the order Git reads them in. Only
 * names are derived. No file is looked at, because a home on an unreachable
 * share could stall this thread. Without HOME, Git for Windows takes its home
 * from HOMEDRIVE and HOMEPATH, else USERPROFILE.
 * @param {Record<string, string | undefined>} environment
 * @returns {{ xdg: string | undefined, files: string[] }}
 */
function userGitConfiguration(environment) {
  const home = environment.HOME || (process.platform !== 'win32' ? undefined
    : environment.HOMEDRIVE && environment.HOMEPATH ? environment.HOMEDRIVE + environment.HOMEPATH : environment.USERPROFILE);
  const xdg = environment.XDG_CONFIG_HOME || (home ? path.join(home, '.config') : undefined);
  /** @type {string[]} */
  const files = [];
  if (xdg) files.push(path.join(xdg, 'git', 'config'));
  if (home) files.push(path.join(home, '.gitconfig'));
  return { xdg, files };
}

/**
 * Git settings for a reader, and only a reader. Git never prompts, no askpass
 * program runs, no credential helper answers, and libcurl finds no `.netrc`, so
 * a private repository fails visibly instead of being reached through whatever
 * the user's machine has signed in. They are environment variables of the child
 * (and of the child's own process, for its home) and files in its own temporary
 * root, so no Git configuration is changed.
 *
 * An empty `credential.helper` clears every helper configured before it, of any
 * URL scope, so what matters is that ours comes last. Git applies configuration
 * files first, then `GIT_CONFIG_COUNT` entries, then `GIT_CONFIG_PARAMETERS`,
 * which is what `git -c` and some hosts export. So the reset is appended to both
 * carriers, after the entries the user already exports, which are kept because
 * they also carry proxy and certificate settings. The `GIT_CONFIG_PARAMETERS`
 * form reads beside entries of either of its two formats, and is the only one a
 * Git older than 2.31, which ignores `GIT_CONFIG_COUNT`, understands.
 *
 * The other ways in need nothing more: an empty `GIT_ASKPASS` and `SSH_ASKPASS`
 * mean no askpass program, also against `core.askPass` from a file or either
 * carrier; `GIT_CONFIG_GLOBAL`, `GIT_CONFIG_SYSTEM` and `GIT_CONFIG_NOSYSTEM`
 * choose files that are read before both carriers, so the reset overrides any
 * helper in them, and they stay for the proxy, certificate and URL settings they
 * hold; `GIT_CONFIG_KEY_n` at or past the count is ignored by Git.
 *
 * libcurl reads `~/.netrc` itself, and on Windows `~/_netrc`, and sends the
 * login of a matching machine, or of `default`, to any host. No variable turns
 * that off; only another home does. That home cannot be set in the environment
 * the reader is launched with, though: the CLI's single executable and its
 * extension bootstrap start from that environment, and on Linux and macOS they
 * find their unpacked package under the home they start with, so every reader
 * would unpack the CLI again, and spend its read deadline doing so, before it
 * read anything. So the launch leaves HOME, USERPROFILE, HOMEDRIVE and HOMEPATH
 * exactly as this process has them (unset stays unset), and only names an empty
 * folder in the reader's root in `CATALOG_GIT_HOME_ENV`, which no loader reads.
 * The reader points those variables at that folder (HOMEDRIVE and HOMEPATH on
 * Windows only) in its own process environment, in the main block of
 * catalog-reader.mjs: after any bootstrap has loaded, never on import, and
 * before Compose can start Git. Compose starts Git without an environment of
 * its own, so its Git inherits that home, which holds no `.netrc`, `_netrc` or
 * `.gitconfig`. A reader that is not given a valid folder reads nothing. That
 * home would also hide the user's Git configuration, so it is carried by
 * `GIT_CONFIG_GLOBAL`, which stays in the launch environment: the user's own
 * value, else a file that includes their XDG file and then `~/.gitconfig`.
 * Naming `~/.gitconfig` alone would lose an XDG file, because Git reads no XDG
 * file once `GIT_CONFIG_GLOBAL` is set. `XDG_CONFIG_HOME` keeps the rest of that
 * folder (attributes and ignore) where it was.
 *
 * What remains, by design: a credential the user wrote into the Git configuration
 * that is carried, such as `http.extraHeader`, is still sent. A Git older than
 * 2.32 ignores `GIT_CONFIG_GLOBAL`, so there `~/.gitconfig` is not read, and a
 * source that needs its proxy, certificate or URL settings fails visibly; the XDG
 * file is still read. A `~/` path inside the carried configuration names the
 * empty home.
 * @param {Record<string, string | undefined>} environment
 * @param {string} temporary the reader's own temporary root
 * @returns {Promise<Record<string, string>>}
 */
async function readerGitEnvironment(environment, temporary) {
  const declared = Number(environment.GIT_CONFIG_COUNT);
  const count = Number.isSafeInteger(declared) && declared >= 0 && declared < 1_000 ? declared : 0;
  const inherited = (environment.GIT_CONFIG_PARAMETERS ?? '').trim();
  const home = path.join(temporary, READER_HOME);
  await fs.promises.mkdir(home);
  const user = userGitConfiguration(environment);
  /** @type {Record<string, string>} */
  const configuration = {};
  if (environment.GIT_CONFIG_GLOBAL === undefined && user.files.length) {
    configuration.GIT_CONFIG_GLOBAL = path.join(temporary, READER_GLOBAL_CONFIG);
    await fs.promises.writeFile(configuration.GIT_CONFIG_GLOBAL,
      `[include]\n${user.files.map(file => `\tpath = ${JSON.stringify(file)}\n`).join('')}`, { flag: 'wx' });
  }
  if (user.xdg) configuration.XDG_CONFIG_HOME = user.xdg;
  return {
    GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '', SSH_ASKPASS: '', GCM_INTERACTIVE: 'never',
    GIT_CONFIG_COUNT: String(count + 1),
    [`GIT_CONFIG_KEY_${count}`]: 'credential.helper',
    [`GIT_CONFIG_VALUE_${count}`]: '',
    GIT_CONFIG_PARAMETERS: inherited ? `${inherited} ${CREDENTIAL_HELPER_RESET}` : CREDENTIAL_HELPER_RESET,
    [CATALOG_GIT_HOME_ENV]: home,
    ...configuration,
  };
}

/**
 * Stop the reader's whole process tree, including the real Git behind a PATH
 * wrapper; a Canvas update child (upgrade-action.mjs) is stopped the same way.
 * `done(true)` confirms the stop only for a tree kill that reported no
 * failure. A stop that is never confirmed ends at the caller's stop window,
 * which reports it as unconfirmed. Only `runReader` may confirm a GitHub
 * reader's stop by that reader's own clean finish instead (see there).
 * @param {import('node:child_process').ChildProcess} child
 * @param {(stopped: boolean) => void} done
 */
export function stopTree(child, done) {
  if (process.platform === 'win32') {
    childProcess.execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'],
      { timeout: STOP_CONFIRM_MS, windowsHide: true }, error => {
        // An error means some process of the tree was not stopped, even if it
        // was only already exiting. Windows descendants can outlive the reader,
        // so the reader's exit alone never confirms this tree kill.
        if (error) child.kill('SIGKILL');
        done(!error);
      });
    return;
  }
  try {
    // The reader leads its own process group, so this reaches its descendants.
    process.kill(-Number(child.pid), 'SIGKILL');
    done(true);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error)?.code === 'ESRCH') done(true);
    else {
      child.kill('SIGKILL');
      done(false);
    }
  }
}

let activeReaders = 0;
/** @type {Array<{ grant: () => void }>} */
const waitingReaders = [];

function admitWaitingReaders() {
  while (activeReaders < MAX_READERS && waitingReaders.length) /** @type {{ grant: () => void }} */ (waitingReaders.shift()).grant();
}

/**
 * The end of a new operation's acquisition window, on the monotonic clock. Every
 * reader the operation starts, and every wait for a slot, ends by then.
 */
function acquisitionWindow() {
  return performance.now() + ACQUISITION_WINDOW_MS;
}

/**
 * The budget a reader of `source` runs under. A folder is local, a public GitHub
 * repository (the shared module's `github:` identity) is a GitHub catalog, and
 * any other repository address, including an upstream on another host, is a
 * whole clone. An upstream spelled as a path rather than an address names the
 * folder Compose reads in place, so it is local too. The reader finds out, behind
 * this budget, whether that path is a folder, because this thread never touches a
 * path that may lie on an unreachable share; a path that is not a folder, which
 * Compose would hand to Git, also gets the local budget. Only the source's
 * description decides it.
 * @param {DescribedSource} source
 * @returns {ReaderPurpose}
 */
function purposeOf(source) {
  if (source.type === 'local' || !namesRemote(source.repository)) return 'local';
  return source.identity.startsWith('github:') ? 'github' : 'git';
}

/**
 * Whether Git, and so Compose, reads `location` as a remote address rather than
 * a path: a `<scheme>://` URL, or an SSH address whose colon comes before any
 * slash and after more than one letter, since one letter is a Windows drive.
 * Compose's own test lives in its network module, which this process never loads.
 * @param {string} location
 */
function namesRemote(location) {
  if (/^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(location)) return true;
  const colon = location.indexOf(':');
  const slash = location.search(/[\\/]/);
  return colon > 0 && (slash < 0 || colon < slash) && !/^[A-Za-z]:/.test(location);
}

/**
 * What the default read reads: the workspace library, else the recorded
 * upstream. Without either it reads nothing remote.
 * @param {DescribedSource[]} builtins
 * @returns {ReaderPurpose}
 */
function defaultPurpose(builtins) {
  const source = builtins.find(builtin => builtin.builtin === 'local-library')
    ?? builtins.find(builtin => builtin.builtin === 'bundle-upstream');
  return source ? purposeOf(source) : 'local';
}

/**
 * The source Compose's default resolution reads one pack from: the workspace
 * library while it holds that pack, else the recorded upstream, else none. A
 * pack action that names no source gives its child GitHub access only when this
 * is a GitHub repository; how Cancel stops that child still follows
 * `defaultPurpose`.
 * @param {DescribedSource[]} builtins
 * @param {string} name
 * @returns {DescribedSource | null}
 */
function defaultPackSource(builtins, name) {
  const library = builtins.find(builtin => builtin.builtin === 'local-library');
  if (library?.root) {
    const pack = path.join(library.root, name);
    let held = false;
    try { held = fs.statSync(pack).isDirectory() && fs.existsSync(path.join(pack, 'pack.md')); }
    catch { /* as in Compose's own check, a pack it cannot stat is not there */ }
    if (held) return library;
  }
  return builtins.find(builtin => builtin.builtin === 'bundle-upstream') ?? null;
}

/**
 * The recorded upstream that a discovery also reads, as its own source: only
 * beside a local library, which stays the default. Elsewhere the upstream is the
 * default read itself, or there is none.
 * @param {DescribedSource[]} builtins
 * @returns {DescribedSource | null}
 */
function upstreamBesideLibrary(builtins) {
  return builtins.some(builtin => builtin.builtin === 'local-library')
    ? builtins.find(builtin => builtin.builtin === 'bundle-upstream') ?? null : null;
}

/**
 * One of at most four reader slots, in first-come order. A reader holds its slot
 * until its tree has stopped and its root is removed or kept, so the cap counts
 * live processes and their cleanup. At most sixteen reads wait: a further one is
 * refused at once as busy. A wait, or a start, that the operation's window has
 * run out on is a timeout. A read refused for either reason, or cancelled while
 * it waits, never starts a reader.
 * @param {AbortSignal} signal
 * @param {number} until the operation's window end
 * @returns {Promise<{ release: () => void } | { refused: 'catalog_busy' | 'catalog_timeout' }>}
 */
function acquireReaderSlot(signal, until) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(signal.reason); return; }
    const remaining = until - performance.now();
    if (remaining <= 0) { resolve({ refused: 'catalog_timeout' }); return; }
    const grant = () => {
      activeReaders += 1;
      let released = false;
      resolve({ release: () => {
        if (released) return;
        released = true;
        activeReaders -= 1;
        admitWaitingReaders();
      } });
    };
    if (activeReaders < MAX_READERS && !waitingReaders.length) { grant(); return; }
    if (waitingReaders.length >= MAX_WAITING_READERS) { resolve({ refused: 'catalog_busy' }); return; }
    const leave = () => {
      clearTimeout(expiry);
      signal.removeEventListener('abort', onAbort);
      const index = waitingReaders.indexOf(waiter);
      if (index >= 0) waitingReaders.splice(index, 1);
    };
    const waiter = { grant: () => { leave(); grant(); } };
    const onAbort = () => { leave(); reject(signal.reason); };
    const expiry = setTimeout(() => { leave(); resolve({ refused: 'catalog_timeout' }); }, remaining);
    signal.addEventListener('abort', onAbort, { once: true });
    waitingReaders.push(waiter);
  });
}

/**
 * Compose's remote resolver runs synchronous Git, which no thread can
 * interrupt. So every read runs the reader in its own short-lived process tree
 * with its own temporary root, and nothing outlives the read. Its deadline, its
 * root's observed bound or a cancellation stops the whole tree within a bounded
 * window. The root is removed only when nothing can still write into it. No
 * shell, arbitrary command, source override or installed-file write is admitted
 * here: the reader is told only a closed request, never a path, repository or ref.
 *
 * A stop that cannot be confirmed may leave a live process behind, and so may a
 * Git that Compose itself stopped but could not confirm stopped, so then its root
 * stays where it is and its slot stays taken for the life of this process. The
 * capacity is never released into more such processes, and nothing reclaims it.
 * @param {string} root
 * @param {AbortSignal} signal
 * @param {number} until the operation's window end
 * @param {ReaderPurpose} purpose what the reader reads, from its validated source
 * @param {Record<string, unknown> | null} [request] a closed request, or null for the default read
 * @param {((temporary: string) => Promise<void>) | null} [prepare] writes the reader's only input file into its own root
 * @param {ReadAccess | null} [access] the operation's access, which only a GitHub reader is given: that reader also
 *   stops, waiting or running, once `forgotten` aborts, and `rejected` is told of its `credential_rejected` before its
 *   slot can admit another reader
 * @returns {Promise<any>}
 */
async function acquireCatalog(root, signal, until, purpose, request = null, prepare = null, access = null) {
  signal.throwIfAborted();
  const given = purpose === 'github' ? access : null;
  // What stops this reader: the operation, and for a GitHub reader the end of its access too (see the module header).
  const stopping = given?.forgotten ? AbortSignal.any([signal, given.forgotten]) : signal;
  /** @type {Awaited<ReturnType<typeof acquireReaderSlot>>} */
  let slot;
  try { slot = await acquireReaderSlot(stopping, until); }
  catch (error) {
    // Only the operation's cancellation propagates; the end of the access, while it goes on, is this source's refusal.
    if (signal.aborted || !given?.forgotten?.aborted) throw error;
    return catalogFailure('credential_rejected');
  }
  if ('refused' in slot) return catalogFailure(slot.refused);
  let kept = false;
  try {
    const admitted = performance.now();
    // A slot granted as the window ends still starts no reader.
    if (until <= admitted) return catalogFailure('catalog_timeout');
    // The budget runs from this admission, so preparing and launching the reader
    // spend it too, and it never runs past the operation's window.
    const read = await runReader(root, signal, stopping, Math.min(admitted + READER_BUDGET_MS[purpose], until), request, prepare,
      given?.github ?? null, purpose);
    kept = read.kept;
    if (given && read.answer?.reason === 'credential_rejected') given.rejected?.(given.github);
    return read.answer;
  } finally {
    if (!kept) slot.release();
  }
}

/**
 * One source's reader, whose own failure stays its own. A reader that could not be
 * started or cleaned up is that source's unavailable read; only a cancellation,
 * which ends the whole read, propagates.
 * @param {string} root
 * @param {AbortSignal} signal
 * @param {number} until
 * @param {ReaderPurpose} purpose
 * @param {Record<string, unknown> | null} [request]
 * @param {((temporary: string) => Promise<void>) | null} [prepare]
 * @param {ReadAccess | null} [access]
 * @returns {Promise<any>}
 */
async function acquireContained(root, signal, until, purpose, request = null, prepare = null, access = null) {
  try { return await acquireCatalog(root, signal, until, purpose, request, prepare, access); }
  catch {
    signal.throwIfAborted();
    return { ok: false, reason: 'catalog_unavailable', error: 'The catalog acquisition or its cleanup failed. Reload to try a fresh read.' };
  }
}

/**
 * Await every reader before the first failure is rethrown. A cancelled discovery
 * therefore settles only after each reader it started has stopped its tree and
 * settled its root, so a close or a later read never races a sibling's cleanup.
 * @template T
 * @param {Array<Promise<T> | T>} promises
 * @returns {Promise<T[]>}
 */
async function settleAll(promises) {
  const results = await Promise.allSettled(promises);
  const failed = results.find(result => result.status === 'rejected');
  if (failed) throw /** @type {PromiseRejectedResult} */ (failed).reason;
  return results.map(result => /** @type {PromiseFulfilledResult<T>} */ (result).value);
}

/**
 * Whether a reader's own root has reached its observed bound. Every entry
 * counts, whatever its type, and a folder's entries are counted before any of
 * its files is sized. The walk enters only entries its listing reports as
 * folders and sizes files by `lstat`, so each link it sees counts as one entry
 * and is skipped. This is a best-effort observation, not a race-proof boundary.
 * The walk stops as soon as either bound is reached.
 * @param {string} directory
 */
async function rootReachedLimits(directory) {
  let entries = 0, bytes = 0;
  const pending = [directory];
  while (pending.length) {
    const folder = /** @type {string} */ (pending.pop());
    /** @type {import('node:fs').Dirent[]} */
    let listed;
    try { listed = await fs.promises.readdir(folder, { withFileTypes: true }); }
    catch { continue; }
    entries += listed.length;
    if (entries >= ROOT_LIMITS.entries) return true;
    for (const entry of listed) {
      const absolute = path.join(folder, entry.name);
      if (entry.isDirectory()) pending.push(absolute);
      else if (entry.isFile()) {
        try { bytes += (await fs.promises.lstat(absolute)).size; }
        catch { continue; }
        if (bytes >= ROOT_LIMITS.bytes) return true;
      }
    }
  }
  return false;
}

/**
 * Run one reader to its answer, or stop its tree at `deadlineAt`, at its root's
 * observed bound or when `stopping` aborts. `kept` is true when that stop could
 * not be confirmed, or when the reader answered that Compose kept its material
 * because a Git it stopped could not be confirmed stopped: that Git may run
 * outside the tree this process stops, so even a confirmed tree stop does not
 * cover it. The root is then left in place, the caller keeps its slot, and the
 * read reports that cleanup, whatever stopped it. Once launched, the reader
 * is sent its start message, with `github`'s token when it has one, unless it is
 * already being stopped. A stop that `stopping` asked for is the operation's
 * cancellation, or, while `signal` goes on, the end of the reader's access, which
 * answers `credential_rejected` (see the module header). So does a reader given
 * `github` after its owner released it, which is not launched and reads nothing
 * rather than read anonymously.
 *
 * A reader given `github` is sent the release message (see `awaitStart` in
 * catalog-reader.mjs) once `stopping` aborts, by the end of its access or by the
 * operation's cancellation, without waiting for any answer: before the tree kill
 * that abort starts, or while a stop for another reason, such as its deadline,
 * is still under way. So no request it starts from then on carries the access
 * while a kill takes its time.
 *
 * A stop is confirmed by a tree kill that reported no failure. A GitHub reader's
 * stop is also confirmed by its own clean finish, which the tree kill of a
 * process that already exited reports as a failure: the reader delivered a
 * settled answer and then exited by itself, with code 0 and no signal, and no
 * process error. A GitHub reader starts no process of its own, because Compose
 * reads a GitHub source over HTTPS and never runs Git for it
 * (`acquireRemoteCatalog` in pack-acquisition.mjs), so nothing of its tree can
 * outlive it. Any other reader may leave a descendant that does, so only its
 * tree kill confirms its stop. Either proof still needs the stop marker written
 * and no material that Compose kept.
 * @param {string} root
 * @param {AbortSignal} signal the operation's
 * @param {AbortSignal} stopping what stops the reader: `signal`, joined for a GitHub reader with the end of its access
 * @param {number} deadlineAt when the reader is stopped, on the monotonic clock
 * @param {Record<string, unknown> | null} request
 * @param {((temporary: string) => Promise<void>) | null} prepare
 * @param {GitHubAccess | null} github the access a GitHub reader is given, else null
 * @param {ReaderPurpose} purpose what the reader reads, which decides whether its own clean finish confirms its stop
 * @returns {Promise<{ answer: any, kept: boolean }>}
 */
async function runReader(root, signal, stopping, deadlineAt, request, prepare, github, purpose) {
  signal.throwIfAborted();
  const temporary = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'dude-canvas-packs-'));
  // Compose's temporary checkout belongs to this acquisition only.
  // A process that was just stopped can hold a file in its checkout for a moment longer, so a locked
  // entry is retried briefly before the removal is reported as failed.
  const remove = () => fs.promises.rm(temporary, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  /** @param {string} reason */
  const unstarted = async reason => {
    await remove();
    return { answer: catalogFailure(reason), kept: false };
  };
  // Why `stopping` ended the read, judged once the stop is done.
  const stoppedFor = () => (signal.aborted ? 'catalog_cancelled' : 'credential_rejected');
  if (stopping.aborted) return unstarted(stoppedFor());
  if (prepare) {
    try { await prepare(temporary); }
    catch { return unstarted('catalog_unavailable'); }
  }
  const launch = readerLaunch(root, READER);
  /** @type {Record<string, string>} */
  let git;
  try { git = await readerGitEnvironment(process.env, temporary); }
  catch { return unstarted('catalog_unavailable'); }
  // Nothing is awaited from here to the start message. Access released while
  // the read goes on was rejected by GitHub (see the module header).
  if (github && github.token === null && !signal.aborted) return unstarted('credential_rejected');
  /** @type {import('node:child_process').ChildProcess} */
  let child;
  try {
    child = childProcess.spawn(process.execPath, launch.args, {
      // Compose resolves a relative configured source against its cwd.
      cwd: root, windowsHide: true,
      // On POSIX this is an owned process group, not a background service:
      // it remains referenced and is killed and reaped on deadline or close.
      detached: process.platform !== 'win32',
      // stdout carries the extension's JSON-RPC; the reader reports over IPC.
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      // The home variables stay as this process has them, for the CLI's own loader
      // and bootstrap; the reader moves its Git's home itself (see readerGitEnvironment).
      env: { ...process.env, ...launch.env, TMPDIR: temporary, TMP: temporary, TEMP: temporary,
        ...git,
        ...(request ? { [CATALOG_REQUEST_ENV]: JSON.stringify(request) } : {}) },
    });
  } catch { return unstarted('catalog_unavailable'); }
  /** @type {{ reason: string | null, result?: any }} */
  const outcome = await new Promise(resolve => {
    /** @type {any} */
    let message = null;
    /** @type {string | null} */
    let trigger = null;
    /** @type {boolean | null} */
    let stopped = null;
    let failed = false, closed = false, settled = false;
    let held = false;
    /** How the reader exited, once it closed. @type {{ code: number | null, signal: NodeJS.Signals | null } | null} */
    let exit = null;
    /** @type {NodeJS.Timeout | undefined} */
    let stopWindow;
    // The one observation of the root in flight, if any.
    let observing = false;
    /** @param {{ reason: string | null, result?: any }} value */
    const settle = value => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      clearTimeout(stopWindow);
      clearInterval(observer);
      stopping.removeEventListener('abort', cancel);
      resolve(value);
    };
    // The reader's answer that Compose kept its material (see catalog-reader.mjs).
    const keptByCompose = () => message?.kept === true;
    // A GitHub reader's own clean finish, which confirms its stop as a clean tree kill does (see above).
    const finishedClean = () => purpose === 'github' && exit?.code === 0 && exit.signal === null && !failed
      && message !== null && typeof message === 'object' && typeof message.ok === 'boolean';
    // How a stop ends once the reader closed: with its trigger only when the stop is confirmed (see above).
    const stopReason = () => ((stopped || finishedClean()) && !held && !keptByCompose() ? trigger : 'catalog_cleanup_failed');
    // After a trigger, the read ends once the reader closed and its kill reported, or when its stop window ends.
    const confirm = () => {
      if (closed && stopped !== null) settle({ reason: stopReason() });
    };
    /** @param {string} reason */
    const stop = reason => {
      if (trigger || closed || settled) return;
      trigger = reason;
      clearInterval(observer);
      // Finish the gate write before a kill can release the reader's current
      // Git call into Compose's fallback. If it fails, still stop, but retain
      // this root: even a successful kill cannot confirm the ungated stop.
      try { fs.writeFileSync(path.join(temporary, CATALOG_STOP_MARKER), ''); }
      catch { held = true; }
      stopWindow = setTimeout(() => {
        // A clean finish confirms the stop whatever the kill, still under way, goes on to report.
        if (finishedClean()) return settle({ reason: stopReason() });
        // The last resort for a reader that outlived its tree stop.
        child.kill('SIGKILL');
        settle({ reason: 'catalog_cleanup_failed' });
      }, STOP_CONFIRM_MS);
      stopTree(child, result => { stopped = result; confirm(); });
    };
    const cancel = () => {
      // A GitHub reader given access releases its own copy, whether its access or its whole read ended, and even
      // while a stop for another reason runs: until its tree is gone, it could still start a request.
      if (github) child.send({ type: 'release' }, () => {});
      stop('catalog_cancelled');
    };
    const deadline = setTimeout(() => stop('catalog_timeout'), Math.max(0, deadlineAt - performance.now()));
    // A whole clone is repository-sized. Observe the root it lands in, one walk at
    // a time, off this thread's synchronous path, and stop the tree past the bound.
    const observer = setInterval(() => {
      if (observing || trigger || closed || settled) return;
      observing = true;
      rootReachedLimits(temporary).then(reached => { if (reached) stop('catalog_too_large'); }, () => {})
        .finally(() => { observing = false; });
    }, ROOT_LIMITS.intervalMs);
    stopping.addEventListener('abort', cancel, { once: true });
    child.once('message', value => { message = value; });
    child.on('error', () => {
      failed = true;
      // The reader never started, so no tree exists to stop.
      if (child.pid === undefined) settle({ reason: 'catalog_unavailable' });
    });
    child.once('close', (code, killedBy) => {
      closed = true;
      exit = { code, signal: killedBy };
      if (trigger) return confirm();
      if (keptByCompose()) return settle({ reason: 'catalog_cleanup_failed' });
      settle(!failed && code === 0 && message && typeof message.ok === 'boolean'
        ? { reason: null, result: message } : { reason: 'catalog_unavailable' });
    });
    if (stopping.aborted) cancel();
    // The reader reads nothing before this. A send that fails means a reader that
    // is gone, and its close settles this read.
    if (!trigger) child.send({ type: 'start', token: github ? github.token : null }, () => {});
  });
  // An unconfirmed stop, or Compose's kept material, may leave a live process
  // writing into the root, so leave the root rather than race it.
  if (outcome.reason === 'catalog_cleanup_failed') return { answer: catalogFailure(outcome.reason), kept: true };
  await remove();
  const reason = outcome.reason === 'catalog_cancelled' ? stoppedFor() : outcome.reason;
  return { answer: reason ? catalogFailure(reason) : outcome.result, kept: false };
}

/** @param {string} state @param {string|null} [reason] @param {string|null} [message] */
function coverage(state, reason = null, message = null) {
  return { state, reason, message };
}

/* ------------------------------------------------------- saved and built-in sources */

/**
 * The two derived built-ins: the workspace library and the recorded upstream,
 * at the project's catalog folder (`catalog`, read from the bundle manifest when
 * omitted). They sit under the workspace root, so describing them never
 * resolves a saved local folder.
 * @param {string} root
 * @param {import('../../../skills/dude-engine/lib/pack-sources.mjs').BuiltinCatalog} [catalog]
 */
function readBuiltins(root, catalog = readBuiltinCatalog(root)) {
  /** @type {ReturnType<typeof readManifestSource>} */
  let upstream = null;
  try { upstream = readManifestSource(root); } catch { /* an unreadable manifest names no upstream */ }
  return describeBuiltinSources({ root, upstream, catalog });
}

/**
 * The saved document, the project's catalog setting and the two derived
 * built-ins. All are cheap and never resolve a saved local folder: the built-ins
 * sit under the workspace root, and parsing is only text.
 * @param {string} root
 */
function readConfiguration(root) {
  const catalog = readBuiltinCatalog(root);
  return { saved: readPackSources(root), builtins: readBuiltins(root, catalog), catalog };
}

/** @typedef {ReturnType<typeof readConfiguration>} Configuration */

/** @param {string} repository */
function repositoryName(repository) {
  const match = /^https:\/\/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/i.exec(repository);
  return match ? `${match[1]}/${match[2]}` : null;
}

/** @param {any} outcome the reader's answer for one catalog @returns {SourceRead} */
function normalizeRead(outcome) {
  if (outcome?.ok) return { status: 'read', reason: null, message: null, result: outcome.result };
  return { status: 'unavailable', reason: outcome?.reason || 'catalog_unavailable',
    message: outcome?.error || 'The catalog reader is unavailable. Reload to try a fresh read.', result: null };
}

/** Folders compare by real path, and case-insensitively on Windows, as the shared module does. @param {string} folder */
function folderIdentity(folder) {
  const resolved = path.resolve(folder);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/**
 * The key the shared module gives a saved local folder that cannot be resolved:
 * a hash of its spelling, resolved against the workspace, instead of its real
 * path. It is derived here because only a helper may resolve a folder, so a
 * folder that never answers must still be named. A folder that does resolve keeps
 * its real path's key, which is the same whenever the spelling is already that
 * real path. Pinned to `describePackSources` by a test.
 * @param {string} root @param {string} location
 */
export function unresolvedSourceKey(root, location) {
  return `src_${createHash('sha256').update(`local:${folderIdentity(path.resolve(root, location))}`).digest('hex').slice(0, 32)}`;
}

/**
 * A saved local folder described by its spelling alone, as the shared module
 * describes one it cannot resolve.
 * @param {string} root @param {{ type: 'local', location: string }} entry
 * @returns {DescribedSource}
 */
function unresolvedSource(root, entry) {
  return { ...entry, identity: `local:${folderIdentity(path.resolve(root, entry.location))}`,
    key: unresolvedSourceKey(root, entry.location), root: null };
}

/**
 * Describe one saved local folder in a helper that touches only that folder, and
 * with `list` read its catalog there too. A folder the helper could not answer
 * for, whether by deadline, stopped tree or failed launch, is described by its
 * spelling and carries the reason as its `problem`, so it keeps a key and its
 * row. A folder that answered without being readable is not a problem: it has a
 * real key and an unavailable catalog.
 * @param {string} root
 * @param {AbortSignal} signal
 * @param {number} until the operation's window end
 * @param {string} revision the saved document's revision the helper must find
 * @param {{ type: 'local', location: string }} entry
 * @param {number} index
 * @param {boolean} list
 * @returns {Promise<SavedSource>}
 */
async function describeFolder(root, signal, until, revision, entry, index, list) {
  const outcome = await acquireContained(root, signal, until, 'local', {
    op: 'source', index, key: null, revision, document: 'configured', list });
  /** @type {SavedSource} */
  const item = { index, entry, described: true, source: null, problem: null, read: null };
  if (outcome.source) {
    item.source = { ...entry, key: outcome.source.key, root: outcome.source.root, identity: `local:${outcome.source.key}` };
  } else {
    item.source = unresolvedSource(root, entry);
    item.problem = { reason: outcome.reason || 'catalog_unavailable',
      message: outcome.error || 'The saved folder could not be described.' };
  }
  if (list) item.read = normalizeRead(outcome);
  return item;
}

/**
 * Describe each saved source (its identity and key) and, with `list`, read its
 * catalog once. A remote entry is described from its text alone. A local one is
 * described, and read, by a helper that touches only that folder, so one that
 * does not answer costs only its own slot and deadline. Entries whose type is not
 * in `types` are left alone, and a read that needs only some types therefore
 * never waits for the others. A listed GitHub repository's reader is given
 * `access`, and no folder's ever is.
 * @param {string} root
 * @param {AbortSignal} signal
 * @param {number} until the operation's window end
 * @param {Configuration} configuration
 * @param {{ list: boolean, types?: Array<'remote' | 'local'>, access?: ReadAccess | null }} options
 * @returns {Promise<{ ok: true, items: SavedSource[] } | { ok: false, error: string }>}
 */
async function readSavedSources(root, signal, until, configuration, { list, types = ['remote', 'local'], access = null }) {
  const { saved, builtins } = configuration;
  if (!saved.ok) return { ok: false, error: saved.error };
  /** @type {string | null} */
  let invalid = null;
  const items = await settleAll(saved.sources.map(async (entry, index) => {
    if (!types.includes(entry.type)) return /** @type {SavedSource} */ ({ index, entry, described: false, source: null, problem: null, read: null });
    if (entry.type === 'local') return describeFolder(root, signal, until, saved.revision, entry, index, list);
    /** @type {SavedSource} */
    const item = { index, entry, described: true, source: null, problem: null, read: null };
    const described = describePackSources({ root, sources: [entry], builtins });
    if (!described.ok) { invalid ??= described.error; return item; }
    item.source = described.sources[0];
    if (list) {
      item.read = normalizeRead(await acquireContained(root, signal, until, purposeOf(item.source), {
        op: 'source', index, key: item.source.key, revision: saved.revision, document: 'configured', list: true }, null, access));
    }
    return item;
  }));
  if (invalid) return { ok: false, error: invalid };
  // Rows are selected by key, so two sources, or a source and a built-in, may not share one.
  const taken = new Set(builtins.map(builtin => builtin.key));
  for (const item of items) {
    if (!item.source) continue;
    if (taken.has(item.source.key)) {
      return { ok: false, error: `${path.posix.basename(PACK_SOURCES_PATH)} sources[${item.index}] repeats another source` };
    }
    taken.add(item.source.key);
  }
  return { ok: true, items };
}

/**
 * The saved entry that a request names by key. A repository's key follows from
 * its text. A folder's key follows from its real path, so every saved folder is
 * described by its own helper at once, and the first answer that carries the key
 * ends the search and stops the others: a folder that never answers delays only
 * a request that cannot be told apart from it. Only when no folder that did
 * answer has the key is a folder that did not answer considered, and it is
 * named by its spelling's key.
 *
 * A search that ends early does not check the folders it stopped against each
 * other. Two entries that name one folder would have the same key, and either is
 * then the one removed or read.
 * @param {string} root
 * @param {AbortSignal} signal
 * @param {number} until the operation's window end
 * @param {Configuration} configuration
 * @param {string} key
 * @returns {Promise<{ ok: true, item: SavedSource }
 *   | { ok: false, why: 'unreadable', error: string } | { ok: false, why: 'unanswered', reason: string }
 *   | { ok: false, why: 'changed' | 'unknown' }>}
 */
async function findSavedSource(root, signal, until, configuration, key) {
  const { saved } = configuration;
  if (!saved.ok) return { ok: false, why: 'unreadable', error: saved.error };
  const remote = await readSavedSources(root, signal, until, configuration, { list: false, types: ['remote'] });
  if (!remote.ok) return { ok: false, why: 'unreadable', error: remote.error };
  const repository = remote.items.find(item => item.source?.key === key);
  if (repository) return { ok: true, item: repository };
  const folders = saved.sources.flatMap((entry, index) => entry.type === 'local' ? [{ entry, index }] : []);
  if (!folders.length) return { ok: false, why: 'unknown' };
  const found = new AbortController();
  const searching = AbortSignal.any([signal, found.signal]);
  /** @type {SavedSource | null} */
  let match = null;
  /** @type {SavedSource[]} */
  const unanswered = [];
  await settleAll(folders.map(async ({ entry, index }) => {
    /** @type {SavedSource} */
    let item;
    try { item = await describeFolder(root, searching, until, saved.revision, entry, index, false); }
    catch (error) {
      // Only the search's own end is expected; a cancelled read is the caller's.
      if (found.signal.aborted && !signal.aborted) return;
      throw error;
    }
    if (match) return;
    if (item.problem) unanswered.push(item);
    else if (item.source?.key === key) { match = item; found.abort(); }
  }));
  signal.throwIfAborted();
  if (match) return { ok: true, item: match };
  // A reader that found the document changed or unreadable has news about the document, not about its folder.
  if (unanswered.some(item => item.problem?.reason === 'sources_changed')) return { ok: false, why: 'changed' };
  const unreadable = unanswered.find(item => item.problem?.reason === 'sources_unavailable');
  if (unreadable) return { ok: false, why: 'unreadable', error: unreadable.problem?.message ?? 'The saved sources could not be read.' };
  const named = unanswered.find(item => item.source?.key === key);
  if (named) return { ok: true, item: named };
  return unanswered.length
    ? { ok: false, why: 'unanswered', reason: unanswered[0].problem?.reason ?? 'catalog_unavailable' }
    : { ok: false, why: 'unknown' };
}

/** @param {string} left @param {string} right */
function sameFolder(left, right) {
  return folderIdentity(left) === folderIdentity(right);
}

/**
 * Does an installed record come from this source? Compose's own matcher decides:
 * an unmarked record comes only from a built-in source, and one marked custom
 * only from a saved source at its full location. A saved folder that no longer
 * resolves is still the source that a custom record's location names: it must
 * not turn into "no match" and fall back to another catalog.
 * @param {string} root @param {DescribedSource} source @param {any} recorded
 */
function usesSource(root, source, recorded) {
  if (matchesRecordedSource(source, recorded)) return true;
  return !source.builtin && source.type === 'local' && !source.root && recorded?.custom === true
    && recorded?.type === 'local' && typeof recorded.location === 'string' && path.isAbsolute(recorded.location)
    && sameFolder(recorded.location, path.resolve(root, source.location));
}

/** The closed value a pack action binds for a saved source. @param {SavedSource} item @param {string} revision @returns {CatalogSource} */
export function bindingFor(item, revision) {
  const source = /** @type {DescribedSource} */ (item.source);
  return { key: source.key, sourcesRevision: revision,
    source: source.type === 'remote'
      ? { type: 'remote', repository: source.repository, ref: source.ref, ...(source.folder === undefined ? {} : { folder: source.folder }) }
      : { type: 'local', location: /** @type {string} */ (source.root) } };
}

/**
 * The saved source an install names by its key. A source that is gone,
 * unreadable or unresolved is a refusal, never a quiet use of another catalog.
 * A refresh takes no saved source: Compose reads a pack marked custom from its
 * recorded location and an unmarked one from the built-ins (see `runPackAction`),
 * and it never takes a choice from the browser.
 * @param {string} root
 * @param {AbortSignal} signal
 * @param {number} until the operation's window end
 * @param {Configuration} configuration
 * @param {string} key
 * @returns {Promise<{ ok: true, selection: CatalogSource, item: SavedSource }
 *   | { ok: false, state: 'stale' | 'unavailable', reason: string, message: string }>}
 */
export async function chooseSource(root, signal, until, configuration, key) {
  const { saved, builtins } = configuration;
  /** @param {'stale' | 'unavailable'} state @param {string} reason @param {string} message */
  const refuse = (state, reason, message) => ({ ok: /** @type {const} */ (false), state, reason, message });
  if (!saved.ok) return refuse('unavailable', 'sources_unavailable', saved.error);
  if (builtins.some(builtin => builtin.key === key)) {
    return refuse('unavailable', 'source_not_added', 'Built-in sources are the default catalog and take no source selection.');
  }
  const search = await findSavedSource(root, signal, until, configuration, key);
  if (!search.ok) {
    if (search.why === 'unreadable') return refuse('unavailable', 'sources_unavailable', search.error);
    // A folder that did not answer might be the one this key names, so the key is not simply gone.
    return search.why === 'unanswered'
      ? refuse('unavailable', 'source_unavailable', 'A saved folder did not answer, so the selected source cannot be established.')
      : refuse('stale', 'source_changed', 'The selected source is no longer in the saved sources.');
  }
  const found = search.item;
  if (found.source?.type === 'local' && !found.source.root) {
    return refuse('unavailable', 'source_unavailable', 'The saved folder is not available.');
  }
  return { ok: true, selection: bindingFor(found, saved.revision), item: found };
}

/**
 * The key a saved source at a custom record's full location has, from its text
 * alone, as the shared module keys a folder it cannot resolve. A custom pack is
 * never the bundle's, so its refresh is third-party whether or not a saved
 * source still names that location, and naming it reads no folder.
 * @param {string} root
 * @param {any} recorded a source marked custom
 * @returns {string | null}
 */
function recordedKey(root, recorded) {
  if (recorded.type === 'local') return typeof recorded.location === 'string' ? unresolvedSourceKey(root, recorded.location) : null;
  const described = describePackSources({ root, builtins: [], sources: [{ type: 'remote', repository: recorded.repository,
    ref: recorded.requested_ref, ...(recorded.folder ? { folder: recorded.folder } : {}) }] });
  return described.ok ? described.sources[0].key : null;
}

/* -------------------------------------------------------------- the joined projection */

/**
 * @param {string} root
 * @param {Array<[string, any]>} installedEntries recorded installed packs, in profile order
 * @param {DescribedSource[]} candidates built-ins, then saved sources that could be described
 * @param {boolean} undecided true when a saved source that a custom record might match could not be established;
 *   an unmarked record comes only from a built-in source, so it never waits on one
 * @returns {Map<string, { provenance: 'source' | 'unlisted' | 'unknown', sourceKey: string | null }>}
 */
function matchInstalled(root, installedEntries, candidates, undecided) {
  return new Map(installedEntries.map(([name, record]) => {
    const match = candidates.find(source => usesSource(root, source, record.source));
    return [name, match ? { provenance: /** @type {const} */ ('source'), sourceKey: match.key }
      : { provenance: undecided && record.source?.custom === true ? /** @type {const} */ ('unknown') : /** @type {const} */ ('unlisted'),
        sourceKey: null }];
  }));
}

/**
 * The root README of each skill folder an installed pack records, read from the
 * installed files in recorded order.
 * @param {string} root @param {string[]} files the pack's recorded destinations
 */
function installedReadmes(root, files) {
  return files.flatMap(file => {
    const folder = /^\.github\/skills\/([^/]+)$/.exec(file)?.[1];
    const readme = folder ? readDocument(root, `${file}/README.md`, `${folder}/README.md`) : null;
    return readme ? [readme] : [];
  });
}

/**
 * Profile order first, then each read catalog's uninstalled packs in catalog
 * order. Installed membership is by name alone, so any installation of a name
 * leaves none of its Available rows, but same-named Available rows from different
 * sources stay separate, each with its own key. The one exception is a catalog's
 * `hidden` names: the recorded upstream, read beside a local library, lists no
 * Available row for a name that library listed in the same read, because the
 * library's copy is the one Compose installs. An installed row's description
 * comes from the source its record matches (unavailable when that source was not
 * read), whatever that catalog hides, and only an unmatched record uses the
 * default catalog by name.
 *
 * Each row's `documents` lists its Details in order: the pack's `pack.md`, then
 * each member skill folder's root `README.md`. A document is `{ path, text }`,
 * its text after any leading metadata header, or `{ path, tooLarge: true }` for
 * a file over 64 KiB, which is never read; an empty one is not listed. An
 * installed row's `pack.md` follows its description, so it is absent until a
 * catalog is read; its READMEs are read from its installed skill folders every
 * time. An Available row read from GitHub also has `fromGitHub: true`: GitHub
 * discovery downloads only `pack.md`, so its member READMEs are not read.
 * @param {{ root: string, installed: Record<string, any>,
 *   catalogs: Array<{ key: string | null, packs: any[], hidden?: Set<string> | null }>,
 *   defaultCatalog: any[] | null, matches: ReturnType<typeof matchInstalled> | null }} input
 */
function joinItems({ root, installed, catalogs, defaultCatalog, matches }) {
  const projected = matches !== null;
  const rows = Object.keys(installed).map(name => {
    const entry = installed[name];
    const match = matches?.get(name) ?? null;
    const pack = (match?.provenance === 'source'
      ? catalogs.find(catalog => catalog.key === match.sourceKey)?.packs
      : defaultCatalog)?.find(candidate => candidate.name === name);
    return { key: `pack:${name}`, name, installed: true, files: entry.files, source: entry.source,
      description: pack?.description ?? null, use_cases: pack?.use_cases ?? null,
      documents: [...(pack?.documents ?? []).filter(/** @param {any} document */ document => document.path === 'pack.md'),
        ...installedReadmes(root, entry.files)],
      ...(projected ? { sourceKey: match?.sourceKey ?? null, provenance: match?.provenance ?? null } : {}) };
  });
  for (const catalog of catalogs) {
    for (const pack of catalog.packs) {
      if (Object.hasOwn(installed, pack.name) || catalog.hidden?.has(pack.name)) continue;
      rows.push({ key: catalog.key ? `pack:${pack.name}@${catalog.key}` : `pack:${pack.name}`, name: pack.name,
        installed: false, files: null, source: null, description: pack.description ?? null, use_cases: pack.use_cases ?? null,
        documents: pack.documents ?? null, ...(pack.fromGitHub ? { fromGitHub: true } : {}),
        ...(projected ? { sourceKey: catalog.key, provenance: null } : {}) });
    }
  }
  return rows;
}

/**
 * The catalog coverage of a discovery: every read source, with partial coverage
 * named as such rather than as a confirmed total.
 * @param {Array<{ read: SourceRead }>} reads
 * @param {string | null} configurationProblem why saved sources could not be read, if they could not
 */
function discoveryCoverage(reads, configurationProblem) {
  const read = reads.filter(entry => entry.read.status === 'read');
  const failed = reads.filter(entry => entry.read.status === 'unavailable');
  if (!failed.length && !configurationProblem) {
    return coverage(read.some(entry => entry.read.result?.packs.length) ? 'current' : 'empty');
  }
  if (!read.length) {
    const first = failed[0]?.read;
    return coverage('unavailable', first?.reason ?? 'sources_unavailable',
      first?.message ?? configurationProblem ?? 'No catalog could be read.');
  }
  const unread = failed.length + (configurationProblem ? 1 : 0);
  return coverage('partial', configurationProblem && !failed.length ? 'sources_unavailable' : 'sources_partial',
    `${read.length} of ${reads.length + (configurationProblem ? 1 : 0)} sources were read; counts are the packs known so far. `
    + `${unread} could not be read, which is not a confirmed empty list.`);
}

/**
 * How many Available rows the join gave each source, by source key, or null
 * without a join. Each source row's `uninstalled` is this number.
 * @param {Array<{ installed: boolean, sourceKey?: string | null }> | null} items
 * @returns {Map<string | null, number> | null}
 */
function availableBySource(items) {
  if (!items) return null;
  /** @type {Map<string | null, number>} */
  const counts = new Map();
  for (const { installed, sourceKey = null } of items) if (!installed) counts.set(sourceKey, (counts.get(sourceKey) ?? 0) + 1);
  return counts;
}

/**
 * The source rows: the two derived built-ins first, then the saved sources in
 * saved order. A source's own catalog outcome, count and installed matches are
 * independent of every other source's. `count` is every pack its read listed,
 * and `uninstalled` is the number of Available rows from it: its packs that are
 * not installed, less, for the recorded upstream beside a local library, the
 * names that library listed (see `joinItems`).
 * @param {{ root: string, configuration: Configuration, items: SavedSource[] | null, invalid: string | null,
 *   reads: Map<string, SourceRead>, defaultKey: string | null,
 *   available: Map<string | null, number> | null, matches: ReturnType<typeof matchInstalled> | null }} input
 */
function projectSources({ root, configuration, items, invalid, reads, defaultKey, available, matches }) {
  const { saved, builtins } = configuration;
  /** @param {string | null} key */
  const installedFrom = key => matches && key ? [...matches].filter(([, match]) => match.sourceKey === key).map(([name]) => name) : null;
  /** @param {string} key */
  const outcome = key => {
    const read = reads.get(key);
    if (read) {
      const packs = read.result?.packs ?? null;
      return { status: read.status, reason: read.reason, message: read.message, count: packs ? packs.length : null,
        uninstalled: packs && available ? available.get(key) ?? 0 : null };
    }
    return { status: /** @type {const} */ ('not_read'), count: null, uninstalled: null, reason: null, message: null };
  };
  /**
   * `known` is false for a folder that did not answer: what is installed from it
   * cannot be counted, and "none" would claim more than is known. A
   * repository's `folder` is the folder below its root that it is read at.
   * @param {DescribedSource} source @param {boolean} [known]
   */
  const row = (source, known = true) => {
    const names = known ? installedFrom(source.key) : null;
    return {
      key: source.key, type: source.type,
      repository: source.type === 'remote' ? source.repository : null, ref: source.type === 'remote' ? source.ref : null,
      folder: source.type === 'remote' ? source.folder ?? null : null,
      location: source.type === 'local' ? source.location : null,
      default: source.key === defaultKey,
      installedNames: names, installedCount: names ? names.length : null,
    };
  };
  // The built-ins name the project's catalog folder as the setting holds it: the
  // selected folder, or a setting that cannot be used exactly as written.
  const builtinRows = builtins.map(source => ({
    ...row(source), scope: 'builtin', builtin: source.builtin ?? null,
    ...(source.builtin === 'bundle-upstream' ? { folder: configuration.catalog.written } : {}),
    managedBy: source.builtin === 'bundle-upstream' ? 'bundle-upgrade' : null,
    name: source.builtin === 'local-library' ? 'Local library' : 'Bundle upstream',
    repositoryName: source.type === 'remote' ? repositoryName(source.repository) : null,
    ...outcome(source.key),
  }));
  const savedRows = (invalid ? [] : items ?? []).map(item => {
    // Every saved entry has a source here, even a folder that did not answer: that one
    // is described by its spelling, so its row keeps the key a request can name.
    const source = /** @type {DescribedSource} */ (item.source);
    const unanswered = item.problem;
    // A repository is named owner/repo, and a folder in one owner/repo/folder, so two folders of one repository stay apart.
    const named = source.type === 'remote' ? repositoryName(source.repository) : null;
    return { ...row(source, !unanswered), scope: 'project', builtin: null, managedBy: null,
      name: source.type === 'remote' ? (named && source.folder !== undefined ? `${named}/${source.folder}` : named ?? source.repository)
        : path.basename(path.resolve(root, source.location)) || source.location,
      repositoryName: named,
      ...(unanswered
        ? { status: /** @type {const} */ ('unavailable'), reason: unanswered.reason, message: unanswered.message,
          count: null, uninstalled: null }
        : outcome(source.key)) };
  });
  const unmatched = matches ? [...matches.values()] : null;
  return {
    state: saved.ok && !invalid ? 'current' : 'unavailable',
    reason: saved.ok && !invalid ? null : 'sources_unavailable',
    message: saved.ok ? invalid : saved.error,
    sourcesRevision: saved.ok ? saved.revision : null,
    savedIn: PACK_SOURCES_PATH, limit: MAX_ADDED_SOURCES, defaultKey,
    items: [...builtinRows, ...savedRows],
    unmatched: { unlisted: unmatched ? unmatched.filter(match => match.provenance === 'unlisted').length : null,
      unknown: unmatched ? unmatched.filter(match => match.provenance === 'unknown').length : null },
  };
}

/**
 * installed and catalog preserve the complete cmdStatus/cmdList results.
 * items is their exact-name join: profile order first, then uninstalled catalog
 * order. Null metadata means unacquired, never an invented empty declaration.
 * Only current/empty installed coverage establishes membership. A recorded
 * source is provenance, not verification of installed bytes or operation consent.
 *
 * Which catalogs a read acquires is explicit:
 * - default: the default catalog (the local library, else the recorded upstream);
 * - `catalog: false`: none, an installed-only check;
 * - `discover`: the default, the recorded upstream as a source of its own while a
 *   local library is the default, and every saved source, each once.
 * `sources` adds the source rows and every item's source key and provenance;
 * discovery implies it. Without a catalog read those rows say "not read".
 * `github` is this read's explicit access, which only its GitHub readers are
 * given; without it every read is anonymous. A source or catalog GitHub refused
 * says so in its reason: `rate_limited` or `credential_rejected`. `rejected` is
 * told of each `credential_rejected` with that access as soon as its reader
 * answers, before that reader's slot can admit another one, while the rest of
 * the read goes on. Once `forgotten` aborts, each GitHub reader still waiting or
 * reading with that access stops and answers `credential_rejected`, and the rest
 * of the read goes on (see the module header).
 * @param {string} root
 * @param {AbortSignal} signal
 * @param {{ catalog?: boolean, discover?: boolean, sources?: boolean, github?: GitHubAccess | null,
 *   forgotten?: AbortSignal | null, rejected?: ((github: GitHubAccess) => void) | null }} [options]
 */
export async function readPacks(root, signal, { catalog: includeCatalog = true, discover = false, sources: includeSources = false,
  github = null, forgotten = null, rejected = null } = {}) {
  root = path.resolve(root);
  const access = checkAccess(github, forgotten, rejected);
  signal.throwIfAborted();
  const until = acquisitionWindow();
  const projected = includeSources || discover;
  const snapshot = {
    workspaceId: identity(root), rootIdentity: null, profileRevision: null, readRevision: null, readAt: null,
    installed: null, catalog: null, items: null,
    coverage: {
      installed: coverage('unavailable', 'installed_unavailable', 'The installed profile could not be read.'),
      catalog: coverage('unavailable', 'installed_unavailable', 'Catalog membership requires a readable installed profile.'),
    },
    ...(projected ? { sources: /** @type {any} */ (null) } : {}),
  };
  /**
   * A read that stops early still shows the saved sources, without any catalog.
   * @param {typeof snapshot} value
   */
  const withSources = async value => {
    if (projected) {
      const configuration = readConfiguration(root);
      const described = configuration.saved.ok ? await readSavedSources(root, signal, until, configuration, { list: false }) : null;
      signal.throwIfAborted();
      value.sources = projectSources({ root, configuration, items: described?.ok ? described.items : null,
        invalid: described && !described.ok ? described.error : null, reads: new Map(), defaultKey: null,
        available: null, matches: null });
    }
    return value;
  };
  let before;
  try {
    snapshot.rootIdentity = readRootIdentity(root);
    before = profilePreimage(root, snapshot.rootIdentity);
    snapshot.profileRevision = before.profileRevision;
  } catch (error) {
    snapshot.coverage.installed.message = error instanceof Error ? error.message : snapshot.coverage.installed.message;
    return withSources(snapshot);
  }
  const installed = cmdStatus({ root });
  if (!installed.ok) {
    snapshot.coverage.installed.message = installed.error;
    return withSources(snapshot);
  }
  // The saved sources are described before any catalog is read, so every row and
  // every installed match in this read uses the same keys. A discovery describes
  // them while it reads them.
  const configuration = projected ? readConfiguration(root) : null;
  /** @type {SavedSource[] | null} */
  let savedItems = null;
  /** @type {string | null} */
  let savedInvalid = null;
  if (projected && !discover && configuration?.saved.ok) {
    const described = await readSavedSources(root, signal, until, configuration, { list: false });
    savedItems = described.ok ? described.items : null;
    savedInvalid = described.ok ? null : described.error;
  }
  /** @type {any} */
  let catalog = null;
  /** @type {{ key: string, read: SourceRead } | null} the recorded upstream's own read beside a local library, in a discovery */
  let upstreamRead = null;
  /** @type {string | null} */
  let inputs = null;
  let failedAcquisition = false;
  try {
    if (!includeCatalog) {
      catalog = { ok: false, reason: projected ? 'catalog_not_read' : 'catalog_not_requested',
        error: projected ? 'The catalog is read only when you choose Reload.' : 'This installed-state check does not acquire a catalog.' };
    } else if (discover && configuration) {
      inputs = catalogInputsRevision(root);
      // Beside a local library the recorded upstream is read too, as a source of its own. It asks for its reader
      // slot after the default and before any saved source, so the built-ins are read first.
      const upstream = upstreamBesideLibrary(configuration.builtins);
      const [defaultOutcome, upstreamOutcome, saved] = await settleAll([
        acquireContained(root, signal, until, defaultPurpose(configuration.builtins), null, null, access),
        upstream ? acquireContained(root, signal, until, purposeOf(upstream), { op: 'upstream' }, null, access) : null,
        configuration.saved.ok ? readSavedSources(root, signal, until, configuration, { list: true, access }) : null,
      ]);
      catalog = defaultOutcome;
      upstreamRead = upstream ? { key: upstream.key, read: normalizeRead(upstreamOutcome) } : null;
      savedItems = saved?.ok ? saved.items : null;
      savedInvalid = saved && !saved.ok ? saved.error : null;
    } else {
      inputs = catalogInputsRevision(root);
      catalog = await acquireCatalog(root, signal, until, defaultPurpose(readBuiltins(root)), null, null, access);
    }
  }
  catch {
    signal.throwIfAborted();
    failedAcquisition = true;
    catalog = { ok: false, reason: 'catalog_unavailable', error: 'The catalog acquisition or its cleanup failed. Reload to try a fresh read.' };
  }
  signal.throwIfAborted();
  // Recorded destinations may have become unsafe without changing profile bytes.
  // Keep this validation inside the preimage window too.
  const validated = cmdStatus({ root });
  let after;
  try { after = profilePreimage(root); }
  catch {
    snapshot.coverage.installed = coverage('unavailable', 'installed_unavailable', 'The installed profile became unreadable during the read.');
    snapshot.coverage.catalog = coverage('stale', 'profile_changed', 'The profile changed during the read. Reload before using pack membership.');
    snapshot.profileRevision = null;
    return withSources(snapshot);
  }
  const changed = before.rootIdentity !== after.rootIdentity ? 'workspace_changed'
    : before.profileRevision !== after.profileRevision || before.stamp !== after.stamp ? 'profile_changed' : null;
  if (changed) {
    snapshot.coverage.installed = snapshot.coverage.catalog = coverage('stale', changed,
      'The workspace or installed profile changed during the read. Reload to read one current snapshot.');
    snapshot.profileRevision = null;
    return withSources(snapshot);
  }
  // A catalog read is current only while its inputs, including the saved sources
  // file, are what they were when it began. Nothing it read is returned otherwise.
  let discardedReads = false;
  try {
    if (includeCatalog && inputs !== null && inputs !== catalogInputsRevision(root)) {
      catalog = { ok: false, reason: 'catalog_changed', error: 'Catalog inputs changed during the read. Reload before requesting a pack change.' };
      discardedReads = true;
    } else snapshot.readRevision = identity(JSON.stringify([after, inputs]));
  } catch {
    catalog = { ok: false, reason: 'catalog_unavailable', error: 'Catalog inputs became unreadable during the read.' };
    discardedReads = true;
  }
  if (validated.ok) {
    snapshot.installed = installed.result;
    snapshot.coverage.installed = coverage(installed.result.enabled_packs.length ? 'current' : 'empty');
  } else snapshot.coverage.installed = coverage('unavailable', 'installed_unavailable', validated.error);

  // The catalogs this read established, each with the source it was read from.
  /** @type {Array<{ key: string | null, packs: any[], hidden?: Set<string> | null }>} */
  const catalogs = [];
  /** @type {Map<string, SourceRead>} */
  const reads = new Map();
  const defaultSource = configuration
    ? configuration.builtins.find(source => source.builtin === 'local-library')
      ?? configuration.builtins.find(source => source.builtin === 'bundle-upstream') ?? null
    : null;
  if (discardedReads) {
    savedItems = savedItems?.map(item => ({ ...item, read: null })) ?? null;
  }
  // A read that could not finish still shows every saved source, described but unread.
  if (projected && configuration?.saved.ok && savedItems === null && savedInvalid === null) {
    const described = await readSavedSources(root, signal, until, configuration, { list: false });
    signal.throwIfAborted();
    savedItems = described.ok ? described.items : null;
    savedInvalid = described.ok ? null : described.error;
  }
  if (discover && configuration && !discardedReads && !failedAcquisition) {
    const defaultRead = normalizeRead(catalog);
    // Without a built-in source there is no default to read: the empty list it
    // returns is not a source, and it neither covers nor widens the catalog. A
    // catalog setting that cannot be read lists no built-in either, but the default
    // read's refusal of it is still this read's outcome, never a confirmed empty list.
    /** @type {Array<{ key: string | null, read: SourceRead }>} */
    const all = defaultSource || configuration.catalog.packsPath === null
      ? [{ key: defaultSource?.key ?? null, read: defaultRead }] : [];
    if (upstreamRead) all.push(upstreamRead);
    for (const item of savedItems ?? []) if (item.read) all.push({ key: item.source?.key ?? null, read: item.read });
    // Local wins: the upstream offers no name the local library listed in this read, because Compose installs that
    // name from the library. A library that could not be read listed nothing, so then nothing is hidden.
    const local = upstreamRead && defaultRead.result ? new Set(defaultRead.result.packs.map(pack => pack.name)) : null;
    for (const { key, read } of all) {
      if (key) reads.set(key, read);
      if (read.result) catalogs.push({ key, packs: read.result.packs, hidden: key === upstreamRead?.key ? local : null });
    }
    snapshot.catalog = defaultRead.result;
    snapshot.coverage.catalog = discoveryCoverage(all, configuration.saved.ok ? savedInvalid : configuration.saved.error);
  } else if (catalog.ok) {
    snapshot.catalog = catalog.result;
    snapshot.coverage.catalog = coverage(catalog.result.packs.length ? 'current' : 'empty');
    const key = defaultSource?.key ?? null;
    catalogs.push({ key: projected ? key : null, packs: catalog.result.packs });
    if (key) reads.set(key, normalizeRead(catalog));
  } else {
    snapshot.coverage.catalog = coverage(
      catalog.reason === 'catalog_not_read' ? 'not_read' : catalog.reason === 'catalog_changed' || catalog.state === 'stale' ? 'stale' : 'unavailable',
      catalog.reason || 'catalog_unavailable', catalog.error);
  }
  /** @type {ReturnType<typeof matchInstalled> | null} */
  let matches = null;
  if (snapshot.installed && projected && configuration) {
    // A folder that did not answer is not a candidate: it might be the source a record names, which is what `undecided` says.
    const candidates = [...configuration.builtins, ...(savedItems ?? []).flatMap(item => item.source && !item.problem ? [item.source] : [])];
    // A saved source that could not be established might be the one a record names.
    const undecided = !configuration.saved.ok || Boolean(savedInvalid)
      || Boolean(savedItems?.some(item => item.problem));
    matches = matchInstalled(root, Object.entries(snapshot.installed.installed), candidates, undecided);
  }
  if (snapshot.installed) {
    snapshot.items = joinItems({ root, installed: snapshot.installed.installed, catalogs,
      defaultCatalog: snapshot.catalog?.packs ?? null, matches });
  }
  if (projected && configuration) {
    snapshot.sources = projectSources({ root, configuration, items: savedItems, invalid: savedInvalid, reads,
      defaultKey: defaultSource?.key ?? null, available: availableBySource(snapshot.items), matches });
  }
  snapshot.readAt = new Date().toISOString();
  return snapshot;
}

/* ------------------------------------------------------------ add and remove a source */

/**
 * @param {string} code
 * @param {string} message
 * @param {Record<string, unknown>} [extra]
 */
function refusal(code, message, extra = {}) {
  return { ok: /** @type {const} */ (false), code, message, ...extra };
}

/** The shared checks name two states differently from this route's vocabulary. @param {string} code */
const sourceCode = code => code === 'stale' ? 'sources_changed' : code === 'unavailable' ? 'sources_unavailable' : code;

/** How a read's failure is reported when it stops an addition. Nothing here is saved. */
const ADD_READ_REFUSALS = Object.freeze({
  catalog_cleanup_failed: ['cleanup_unconfirmed', 'The catalog reader could not confirm process cleanup, so nothing was saved.'],
  catalog_unavailable: ['unavailable', 'The catalog reader is unavailable. Try again.'],
  catalog_busy: ['unavailable', 'Too many catalog reads were waiting, so the source was not read. Try again.'],
  catalog_missing: ['missing_catalog', 'The location is not one pack or a folder of packs.'],
  catalog_unreachable: ['unreachable', 'The source could not be fetched. It may be private or missing, or its ref may not exist.'],
  rate_limited: ['rate_limited', 'GitHub refused the read because its rate limit was reached, so nothing was saved.'],
  credential_rejected: ['credential_rejected', 'GitHub rejected the sign-in this read used, so nothing was saved.'],
  source_unavailable: ['local_missing', 'The folder is not available.'],
  sources_changed: ['sources_changed', 'The saved sources changed. Reload packs and try again.'],
  sources_unavailable: ['sources_unavailable', 'The saved sources could not be read, so nothing was saved.'],
});
/** The shared checks of a local add also resolve every saved folder, so the new folder is not the only one that can stall them. */
const ADD_VALIDATE_TIMEOUT = Object.freeze(['timeout', 'A folder, the new one or a saved one, did not answer within 5 seconds. Nothing was saved.']);

/**
 * The refusal for a candidate read that ended in `reason`. A timeout names the
 * bound of what was read: a folder's or a repository's.
 * @param {string} reason @param {ReaderPurpose} purpose
 * @returns {string[]}
 */
function addReadRefusal(reason, purpose) {
  if (reason === 'catalog_timeout') return ['timeout', `The source did not answer within ${READER_BUDGET_MS[purpose] / 1_000} seconds.`];
  return /** @type {Record<string, string[]>} */ (ADD_READ_REFUSALS)[reason] ?? ADD_READ_REFUSALS.catalog_unavailable;
}

/**
 * Add one source: validate it, read its catalog once from a validated prospective
 * document, and only then save. Nothing is saved on any refusal. Every step
 * after the read rechecks what the read could have outlived.
 *
 * The shared checks may resolve a local folder, so they run in a helper unless
 * they are provably text-only: a repository URL. A repository can only repeat
 * another repository, so it is checked against the saved repositories alone and
 * never waits for, or even looks at, a saved folder; the limit still counts every
 * entry. The prospective document is serialized by the shared writer from the
 * validated entry, written into the reader's own temporary root, and parsed there
 * by the shared parser; the real sources file is never touched until the commit.
 * Only a GitHub repository's candidate read is given `github`, and it stops once
 * `forgotten` aborts; a folder's checks and read never are. A read GitHub
 * refused, or stopped by the end of its access, is the refusal `rate_limited` or
 * `credential_rejected`.
 * @param {string} root
 * @param {AbortSignal} signal
 * @param {{ location: string, ref?: string | null, sourcesRevision: string }} input already shape-checked strings
 * @param {{ beforeCommit?: () => void, github?: GitHubAccess | null, forgotten?: AbortSignal | null }} [hooks] `beforeCommit`
 *   throws to stop the commit, such as a ended Canvas lifetime
 */
export async function addPackSource(root, signal, { location, ref = null, sourcesRevision },
  { beforeCommit, github = null, forgotten = null } = {}) {
  root = path.resolve(root);
  const access = checkAccess(github, forgotten);
  signal.throwIfAborted();
  const until = acquisitionWindow();
  let rootIdentity;
  try { rootIdentity = readRootIdentity(root); }
  catch { return refusal('workspace_changed', 'The workspace is not available.'); }
  const configuration = readConfiguration(root);
  const { saved } = configuration;
  if (!saved.ok) return refusal('sources_unavailable', saved.error);
  if (saved.revision !== sourcesRevision) {
    return refusal('sources_changed', 'The saved sources changed. Reload packs and try again.');
  }
  /** @type {{ entry: PackSource, key: string, root: string | null, purpose: ReaderPurpose }} */
  let validated;
  if (URL_SCHEME_RE.test(location)) {
    // The shared check refuses a ninth entry first, so this does the same, in its words.
    if (saved.sources.length >= MAX_ADDED_SOURCES) {
      return refusal('limit', `At most ${MAX_ADDED_SOURCES} sources can be added to a project.`);
    }
    try {
      const { entry, source } = validateNewSource({ root, sources: saved.sources.filter(existing => existing.type === 'remote'),
        builtins: configuration.builtins, location, ref: ref ?? undefined });
      validated = { entry, key: source.key, root: source.root ?? null, purpose: purposeOf(source) };
    } catch (error) {
      if (!(error instanceof PackSourceError)) throw error;
      return refusal(sourceCode(error.code), error.message, error.key ? { key: error.key } : {});
    }
  } else {
    const outcome = await acquireContained(root, signal, until, 'local', { op: 'validate', location, ref, revision: saved.revision });
    if (outcome.refusal) {
      return refusal(sourceCode(outcome.refusal.code), outcome.refusal.message, outcome.refusal.key ? { key: outcome.refusal.key } : {});
    }
    if (!outcome.ok) {
      const [code, message] = outcome.reason === 'catalog_timeout' ? ADD_VALIDATE_TIMEOUT : addReadRefusal(outcome.reason, 'local');
      signal.throwIfAborted();
      return refusal(code, message);
    }
    validated = { entry: outcome.entry, key: outcome.source.key, root: outcome.source.root, purpose: 'local' };
  }
  const prospective = [...saved.sources, validated.entry];
  const bytes = Buffer.from(serializePackSourcesDocument(prospective), 'utf8');
  const read = await acquireContained(root, signal, until, validated.purpose, {
    op: 'source', index: saved.sources.length, key: validated.key, revision: identity(bytes), document: 'candidate', list: true,
  }, async temporary => { await fs.promises.writeFile(path.join(temporary, CANDIDATE_DOCUMENT), bytes, { flag: 'wx' }); }, access);
  signal.throwIfAborted();
  if (!read.ok) {
    if (read.reason === 'catalog_metadata') return refusal('bad_metadata', read.error);
    const [code, message] = addReadRefusal(read.reason, validated.purpose);
    return refusal(code, message);
  }
  // The candidate that was read must be the candidate that was validated.
  if (read.source?.key !== validated.key || (validated.root !== null && read.source.root !== validated.root)) {
    return refusal('sources_changed', 'The source changed while it was read. Try again.');
  }
  const count = read.result.packs.length;
  // From here to the write nothing is awaited, so nothing can interleave.
  beforeCommit?.();
  try {
    if (readRootIdentity(root) !== rootIdentity) return refusal('workspace_changed', 'The workspace changed while the source was read.');
  } catch { return refusal('workspace_changed', 'The workspace is not available.'); }
  const current = readPackSources(root);
  if (!current.ok) return refusal('sources_unavailable', current.error);
  if (current.revision !== saved.revision) {
    return refusal('sources_changed', 'The saved sources changed while the source was read. Reload packs and try again.');
  }
  try {
    const written = writePackSources(root, prospective, saved.revision);
    return { ok: /** @type {const} */ (true), key: validated.key, count, sourcesRevision: written.revision };
  } catch (error) {
    if (error instanceof PackSourceError) {
      return refusal(error.code === 'stale' ? 'sources_changed' : 'sources_unavailable',
        error.code === 'stale' ? 'The saved sources changed while the source was read. Reload packs and try again.' : error.message);
    }
    return refusal('write_failed', 'The sources file could not be saved. Nothing was changed.');
  }
}

/**
 * @param {Array<{ kind: 'installed', name: string }>} blockers
 */
function describeBlockers(blockers) {
  return `Installed packs from this source: ${blockers.map(blocker => blocker.name).join(', ')}.`;
}

/**
 * Remove one saved source, which deletes only its entry. It is refused while an
 * installed pack records the source, and every such pack is named. The final
 * check is synchronous from the installed authority through the write. Whether a
 * catalog was ever read, or can be, never matters, and neither does a different
 * saved folder that does not answer. A folder that does not answer is itself
 * removable by the key its row shows; an installed pack that records its
 * spelled location still blocks it.
 * @param {string} root
 * @param {AbortSignal} signal
 * @param {{ key: string, sourcesRevision: string }} input
 * @param {{ beforeCommit?: () => void }} [hooks]
 */
export async function removePackSource(root, signal, { key, sourcesRevision }, { beforeCommit } = {}) {
  root = path.resolve(root);
  signal.throwIfAborted();
  const until = acquisitionWindow();
  let rootIdentity;
  try { rootIdentity = readRootIdentity(root); }
  catch { return refusal('workspace_changed', 'The workspace is not available.'); }
  const configuration = readConfiguration(root);
  const { saved, builtins } = configuration;
  if (!saved.ok) return refusal('sources_unavailable', saved.error);
  if (saved.revision !== sourcesRevision) {
    return refusal('sources_changed', 'The saved sources changed. Reload packs and try again.');
  }
  if (builtins.some(builtin => builtin.key === key)) {
    return refusal('builtin_source', 'A built-in source is managed by the bundle and cannot be removed.');
  }
  const search = await findSavedSource(root, signal, until, configuration, key);
  if (!search.ok) {
    if (search.why === 'unreadable') return refusal('sources_unavailable', search.error);
    if (search.why === 'changed') return refusal('sources_changed', 'The saved sources changed. Reload packs and try again.');
    // A folder that did not answer might be the one this key names, so the key cannot be called unknown.
    if (search.why === 'unanswered') {
      return search.reason === 'catalog_timeout'
        ? refusal('timeout', 'A saved folder did not answer within 5 seconds, so this source could not be identified. Nothing was changed.')
        : refusal('unavailable', 'A saved folder could not be read, so this source could not be identified. Nothing was changed. Try again.');
    }
    return refusal('unknown_source', 'This is not a source saved in this project.');
  }
  const removed = search.item;
  const source = /** @type {DescribedSource} */ (removed.source);
  // ---- No await from here to the write. ----
  const fresh = readPackSources(root);
  if (!fresh.ok) return refusal('sources_unavailable', fresh.error);
  if (fresh.revision !== sourcesRevision) {
    return refusal('sources_changed', 'The saved sources changed. Reload packs and try again.');
  }
  const status = cmdStatus({ root });
  if (!status.ok) {
    return refusal('authority_unavailable', 'Installed pack authority could not be read, so this source cannot be shown to be unused.');
  }
  /** @type {Parameters<typeof describeBlockers>[0]} */
  const blockers = Object.entries(status.result.installed)
    .filter(([, record]) => usesSource(root, source, /** @type {any} */ (record).source))
    .map(([name]) => ({ kind: /** @type {const} */ ('installed'), name }));
  if (blockers.length) {
    return refusal('source_in_use', `This source is in use. ${describeBlockers(blockers)}`, { blockers });
  }
  beforeCommit?.();
  try {
    if (readRootIdentity(root) !== rootIdentity) return refusal('workspace_changed', 'The workspace changed.');
  } catch { return refusal('workspace_changed', 'The workspace is not available.'); }
  try {
    const written = writePackSources(root, fresh.sources.filter((_, index) => index !== removed.index), fresh.revision);
    return { ok: /** @type {const} */ (true), sourcesRevision: written.revision };
  } catch (error) {
    if (error instanceof PackSourceError) {
      return refusal(error.code === 'stale' ? 'sources_changed' : 'sources_unavailable',
        error.code === 'stale' ? 'The saved sources changed. Reload packs and try again.' : error.message);
    }
    return refusal('write_failed', 'The sources file could not be saved. Nothing was changed.');
  }
}

/* ------------------------------------------------------------------- pack actions */

/** @typedef {'install' | 'remove' | 'refresh' | 'add-app' | 'remove-app'} PackOperation */
/**
 * Compose's own answer, without its exit code. A failure says whether anything
 * changed: `none`, `restored` or `uncertain`; one GitHub refused also names its
 * closed `reason`.
 * @typedef {{ ok: true, result: any }
 *   | { ok: false, error: string, mutation: 'none' | 'restored' | 'uncertain', reason?: 'rate_limited' | 'credential_rejected' }} PackOutcome
 */
/**
 * What a preview binds for its one apply: the saved source it read (null for the
 * default catalog or a removal), or for a custom pack's refresh/add-app the key
 * its recorded location has as a saved source, saved or not, since it is
 * third-party either way; the source identity Compose resolved (null for a
 * removal); what its child reads, which decides how Cancel stops it; and, on an
 * install preview, the effective optional `includeApps` choice (null otherwise).
 * @typedef {{ sourceKey: string | null, identity: any, purpose: ReaderPurpose, includeApps?: boolean }} PackBinding
 */

const ACTION_UNSTARTED = 'The pack action could not start. Nothing changed.';
const ACTION_CANCELLED = 'The pack action was cancelled before it wrote anything. Nothing changed.';
const ACTION_REJECTED = 'GitHub rejected the sign-in this pack action was given, so it stopped before writing anything. Nothing changed.';

/**
 * The workspace a pack action's token binds, as one revision: the root's
 * identity, and the exact bytes, or the absence, of the installed profile, of
 * the saved sources file and of the bundle manifest, whose catalog setting
 * selects the built-in catalogs a preview read.
 * @param {string} root
 */
export function packActionRevision(root) {
  root = path.resolve(root);
  const rootIdentity = readRootIdentity(root);
  return identity(JSON.stringify([rootIdentity, profilePreimage(root, rootIdentity).profileRevision, sourcesInput(root),
    ['manifest', fileInput(root, WORKSPACE_PATHS.BUNDLE_MANIFEST)]]));
}

/**
 * Run one Compose preview or apply of one pack in a child process of its own
 * (pack-action.mjs). It is launched as a reader is, with a reader's Git
 * environment and its own temporary root, and takes no reader slot. Compose
 * makes every check and every write; the child is told only a closed request.
 *
 * A preview chooses its source first. An install may name a saved source by its
 * key, which Compose reads as a custom location, as given, so the pack is
 * recorded custom with that full location; without one it reads the built-in
 * catalogs. A refresh never takes a saved source: Compose reads a pack marked
 * custom from its recorded location alone, and an unmarked pack from the
 * built-in catalogs, whatever location it records. A removal reads none. It
 * answers Compose's dry run and, when Compose made one, the binding that its one
 * apply must be given back.
 *
 * An apply is pinned to that binding: a repository at the previewed commit,
 * still tracking the ref and folder it was read at, a folder read in place, or
 * the workspace library alone, never a fallback. An install or a refresh asks
 * `gate` once, after Compose staged it and before any write, and writes only on
 * `true`. A removal has no gate, so it may write from its start.
 *
 * Until a child may write, `signal` stops one that reads a folder or GitHub at
 * once, while one that runs Git finishes Git and then hears no; and a child that
 * has not reached its gate, or answered its preview, within 130 seconds is
 * stopped. Once it may write nothing stops it, and a child that then ends without
 * an answer has an uncertain outcome.
 *
 * `github` is this action's explicit access. Only an install or a refresh whose
 * child reads GitHub is given it, and that child releases it before it asks its
 * gate, so a write the gate allows runs without it. A preview's child reads what
 * Compose reads the pack from: its saved source, or a custom pack's recorded
 * location, else the library while it holds the pack, else the recorded upstream.
 * An apply's reads the source its preview resolved. Once `forgotten` aborts, a
 * child given the access that may not write yet is stopped as Cancel stops one,
 * and answers `credential_rejected` with mutation `none` while the action goes
 * on; one its gate allowed finishes.
 * @param {string} root
 * @param {AbortSignal} signal
 * @param {{ op: 'preview', operation: PackOperation, name: string, source: string | null, includeApps?: boolean | null }
 *   | { op: 'apply', operation: PackOperation, name: string, binding: PackBinding }} request
 * @param {{ gate?: () => boolean, github?: GitHubAccess | null, forgotten?: AbortSignal | null }} [hooks]
 * @returns {Promise<{ outcome: PackOutcome, binding: PackBinding | null }>}
 */
export async function runPackAction(root, signal, request, { gate, github = null, forgotten = null } = {}) {
  root = path.resolve(root);
  const access = checkAccess(github, forgotten);
  const { operation, name } = request;
  const isRemove = operation === 'remove' || operation === 'remove-app';
  if (request.op === 'apply') {
    const { binding } = request;
    const includeAppsField = operation === 'install' && typeof binding.includeApps === 'boolean'
      ? { includeApps: binding.includeApps }
      : {};
    const outcome = await runActionChild(
      root,
      signal,
      { op: 'apply', operation, name, ...pinnedTo(root, operation, binding.identity), ...includeAppsField },
      binding.purpose,
      isRemove,
      gate,
      !isRemove && recordedPurpose(root, binding.identity) === 'github' ? access : null,
    );
    return { outcome, binding: null };
  }
  /** @type {string | null} */
  let sourceKey = null;
  /** @type {ReaderPurpose} */
  let purpose = 'local';
  /** @type {{ source: string | null, ref: string | null, custom: boolean, folder: string | null }} */
  let read = { source: null, ref: null, custom: false, folder: null };
  /** What the child reads the pack from, which alone decides whether it is given GitHub access. @type {ReaderPurpose} */
  let reads = 'local';
  const effectiveIncludeApps = operation === 'install' && typeof request.includeApps === 'boolean'
    ? request.includeApps
    : null;
  if (!isRemove) {
    const configuration = readConfiguration(root);
    purpose = defaultPurpose(configuration.builtins);
    const fallback = defaultPackSource(configuration.builtins, name);
    reads = fallback ? purposeOf(fallback) : 'local';
    if (operation === 'install' && request.source !== null) {
      const chosen = await chooseSource(root, signal, acquisitionWindow(), configuration, request.source);
      if (!chosen.ok) return { outcome: { ok: false, error: chosen.message, mutation: 'none' }, binding: null };
      const { key, source } = chosen.selection;
      sourceKey = key;
      purpose = reads = purposeOf(/** @type {DescribedSource} */ (chosen.item.source));
      read = source.type === 'remote'
        ? { source: source.repository, ref: source.ref, custom: true, folder: source.folder ?? null }
        : { source: source.location, ref: null, custom: true, folder: null };
    } else if (operation === 'refresh' || operation === 'add-app') {
      const status = cmdStatus({ root });
      const recorded = status.ok && Object.hasOwn(status.result.installed, name) ? status.result.installed[name].source : null;
      if (recorded?.custom === true) {
        purpose = reads = recordedPurpose(root, recorded);
        sourceKey = recordedKey(root, recorded);
      }
    }
  }
  const outcome = await runActionChild(
    root,
    signal,
    {
      op: 'preview',
      operation,
      name,
      ...read,
      trackedRef: null,
      fetch: true,
      ...(effectiveIncludeApps !== null ? { includeApps: effectiveIncludeApps } : {}),
    },
    purpose,
    false,
    undefined,
    reads === 'github' ? access : null,
  );
  return {
    outcome,
    binding: outcome.ok
      ? {
        sourceKey,
        identity: outcome.result?.source ?? null,
        purpose,
        ...(effectiveIncludeApps !== null ? { includeApps: effectiveIncludeApps } : {}),
      }
      : null,
  };
}

/**
 * Compose's source arguments for an apply, pinned to what its preview resolved,
 * so that the apply can never fall back to another catalog. A pack marked custom
 * stays custom at its full location: an install reads that location as given,
 * and a refresh or add-app reads the location its record names; a repository is
 * read at the previewed commit, while its record keeps tracking the ref it was
 * read at. An unmarked one is a repository at the previewed commit, a folder
 * read in place, or the workspace library alone.
 * @param {string} root
 * @param {PackOperation} operation
 * @param {any} resolved Compose's source identity, or null for a removal
 * @returns {Omit<import('./pack-action.mjs').PackActionRequest, 'op' | 'operation' | 'name' | 'includeApps'>}
 */
function pinnedTo(root, operation, resolved) {
  const pinned = { source: null, ref: null, custom: false, folder: null, trackedRef: null, fetch: false };
  if (!resolved) return pinned;
  if (resolved.custom === true) {
    const commit = resolved.type === 'remote' ? { ref: resolved.resolved_commit, trackedRef: resolved.requested_ref } : {};
    return operation === 'refresh' || operation === 'add-app' ? { ...pinned, ...commit, fetch: true }
      : { ...pinned, ...commit, source: resolved.type === 'remote' ? resolved.repository : resolved.location, custom: true,
        folder: resolved.type === 'remote' ? resolved.folder ?? null : null, fetch: true };
  }
  if (resolved.type === 'remote') return { ...pinned, source: resolved.repository, ref: resolved.resolved_commit, fetch: true };
  const library = readBuiltins(root).find(source => source.builtin === 'local-library');
  return library && matchesRecordedSource(library, resolved) ? pinned : { ...pinned, source: resolved.location, fetch: true };
}

/**
 * What reading a recorded source takes (see `purposeOf`): a folder, a public
 * GitHub repository, or another host's whole clone. A repository is classified
 * as a saved source at its address is.
 * @param {string} root
 * @param {any} recorded a profile source, or null
 * @returns {ReaderPurpose}
 */
function recordedPurpose(root, recorded) {
  if (recorded?.type !== 'remote' || typeof recorded.repository !== 'string') return 'local';
  const described = describePackSources({ root, builtins: [],
    sources: [{ type: 'remote', repository: recorded.repository, ref: recorded.requested_ref }] });
  return described.ok ? purposeOf(described.sources[0]) : 'git';
}

/**
 * Compose's answer without its exit code. A failure that names no mutation is
 * judged by whether the child was allowed to write, and keeps the closed reason
 * GitHub refused it for, if any.
 * @param {any} answer @param {boolean} went @returns {PackOutcome}
 */
function packOutcome(answer, went) {
  if (answer.ok === true) return { ok: true, result: answer.result ?? null };
  const mutation = ['none', 'restored', 'uncertain'].includes(answer.mutation) ? answer.mutation : went ? 'uncertain' : 'none';
  const reason = answer.reason === 'rate_limited' || answer.reason === 'credential_rejected' ? answer.reason : null;
  return { ok: false, error: typeof answer.error === 'string' ? answer.error : 'Compose did not say why the pack action failed.', mutation,
    ...(reason ? { reason } : {}) };
}

/**
 * One pack action child, run to its answer (see `runPackAction`). Once launched
 * it is sent its start message, with the token of its access when it is given
 * one, unless it is already being stopped. One given access that its owner
 * released, while the action goes on, is not launched: it answers
 * `credential_rejected` and reads nothing, rather than read anonymously. Until it
 * may write, the end of its access stops it as a cancellation does, and it then
 * answers `credential_rejected` too, while the action goes on. Either stop first
 * sends a child given access the release message.
 * @param {string} root
 * @param {AbortSignal} signal
 * @param {import('./pack-action.mjs').PackActionRequest} request
 * @param {ReaderPurpose} purpose
 * @param {boolean} writable whether the child may write from its start, as a removal may
 * @param {(() => boolean) | undefined} gate
 * @param {ReadAccess | null} access the access a child that reads GitHub is given, else null
 * @returns {Promise<PackOutcome>}
 */
async function runActionChild(root, signal, request, purpose, writable, gate, access) {
  const github = access?.github ?? null;
  // What stops a child that may not write yet: the action, and the end of the access it is given.
  const stopping = access?.forgotten ? AbortSignal.any([signal, access.forgotten]) : signal;
  /** @param {string} error @returns {PackOutcome} */
  const unchanged = error => ({ ok: false, error, mutation: 'none' });
  /** @returns {PackOutcome} */
  const rejected = () => ({ ...unchanged(ACTION_REJECTED), reason: 'credential_rejected' });
  // What a child `stopping` stopped answers, judged once the stop is done.
  const stoppedFor = () => (signal.aborted ? unchanged(ACTION_CANCELLED) : rejected());
  if (stopping.aborted) return stoppedFor();
  const temporary = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'dude-canvas-pack-action-'));
  try {
    /** @type {Record<string, string>} */
    let git;
    try { git = await readerGitEnvironment(process.env, temporary); }
    catch { return unchanged(ACTION_UNSTARTED); }
    // Nothing has started, so a stop meanwhile still changes nothing.
    if (stopping.aborted) return stoppedFor();
    // Nothing is awaited from here to the start message. Access released while
    // the action goes on was rejected by GitHub (see the module header).
    if (github && github.token === null) return rejected();
    const launch = readerLaunch(root, PACK_ACTION);
    /** @type {import('node:child_process').ChildProcess} */
    let child;
    try {
      child = childProcess.spawn(process.execPath, launch.args, {
        // Compose resolves a relative configured source against its cwd.
        cwd: root, windowsHide: true,
        // On POSIX an owned process group, so that a stop reaches its descendants.
        detached: process.platform !== 'win32',
        // stdout carries the extension's JSON-RPC; the child reports over IPC.
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
        env: { ...process.env, ...launch.env, TMPDIR: temporary, TMP: temporary, TEMP: temporary, ...git,
          [PACK_ACTION_REQUEST_ENV]: JSON.stringify(request) },
      });
    } catch { return unchanged(ACTION_UNSTARTED); }
    return await new Promise(resolve => {
      let went = writable, asked = false, settled = false;
      /** @type {any} */
      let answer = null;
      /** @type {string | null} */
      let stopped = null;
      /** @type {NodeJS.Timeout | undefined} */
      let stopWindow;
      /** @param {PackOutcome} value */
      const settle = value => {
        if (settled) return;
        settled = true;
        clearTimeout(deadline);
        clearTimeout(stopWindow);
        stopping.removeEventListener('abort', cancel);
        resolve(value);
      };
      /** What a child stopped for `error` answers. @param {string} error */
      const stoppedWith = error => (error === ACTION_CANCELLED ? stoppedFor() : unchanged(error));
      /** Stop a child that may not write yet. @param {string} error */
      const stop = error => {
        if (went || stopped || settled) return;
        stopped = error;
        clearTimeout(deadline);
        // The last resort for a child that outlives its tree stop.
        stopWindow = setTimeout(() => { child.kill('SIGKILL'); settle(stoppedWith(error)); }, STOP_CONFIRM_MS);
        stopTree(child, () => {});
      };
      // A child that runs Git is left to finish it, and then hears no at its
      // gate; the answer of its preview is the caller's to discard. A child given
      // access first releases its own copy (see `awaitStart` in
      // catalog-reader.mjs), whether its access or the whole action ended; one
      // that its gate already allowed released it before asking, so the message
      // changes nothing for it, and nothing stops it.
      const cancel = () => {
        if (github) child.send({ type: 'release' }, () => {});
        if (purpose !== 'git') stop(ACTION_CANCELLED);
      };
      const deadline = went ? undefined : setTimeout(() => stop(
        `The pack action did not finish reading its source within ${PACK_ACTION_DEADLINE_MS / 1_000} seconds. Nothing changed.`),
      PACK_ACTION_DEADLINE_MS);
      stopping.addEventListener('abort', cancel, { once: true });
      child.on('message', (/** @type {any} */ message) => {
        if (message?.type === 'result') { answer = message.result; return; }
        if (message?.type !== 'gate' || asked || went || stopped) return;
        asked = true;
        clearTimeout(deadline);
        // A gate that fails is a no, as is any answer but its literal go.
        try { went = !stopping.aborted && gate?.() === true; } catch { went = false; }
        // A child that is already gone cannot write, and its close settles this action.
        child.send({ type: 'gate', go: went }, () => {});
      });
      child.once('error', () => {
        // The child never started, so there is no process to stop or wait for.
        if (child.pid === undefined) settle(unchanged(ACTION_UNSTARTED));
      });
      child.once('close', () => {
        if (stopped) settle(stoppedWith(stopped));
        else if (answer && typeof answer.ok === 'boolean') settle(packOutcome(answer, went));
        else {
          settle(went ? { ok: false, mutation: 'uncertain', error: 'The pack action ended after it was allowed to write, without saying what it changed.' }
            : unchanged('The pack action ended before it wrote anything. Nothing changed.'));
        }
      });
      if (stopping.aborted) cancel();
      // The child reads nothing before this. A child that runs Git is left to
      // finish even when cancelled, so it starts, and is given no access; a send
      // that fails means a child that is gone, and its close settles this action.
      if (!stopped) {
        const token = github && !stopping.aborted ? github.token : null;
        child.send({ type: 'start', token }, () => {});
      }
    });
  } finally {
    // Compose removes its own staging, so this root holds only the child's Git
    // home and what a stopped child left. A removal that fails leaves those in the
    // system's temporary folder rather than change what the action did.
    await fs.promises.rm(temporary, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {});
  }
}
