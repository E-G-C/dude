// @ts-check
/**
 * Private Canvas pack action. `runPackAction` in `packs.mjs` runs it as a
 * short-lived child for one Compose preview or apply of one pack, and owns its
 * launch, deadline, stop and temporary root, as it owns a catalog reader's. The
 * child does that one operation, answers over IPC and exits.
 *
 * It is told only a closed request in `PACK_ACTION_REQUEST_ENV`, which
 * `packs.mjs` builds from a validated route body or from a preview's own
 * binding: the operation, the pack, and the source Compose reads. That is a
 * saved source, read as a custom location; a repository at the previewed
 * commit, still tracking the ref and folder its record names; a folder; or no
 * source at all, when Compose reads the built-in catalogs at the project's
 * catalog folder, or a custom pack's recorded location for its refresh.
 * Before it does anything, it waits for the one start message `packs.mjs` sends
 * over IPC, as a catalog reader does (see `awaitStart` in catalog-reader.mjs). An
 * install or a refresh that `packs.mjs` classified as reading GitHub gets its
 * GitHub access there, and nowhere else; Compose sends it only to GitHub's API.
 *
 * Compose makes every check and every write. An install or a refresh asks the
 * parent once, at Compose's `beforeWrite`, after staging and before any write;
 * Compose writes only on the parent's literal go, and a parent that is gone is a
 * no. The source is acquired, and its copy removed, before that question, and
 * the child releases its access just before asking it, so a write the parent
 * allows runs without any GitHub access.
 *
 * Git's home moves here as it does in the catalog reader's main block: to the
 * empty folder `packs.mjs` made in this child's own temporary root, once any host
 * bootstrap has loaded and before Compose can start Git, so libcurl finds none of
 * the user's `.netrc` logins. A child without that folder does nothing.
 */
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  cmdAdd,
  cmdAddApp,
  cmdPreviewAdd,
  cmdPreviewAddApp,
  cmdPreviewRefresh,
  cmdPreviewRemove,
  cmdPreviewRemoveApp,
  cmdRefresh,
  cmdRemove,
  cmdRemoveApp,
} from '../../../skills/dude-compose/compose.mjs';
import { CATALOG_GIT_HOME_ENV, awaitStart } from './catalog-reader.mjs';

const SELF = fileURLToPath(import.meta.url);

/** The one environment variable that carries the closed request to this child. */
export const PACK_ACTION_REQUEST_ENV = 'DUDE_CANVAS_PACK_ACTION';

/**
 * `custom` reads `source` as a custom location, as given, with `folder` the
 * folder within it; a pack added or refreshed that way is recorded custom.
 * `trackedRef` is the ref the record tracks when `ref` pins the read to a
 * previewed commit. Optional `includeApps` is accepted strictly on `install`.
 * @typedef {{ op: 'preview' | 'apply', operation: 'install' | 'remove' | 'refresh' | 'add-app' | 'remove-app', name: string,
 *   source: string | null, ref: string | null, custom: boolean, folder: string | null, trackedRef: string | null,
 *   fetch: boolean, includeApps?: boolean }} PackActionRequest
 */

/**
 * The closed request. Anything else is a refusal, never a best-effort run.
 * @param {string | undefined} text
 * @returns {PackActionRequest}
 */
function parseRequest(text) {
  const value = text === undefined ? null : JSON.parse(text);
  const keys = ['op', 'operation', 'name', 'source', 'ref', 'custom', 'folder', 'trackedRef', 'fetch'];
  const nullOrText = (/** @type {unknown} */ field) => field === null || typeof field === 'string';
  const hasIncludeApps = Boolean(value && typeof value === 'object' && !Array.isArray(value) && Object.hasOwn(value, 'includeApps'));
  const expectedKeyCount = keys.length + (hasIncludeApps ? 1 : 0);
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).length !== expectedKeyCount || !keys.every(key => Object.hasOwn(value, key))
    || (value.op !== 'preview' && value.op !== 'apply')
    || !['install', 'remove', 'refresh', 'add-app', 'remove-app'].includes(value.operation)
    || (hasIncludeApps && (value.operation !== 'install' || typeof value.includeApps !== 'boolean'))
    || typeof value.name !== 'string' || !nullOrText(value.source) || !nullOrText(value.ref) || !nullOrText(value.folder)
    || !nullOrText(value.trackedRef) || typeof value.custom !== 'boolean' || typeof value.fetch !== 'boolean'
    // A custom read names its location, and only a custom location has a folder within it.
    || (value.custom && value.source === null) || (value.folder !== null && !value.custom)) {
    throw new Error('The pack action request is not one of the fixed operations.');
  }
  return value;
}

/**
 * Ask the parent once whether Compose may write now. Only its literal go is a
 * yes; a lost parent, or a question that cannot be sent, is a no.
 * @returns {Promise<boolean>}
 */
function askParent() {
  return new Promise(resolve => {
    let answered = false;
    /** @param {boolean} go */
    const finish = go => {
      if (answered) return;
      answered = true;
      process.off('message', hear);
      process.off('disconnect', lost);
      resolve(go);
    };
    // Only the gate's answer; a release message is `awaitStart`'s, which hears every message too.
    /** @param {any} message */
    const hear = message => { if (message?.type === 'gate') finish(message.go === true); };
    const lost = () => finish(false);
    process.on('message', hear);
    process.on('disconnect', lost);
    if (!process.connected || !process.send) finish(false);
    else process.send({ type: 'gate' }, (/** @type {Error | null} */ error) => { if (error) finish(false); });
  });
}

/**
 * The one operation's Compose result, once its start message has arrived. It
 * never rejects. A removal reads no source, so it is never given access. A child
 * whose access the parent released before its start reads nothing and answers
 * `credential_rejected` (see `awaitStart`).
 * @param {string} root
 */
async function handle(root) {
  try {
    const request = parseRequest(process.env[PACK_ACTION_REQUEST_ENV]);
    const access = await awaitStart();
    const { name } = request;
    if (request.operation === 'remove') {
      return request.op === 'preview' ? cmdPreviewRemove({ root, name }) : cmdRemove({ root, name });
    }
    if (request.operation === 'remove-app') {
      return request.op === 'preview' ? cmdPreviewRemoveApp({ root, name }) : cmdRemoveApp({ root, name });
    }
    const args = {
      root, name, fetch: request.fetch,
      ...(request.source === null ? {} : { source: request.source }),
      ...(request.ref === null ? {} : { ref: request.ref }),
      ...(request.custom ? { custom: true } : {}),
      ...(request.folder === null ? {} : { packsPath: request.folder }),
      ...(request.trackedRef === null ? {} : { trackedRef: request.trackedRef }),
      ...(request.operation === 'install' && typeof request.includeApps === 'boolean' ? { includeApps: request.includeApps } : {}),
      ...(access ? { access } : {}),
    };
    if (request.op === 'preview') {
      if (request.operation === 'install') return await cmdPreviewAdd(args);
      if (request.operation === 'add-app') return await cmdPreviewAddApp(args);
      return await cmdPreviewRefresh(args);
    }
    // Compose acquired the source and removed its copy before it asks, so the
    // access ends here, before a write can be allowed. A release message the
    // parent sends from now on finds it already released, and changes nothing.
    const beforeWrite = () => {
      access?.release();
      return askParent();
    };
    if (request.operation === 'install') return await cmdAdd({ ...args, force: false, beforeWrite });
    if (request.operation === 'add-app') return await cmdAddApp({ ...args, beforeWrite });
    return await cmdRefresh({ ...args, beforeWrite });
  } catch (error) {
    // No mutation is claimed: the parent judges that by whether it let this child write.
    return { ok: false, code: 2, error: error instanceof Error ? error.message : String(error),
      ...(/** @type {any} */ (error)?.reason === 'credential_rejected' ? { reason: 'credential_rejected' } : {}) };
  }
}

/**
 * Point every spelling of this process's home at the Git home `packs.mjs` named,
 * HOMEDRIVE and HOMEPATH too on Windows. Only an absolute folder directly in this
 * child's own temporary root qualifies; any other value moves nothing.
 * @returns {boolean} whether the home moved
 */
function useOwnGitHome() {
  const value = process.env[CATALOG_GIT_HOME_ENV];
  if (!value || !path.isAbsolute(value)) return false;
  const home = path.resolve(value);
  if (path.dirname(home) === home || path.dirname(home) !== path.resolve(os.tmpdir())) return false;
  process.env.HOME = home;
  process.env.USERPROFILE = home;
  if (process.platform === 'win32') {
    const { root: drive } = path.parse(home);
    process.env.HOMEDRIVE = drive.replace(/[\\/]$/, '');
    process.env.HOMEPATH = home.slice(drive.length - 1);
  }
  return true;
}

// One operation, never a command dispatcher. The launch always ends with this
// module's path and the workspace root, so any other importer never acts.
const [entry, root] = process.argv.slice(-2);
if (typeof process.send === 'function' && entry && path.resolve(entry) === SELF && root) {
  const result = useOwnGitHome() ? await handle(root)
    : { ok: false, code: 2, mutation: 'none', error: 'The pack action was not given a Git home of its own.' };
  // Exit explicitly: a host runtime may hold handles that would keep a finished child alive.
  process.send({ type: 'result', result }, (/** @type {Error | null} */ error) => process.exit(error ? 1 : 0));
}
