#!/usr/bin/env node
// @ts-check
/**
 * dude-compose — install / remove optional capability packs from a pack
 * catalog (`<catalog>/<name>/`) into a bundle's `.github/`.
 *
 * The catalog is a folder relative to a repository root: the bundle manifest's
 * optional `packs_path`, or `packs` when the manifest has none. `--packs-path`
 * replaces it for one invocation and is never saved. The same relative path is
 * applied beneath every built-in root a catalog is read from: this bundle or its
 * configured upstream. Catalog-dependent commands (`list`, `add`, `refresh`,
 * `verify` and their previews) refuse an invalid or unreadable setting before
 * they read a catalog, even when they read a custom source; `status` and
 * `remove` never read it.
 *
 * A custom source (`--source` for `list`, `add`, and `refresh`) is read as
 * given, never with the catalog folder appended: a local folder in place, or a
 * repository's root or the folder a GitHub folder URL
 * (`https://github.com/<owner>/<repo>/tree/<ref>/<folder>`) names. An explicit
 * `--packs-path` names a folder below it instead, and an explicit `--ref`
 * replaces the URL's ref. The location holds one pack, whose `pack.md` names it,
 * or direct pack folders; its own configuration is never read. A pack added or
 * refreshed from it records the full location, marked `custom: true`.
 *
 * A refresh without `--source` reads a pack marked custom from its recorded
 * location alone, with an explicit `--ref` or `--packs-path` replacing the
 * recorded ref or folder for that call; a location that cannot supply the pack
 * is a refusal that names it, never a reason to take a same-named pack from a
 * catalog. An unmarked pack refreshes from the catalog, whatever location it
 * records. The programmatic calls read an explicit `source` as a built-in root
 * unless their caller says `custom`, so a caller pinned to a previewed commit
 * keeps its intent.
 *
 * This is core engine plumbing (the "lego baseplate"): it copies a pack's
 * `dude-pack-<name>-*` artifacts into `.github/`, records the install in
 * `.dude/metadata/profile.md`, and removes exactly what it installed. The
 * `dude-pack-*` namespace is preserved across `@dude upgrade`, so installed
 * packs survive core refreshes.
 *
 * A pack `agents/<stem>.agent.md` source is not copied: it is projected into
 * one Copilot profile (`.github/agents/<stem>.agent.md`) through the packaged
 * renderer. Removal deletes exactly the recorded destination without
 * reprojecting anything.
 *
 * A local folder is read in place. A remote source is acquired by
 * `lib/pack-acquisition.mjs` into a new temporary folder for each call: a public
 * GitHub repository over HTTPS (only the manifests to list, only the selected pack
 * to stage), any other host by a whole Git clone. Each caller removes that folder
 * once it has read it, before it answers or writes. A GitHub read is anonymous
 * unless its caller passes explicit `access`, which only GitHub's API requests
 * carry; the command line passes none, and no token is read from the environment.
 * A read GitHub refused for a rate limit or a rejected access says so in its
 * failure's `reason`.
 *
 * Dependency-free ESM. Targets Node >= 24. Run `node compose.mjs --help`.
 *
 * Commands:
 *   list                 available packs (local catalog, or fetched from the
 *                        bundle's upstream source) + installed flag
 *   status               installed packs (from profile)
 *   add <name>           install pack <name> into .github/ (local catalog, or
 *                        fetched from the bundle's upstream source when absent)
 *   remove <name>        uninstall pack <name> (delete what was installed)
 *   refresh <name>       update an installed pack's .github/ projection from its
 *                        current authoritative source in one transaction
 *   verify               temp-install + lint every local catalog pack (source lint)
 *
 * Flags:
 *   --root <dir>        bundle root (default: cwd). `.github` lives at <root>/.github
 *   --packs-path <path> catalog folder relative to a repository root, for this
 *                       invocation only (default: the manifest's packs_path,
 *                       else `packs`); for a custom source, or a custom pack's
 *                       recorded location, the folder to read below that
 *                       local folder or repository's root.
 *                       list, add, refresh, and verify only
 *   --library <dir>     local catalog directory, read as given in place of
 *                       <root>/<catalog folder>; ignored with an explicit source
 *                       and for a custom pack's refresh
 *   --source <loc>      list, add, and refresh: a custom source, a folder or
 *                       repository URL read as given (see above). An explicit
 *                       source is exclusive: the local catalog is skipped,
 *                       and nothing else is tried if it lacks the folder or
 *                       the pack, or cannot be fetched
 *   --ref <ref>         ref for source resolution (default: a folder URL's
 *                       ref, a custom pack's recorded ref, the manifest's for
 *                       its upstream, else main)
 *   --no-fetch          never fetch; read only a local catalog or folder
 *   --json              machine-readable output
 *   --force             overwrite existing destination files on add
 *
 * Exit codes: 0 ok, 1 usage error, 2 operation error.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { belongsToPack } from '../dude-engine/lib/ownership.mjs';
import {
  PACK_NAME_RE,
  parseProfileDocument,
  resolveProfileArtifact,
  serializeProfileDocument,
} from '../dude-engine/lib/profile.mjs';
import {
  parsePackApps,
  parsePackManifestMetadata,
  parseRequiredTools,
  USE_CASE_ID_RE,
} from '../dude-engine/lib/pack-manifest.mjs';
import { validatePackAppDirectory } from '../dude-engine/lib/pack-app.mjs';
import { normalizePacksPath, readProjectPacksPath, resolvePackCatalog } from '../dude-engine/lib/pack-catalog.mjs';
import { normalizePath } from '../dude-engine/lib/text.mjs';
import {
  WORKSPACE_PATHS,
  resolveMutationPath,
} from '../dude-engine/lib/workspace-paths.mjs';

const COPY_DIRS = ['agents', 'skills', 'instructions', 'prompts', 'apps'];
const AGENT_SOURCE_SUFFIX = '.agent.md';

/**
 * Every location a pack can install into. Named once here so `verify` copies
 * and sweeps the same set the installer writes.
 * @type {readonly string[]}
 */
const PACK_INSTALL_LOCATIONS = Object.freeze([
  '.github/agents',
  '.github/skills',
  '.github/instructions',
  '.github/prompts',
  '.github/apps',
]);

/**
 * How an add preview names each artifact category: its kind, and the suffix
 * its destination name drops.
 * @type {Readonly<Record<string, readonly [string, string]>>}
 */
const PREVIEW_KINDS = Object.freeze({
  agents: ['Agent', AGENT_SOURCE_SUFFIX],
  skills: ['Skill', ''],
  prompts: ['Prompt', '.prompt.md'],
  instructions: ['Instructions', '.instructions.md'],
  apps: ['App', ''],
});

/** @typedef {{ kind: string, srcAbs: string, destRel: string, name: string }} PackArtifact */
/** @typedef {{ artifact: PackArtifact, destRel: string, stagedAbs: string }} StagedArtifact */
/** A pack's recorded install source: built-in (unmarked) or custom (`custom: true`). @typedef {import('../dude-engine/lib/profile.mjs').ProfileSource} SourceIdentity */
/** One pack at a custom location, or a folder of direct pack folders. @typedef {'pack' | 'catalog'} Layout */
/** @typedef {{ files: string[], source: SourceIdentity, exclude_apps?: true }} ProfileEntry */
/** @typedef {{ installed: Record<string, ProfileEntry> }} Profile */
/** Explicit GitHub API access a caller may pass; the command line never does. @typedef {import('../dude-engine/lib/github-content.mjs').GitHubAccess} GitHubAccess */
/** Why GitHub refused a remote read, when a caller acts on it. @typedef {'rate_limited' | 'credential_rejected'} RefusalReason */

/* ------------------------------------------------------------------ utils */

/** @param {string} p @returns {string} */
function rel(p) {
  return String(p).replace(/\\/g, '/').replace(/^\.\//, '');
}

/** @param {string} abs @returns {boolean} */
function exists(abs) {
  try {
    fs.statSync(abs);
    return true;
  } catch {
    return false;
  }
}

/** @param {string} abs @returns {boolean} */
function isDir(abs) {
  try {
    return fs.statSync(abs).isDirectory();
  } catch {
    return false;
  }
}

/** @param {string} dir */
function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

/**
 * Recursively copy a file or directory.
 * @param {string} src
 * @param {string} dest
 */
function copyRecursive(src, dest) {
  const stat = fs.lstatSync(src);
  if (stat.isSymbolicLink()) {
    throw new Error(`refusing to copy symbolic link: ${src}`);
  }
  if (stat.isDirectory()) {
    ensureDir(dest);
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
      copyRecursive(path.join(src, entry.name), path.join(dest, entry.name));
    }
  } else if (stat.isFile()) {
    ensureDir(path.dirname(dest));
    fs.copyFileSync(src, dest);
  } else {
    throw new Error(`refusing to copy unsupported filesystem entry: ${src}`);
  }
}

/** @param {string} abs */
function removePath(abs) {
  fs.rmSync(abs, { recursive: true, force: true });
}

/**
 * Whether a command resolves on this process's PATH: an executable file in a
 * PATH folder, tried with each PATHEXT extension on Windows.
 * @param {string} tool
 * @returns {boolean}
 */
function toolOnPath(tool) {
  const extensions = process.platform === 'win32'
    ? (process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean)
    : [''];
  for (const folder of (process.env.PATH || '').split(path.delimiter).filter(Boolean)) {
    for (const extension of extensions) {
      const candidate = path.join(folder, `${tool}${extension}`);
      try {
        fs.accessSync(candidate, fs.constants.X_OK);
        if (fs.statSync(candidate).isFile()) return true;
      } catch {
        // not in this folder
      }
    }
  }
  return false;
}

/**
 * Read only the optional top-level pack name needed for the source-directory
 * check. This deliberately does not interpret discovery metadata.
 * @param {string} text
 * @returns {string | null}
 */
function frontmatterName(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!match) return null;
  const line = match[1].split(/\r?\n/).find((candidate) => /^name\s*:/.test(candidate));
  if (!line) return null;
  return line
    .replace(/^name\s*:/, '')
    .trim()
    .replace(/^["']|["']$/g, '');
}

/* ---------------------------------------------------------------- profile */

/**
 * @param {string} root
 * @returns {string}
 */
function profilePath(root) {
  return path.join(root, ...WORKSPACE_PATHS.PROFILE.split('/'));
}

/**
 * The install profile's exact bytes, or null when it is absent.
 * @param {string} root
 * @returns {Buffer | null}
 */
function readProfileBytes(root) {
  const p = profilePath(root);
  if (!exists(p)) return null;
  if (fs.lstatSync(p).isSymbolicLink()) throw new Error(`${WORKSPACE_PATHS.PROFILE} must not be a symbolic link`);
  return fs.readFileSync(p);
}

/**
 * The strictly validated install profile and the exact bytes it was read from
 * (null when absent): the basis a later answer or write must still match. A
 * missing profile represents a bundle with no installed packs; malformed
 * content never does.
 * @param {string} root
 * @returns {{ profile: Profile, bytes: Buffer | null }}
 */
function readProfileBasis(root) {
  const bytes = readProfileBytes(root);
  return { profile: bytes === null ? { installed: {} } : parseProfileDocument(bytes, { root }), bytes };
}

/**
 * Read and strictly validate the install profile.
 * @param {string} root
 * @returns {Profile}
 */
function readProfile(root) {
  return readProfileBasis(root).profile;
}

/** @param {string} root @returns {{ profile: Profile, bytes: Buffer | null } | { error: string }} */
function loadProfile(root) {
  try {
    return readProfileBasis(root);
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Whether the profile still has exactly the bytes read as `basis`, or is still
 * absent when absence was read.
 * @param {string} root
 * @param {Buffer | null} basis
 * @returns {boolean}
 */
function profileUnchanged(root, basis) {
  const current = readProfileBytes(root);
  return current === null || basis === null ? current === basis : basis.equals(current);
}

/** @param {string} root @param {Profile} profile @returns {string} */
function serializeProfile(root, profile) {
  return serializeProfileDocument(profile, { root });
}

/** @param {string} root @param {string} relPath @param {string} body */
function writeProfileDocumentAt(root, relPath, body) {
  const target = resolveMutationPath(root, relPath);
  ensureDir(path.dirname(target));
  const nonce = `${process.pid}-${crypto.randomUUID()}`;
  const temporary = `${target}.tmp-${nonce}`;
  const backup = `${target}.backup-${nonce}`;
  const hadProfile = exists(target);
  try {
    fs.writeFileSync(temporary, body);
    if (hadProfile) fs.renameSync(target, backup);
    try {
      fs.renameSync(temporary, target);
    } catch (error) {
      if (hadProfile) fs.renameSync(backup, target);
      throw error;
    }
    if (hadProfile) removePath(backup);
  } finally {
    removePath(temporary);
  }
}

/** @param {string} root @param {string} body */
function writeProfileDocument(root, body) {
  writeProfileDocumentAt(root, WORKSPACE_PATHS.PROFILE, body);
}

/* ------------------------------------------------------------------ catalog */

/**
 * The catalog folder one catalog-dependent call selects, relative to whichever
 * built-in root it is read beneath: `packsPath` for this call alone, else the
 * project's `packs_path`, else `packs`. The project's setting is read and
 * checked even when the call overrides it or reads a custom source, so an
 * invalid or unreadable setting is refused rather than replaced. `explicitPath`
 * is the call's own `packsPath` alone, the only folder a custom source is ever
 * read below. Nothing here reads a catalog. An invalid `packsPath` is a usage
 * error (code 1); a project setting that cannot be used is an operation error
 * (code 2).
 * @param {string} root
 * @param {string | undefined} packsPath
 * @returns {{ packsPath: string, explicitPath: string | undefined } | { code: 1 | 2, error: string }}
 */
function selectPacksPath(root, packsPath) {
  /** @type {string | undefined} */
  let override;
  if (packsPath !== undefined) {
    try {
      override = normalizePacksPath(packsPath, 'packsPath');
    } catch (error) {
      return { code: 1, error: error instanceof Error ? error.message : String(error) };
    }
  }
  try {
    const configured = readProjectPacksPath(root);
    return { packsPath: override ?? configured, explicitPath: override };
  } catch (error) {
    return { code: 2, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * The local catalog a call without an explicit source tries first: an explicit
 * `library` directory, read as given, or the selected catalog folder beneath the
 * bundle root. The latter is resolved with the shared path-safety checks, which
 * refuse a symbolic link or a non-directory on the way to it rather than follow
 * it. `where` names the searched location for a report; `sourceRoot` is the root
 * the catalog folder was resolved beneath, which an explicit directory lacks.
 * @param {string} root
 * @param {string | undefined} library
 * @param {string} packsPath the selected catalog folder
 * @returns {{ dir: string, where: string, sourceRoot?: string } | { error: string }}
 */
function localCatalog(root, library, packsPath) {
  if (library) return { dir: library, where: `at ${library}` };
  try {
    return { dir: resolvePackCatalog(root, packsPath), where: `in ${root} at ${packsPath}`, sourceRoot: path.resolve(root) };
  } catch (error) {
    return { error: `cannot read the pack catalog in ${root} at ${packsPath}: ${error instanceof Error ? error.message : String(error)}` };
  }
}

/**
 * The selected catalog folder beneath an explicit or configured local source
 * folder, which is read in place from its real location. Below that root the
 * shared path-safety checks apply, as for the bundle's own catalog.
 * @param {string} folder
 * @param {string} packsPath the selected catalog folder
 * @returns {{ dir: string, sourceRoot: string } | { error: string }}
 */
function sourceFolderCatalog(folder, packsPath) {
  try {
    const sourceRoot = fs.realpathSync(folder);
    return { dir: resolvePackCatalog(sourceRoot, packsPath), sourceRoot };
  } catch (error) {
    return { error: `cannot read the pack catalog in ${folder} at ${packsPath}: ${error instanceof Error ? error.message : String(error)}` };
  }
}

/**
 * List available pack names in the catalog (dirs containing pack.md).
 * @param {string} libraryDir
 * @returns {string[]}
 */
function availablePacks(libraryDir) {
  if (!isDir(libraryDir)) return [];
  return fs
    .readdirSync(libraryDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && exists(path.join(libraryDir, e.name, 'pack.md')))
    .map((e) => e.name)
    .sort();
}

/**
 * Enumerate the top-level source entries a pack ships, mapped to their
 * `.github/` destinations.
 * @param {string} packDir
 * @returns {PackArtifact[]}
 */
function packArtifacts(packDir) {
  /** @type {PackArtifact[]} */
  const out = [];
  for (const sub of COPY_DIRS) {
    const subAbs = path.join(packDir, sub);
    if (!exists(subAbs)) continue;
    const subStat = fs.lstatSync(subAbs);
    if (subStat.isSymbolicLink() || !subStat.isDirectory()) {
      throw new Error(`pack artifact category must be a regular directory: ${subAbs}`);
    }
    for (const entry of fs.readdirSync(subAbs, { withFileTypes: true })) {
      // skills/ and apps/ entries are regular non-symlink directories; everything else is a flat file.
      if (sub === 'skills' || sub === 'apps') {
        const label = sub === 'skills' ? 'skill' : 'app';
        if (entry.isSymbolicLink() || !entry.isDirectory()) {
          throw new Error(`pack ${label} must be a regular directory: ${path.join(subAbs, entry.name)}`);
        }
      } else if (!entry.isFile()) {
        throw new Error(`pack ${sub} artifact must be a regular file: ${path.join(subAbs, entry.name)}`);
      }
      out.push({
        kind: sub,
        srcAbs: path.join(subAbs, entry.name),
        destRel: rel(path.join('.github', sub, entry.name)),
        name: entry.name,
      });
    }
  }
  return out.sort((first, second) => first.destRel.localeCompare(second.destRel));
}

/* ------------------------------------------------------------ source fetch */

/**
 * Read the bundle manifest's upstream source pin, if present and usable.
 * @param {string} root
 * @returns {{ source_repo: string, source_ref: string } | null}
 */
function readManifestSource(root) {
  const p = path.join(root, ...WORKSPACE_PATHS.BUNDLE_MANIFEST.split('/'));
  if (!exists(p)) return null;
  const m = /```json\s*\r?\n([\s\S]*?)\r?\n```/.exec(fs.readFileSync(p, 'utf8'));
  if (!m) return null;
  try {
    const o = JSON.parse(m[1]);
    const source_repo = typeof o.source_repo === 'string' ? o.source_repo : '';
    if (!source_repo) return null;
    const source_ref = typeof o.source_ref === 'string' && o.source_ref ? o.source_ref : 'main';
    return { source_repo, source_ref };
  } catch {
    return null;
  }
}

/**
 * The remote acquisition module. It is loaded only when a remote source is read,
 * so local and offline commands, and the Canvas process that imports this module
 * for installed state, never load it.
 */
function loadRemoteAcquisition() {
  return import('./lib/pack-acquisition.mjs');
}

/**
 * Remove the temporary copy a remote resolution acquired, once it has been read.
 * A local folder is read in place and owns none.
 * @param {{ origin: string, dispose?: () => Promise<void> }} resolved
 * @returns {Promise<string>} the failure to report, or '' when nothing is left behind
 */
async function releaseResolved(resolved) {
  if (!resolved.dispose) return '';
  try {
    await resolved.dispose();
    return '';
  } catch (error) {
    return `the temporary copy of ${resolved.origin} could not be removed: ${error instanceof Error ? error.message : String(error)}`;
  }
}

/**
 * A failed acquisition as a resolver answers it: its message, and the reason
 * GitHub refused it when that was a rate limit or a rejected access.
 * @param {unknown} error
 * @returns {{ error: string, reason?: RefusalReason }}
 */
function failedAcquisition(error) {
  const reason = /** @type {any} */ (error)?.reason;
  return {
    error: error instanceof Error ? error.message : String(error),
    ...(reason === 'rate_limited' || reason === 'credential_rejected' ? { reason } : {}),
  };
}

/**
 * A failure's refusal reason, if it has one, as the field a result carries.
 * @param {{ reason?: RefusalReason }} failure
 */
function reasonOf(failure) {
  return failure.reason ? { reason: failure.reason } : {};
}

/* ----------------------------------------------------------- custom sources */

/**
 * A catalog a call resolved, read in place or acquired. `dir` is the folder to
 * enumerate: one pack (`layout: 'pack'`, only at a custom location) or direct
 * pack folders. `sourceRoot` is the root `dir` lies beneath (absent for an
 * explicit `library`), `packsPath` the selected catalog folder below a built-in
 * root, and `sourceIdentity` the source a pack added from it records. An
 * acquired copy carries the `dispose()` its caller must await once it has read it.
 * @typedef {{ dir: string, origin: string, layout: Layout, sourceIdentity: SourceIdentity, sourceRoot?: string, packsPath?: string, dispose?: () => Promise<void> }} ResolvedCatalog
 */

/**
 * A custom source's local folder, read in place from its real location: the
 * folder itself, or with an explicit catalog path the folder that path names
 * below it, resolved with the shared path-safety checks. Neither the project's
 * catalog folder nor its default is ever appended. `display` names the location
 * in a report.
 * @param {string} source an existing folder
 * @param {string | undefined} explicitPath
 * @returns {{ dir: string, sourceRoot: string, display: string } | { error: string }}
 */
function customFolder(source, explicitPath) {
  if (explicitPath === undefined) {
    try {
      const dir = fs.realpathSync(source);
      return { dir, sourceRoot: dir, display: source };
    } catch (error) {
      return { error: `cannot read source ${source}: ${error instanceof Error ? error.message : String(error)}` };
    }
  }
  const folder = sourceFolderCatalog(source, explicitPath);
  if ('error' in folder) return folder;
  if (!isDir(folder.dir)) return { error: `no pack catalog found in ${source} at ${explicitPath}` };
  return { ...folder, display: `${source} at ${explicitPath}` };
}

/**
 * Whether a custom location is one pack, holding its own `pack.md`, or a folder
 * of direct pack folders. A built-in catalog is always the latter.
 * @param {string} dir
 * @returns {Layout}
 */
function customLayout(dir) {
  return exists(path.join(dir, 'pack.md')) ? 'pack' : 'catalog';
}

/**
 * Check that a custom location holding one pack holds the requested pack. Its
 * pack.md must declare the name, which is the pack's only name there: the
 * folder's own name is never used, and neither siblings nor parent are read.
 * @param {string} dir
 * @param {string} name
 * @param {string} display
 * @returns {string} the refusal, or '' when it is the requested pack
 */
function singlePackRefusal(dir, name, display) {
  let declared;
  try {
    declared = frontmatterName(fs.readFileSync(path.join(dir, 'pack.md'), 'utf8'));
  } catch (error) {
    return `cannot read pack.md in source ${display}: ${error instanceof Error ? error.message : String(error)}`;
  }
  if (!declared) return `the pack in source ${display} must declare its name in pack.md`;
  return declared === name ? '' : `pack "${name}" not found in source ${display}, which holds only pack "${declared}"`;
}

/**
 * The remote a custom source names, once the call's explicit choices apply: an
 * explicit `ref` wins over a GitHub folder URL's ref, else `main`; an explicit
 * catalog path replaces the URL's folder; with neither folder, the repository
 * root is read. A local path that is not an existing folder is refused as
 * missing, never handed to Git as a guessed remote. The acquisition module reads
 * the address; nothing is requested here.
 * @param {string} source a source that is not an existing folder
 * @param {string | undefined} ref
 * @param {string | undefined} explicitPath
 * @returns {Promise<{ acquisition: Awaited<ReturnType<typeof loadRemoteAcquisition>>, repository: string, ref: string, folder: string | null, display: string } | { error: string }>}
 */
async function customRemote(source, ref, explicitPath) {
  let acquisition;
  let named;
  try {
    acquisition = await loadRemoteAcquisition();
    named = acquisition.readCustomRemote(source);
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
  if (!named) return { error: `source ${source} is not an existing folder` };
  const selected = ref || named.ref || 'main';
  const folder = explicitPath ?? named.folder;
  return {
    acquisition,
    repository: named.repository,
    ref: selected,
    folder,
    display: `${named.repository} @ ${selected}${folder === null ? '' : ` at ${folder}`}`,
  };
}

/**
 * `resolveSelectedPackDir` for a custom source, which is exclusive and read as
 * given (see `customFolder` and `customRemote`). A location holding one pack
 * must be the requested pack; otherwise the pack is its direct folder `name`.
 * A missing location, name or pack is a refusal, never a reason to read
 * anything else. A pack read from it records the full location, marked custom.
 * @param {{ source: string, explicitPath?: string, name: string, fetch: boolean, ref?: string, trackedRef?: string, access?: GitHubAccess | null }} a
 * @returns {Promise<{ packDir: string, origin: string, sourceIdentity: SourceIdentity, dispose?: () => Promise<void> } | { error: string, reason?: RefusalReason }>}
 */
async function resolveCustomPackDir({ source, explicitPath, name, fetch, ref, trackedRef, access }) {
  if (isDir(source)) {
    const located = customFolder(source, explicitPath);
    if ('error' in located) return located;
    const origin = `source ${located.display}`;
    /** @type {SourceIdentity} */
    const sourceIdentity = { type: 'local', location: located.dir, custom: true };
    if (customLayout(located.dir) === 'pack') {
      const refusal = singlePackRefusal(located.dir, name, located.display);
      return refusal ? { error: refusal } : { packDir: located.dir, origin, sourceIdentity };
    }
    const packDir = path.join(located.dir, name);
    if (isDir(packDir) && exists(path.join(packDir, 'pack.md'))) return { packDir, origin, sourceIdentity };
    return { error: `pack "${name}" not found in source ${located.display}` };
  }
  const remote = await customRemote(source, ref, explicitPath);
  if ('error' in remote) return remote;
  if (fetch === false) {
    // --no-fetch never authorizes reaching a remote, even an explicit one.
    return { error: `pack "${name}" cannot be read from explicit source ${source}: --no-fetch does not fetch it` };
  }
  let acquired;
  try {
    acquired = await remote.acquisition.acquireRemotePack({
      repository: remote.repository, ref: remote.ref, packsPath: remote.folder, custom: true, name, trackedRef, access,
    });
  } catch (error) {
    return failedAcquisition(error);
  }
  const resolved = { packDir: acquired.packDir, origin: remote.display, sourceIdentity: acquired.sourceIdentity, dispose: acquired.dispose };
  const refusal = acquired.layout === 'pack' ? singlePackRefusal(acquired.packDir, name, remote.display) : '';
  if (!refusal) return resolved;
  const released = await releaseResolved(resolved);
  return { error: released ? `${refusal}; ${released}` : refusal };
}

/**
 * `resolveSelectedCatalogDir` for a custom source, read as given and exclusive:
 * `dir` is the location itself.
 * @param {{ source: string, explicitPath?: string, fetch: boolean, ref?: string, access?: GitHubAccess | null }} a
 * @returns {Promise<ResolvedCatalog | { error: string, reason?: RefusalReason }>}
 */
async function resolveCustomCatalogDir({ source, explicitPath, fetch, ref, access }) {
  if (isDir(source)) {
    const located = customFolder(source, explicitPath);
    if ('error' in located) return located;
    return {
      dir: located.dir,
      origin: `source ${located.display}`,
      sourceRoot: located.sourceRoot,
      layout: customLayout(located.dir),
      sourceIdentity: { type: 'local', location: located.dir, custom: true },
    };
  }
  const remote = await customRemote(source, ref, explicitPath);
  if ('error' in remote) return remote;
  if (fetch === false) {
    // --no-fetch never authorizes reaching a remote, even an explicit one.
    return { error: `explicit source ${source} cannot be listed: --no-fetch does not fetch it` };
  }
  try {
    const acquired = await remote.acquisition.acquireRemoteCatalog({
      repository: remote.repository, ref: remote.ref, packsPath: remote.folder, custom: true, access,
    });
    return {
      dir: acquired.catalogDir,
      origin: remote.display,
      sourceRoot: acquired.sourceRoot,
      layout: acquired.layout,
      sourceIdentity: acquired.sourceIdentity,
      dispose: acquired.dispose,
    };
  } catch (error) {
    return failedAcquisition(error);
  }
}

/**
 * The read a refresh makes for a pack marked custom when its caller names no
 * source: the full location its record names, never a catalog. A folder is
 * read in place, and a repository at its recorded folder (the root when it
 * names none) and tracked ref, never at the commit it last resolved. The call's
 * explicit `ref` and catalog path replace the recorded ones for this read, as
 * they would beside that location given as `--source`. `where` names the
 * location in a refusal, and `refusal` says why it cannot be read at all: a
 * recorded folder that is gone is missing, never handed to Git as a guessed
 * remote, and `--no-fetch` never reaches a remote.
 * @param {SourceIdentity} recorded a source marked custom
 * @param {{ ref?: string, explicitPath?: string, fetch: boolean }} call
 * @returns {{ source: string, ref?: string, explicitPath?: string, where: string, refusal: string }}
 */
function recordedCustomRead(recorded, { ref, explicitPath, fetch }) {
  if (recorded.type === 'local') {
    return {
      source: recorded.location,
      explicitPath,
      where: explicitPath === undefined ? recorded.location : `${recorded.location} at ${explicitPath}`,
      refusal: isDir(recorded.location) ? '' : 'it is not an existing folder',
    };
  }
  const selected = ref || recorded.requested_ref;
  const folder = explicitPath ?? recorded.folder;
  return {
    source: recorded.repository,
    ref: selected,
    explicitPath: folder,
    where: `${recorded.repository} @ ${selected}${folder === undefined ? '' : ` at ${folder}`}`,
    refusal: fetch === false ? '--no-fetch does not fetch it' : '',
  };
}

/* ---------------------------------------------------------------- resolving */

/**
 * Resolve a pack's source directory. An explicit `source` is exclusive: only
 * that root and ref are consulted, so the local catalog never preempts it, and
 * nothing else is tried when it lacks the catalog or the pack, or cannot be
 * fetched. Without one, prefer the local catalog, then fall back to the
 * bundle's configured upstream source, so a pack can be installed even when the
 * catalog is not vendored locally. `--no-fetch` (`fetch: false`) never reaches
 * a remote, explicit or configured.
 *
 * Every built-in root is read at the same catalog folder: `packsPath` for this
 * call, else the project's `packs_path`, else `packs` (see `selectPacksPath`).
 * An explicit `library` replaces only the local candidate. Without `custom`, an
 * explicit `source` is such a built-in root, as a caller pinned to the upstream
 * at a previewed commit reads it. A `custom` source is read as given instead
 * (see `resolveCustomPackDir`), and needs one. A missing catalog is reported
 * with the source and folder that were searched, never answered from another
 * folder. `trackedRef` is the ref a remote's record tracks when `ref` pins the
 * read to another, such as a previewed commit.
 *
 * A local folder is read in place. A remote source is acquired anew for this
 * call, at one resolved commit, into a temporary folder that the caller must
 * release with `dispose()` once it has read the pack. A failed acquisition owns
 * nothing to release: its error is returned as it was reported, including one
 * that names material it had to keep, with the reason GitHub refused it, if any.
 * Explicit `access` reaches only a GitHub source's API requests.
 * @param {{ root: string, library?: string, packsPath?: string, name: string, fetch: boolean, source?: string, ref?: string, custom?: boolean, trackedRef?: string, access?: GitHubAccess | null }} a
 * @returns {Promise<{ packDir: string, origin: string, sourceIdentity: SourceIdentity, dispose?: () => Promise<void> } | { error: string, reason?: RefusalReason }>}
 */
async function resolvePackDir(a) {
  const selection = selectPacksPath(a.root, a.packsPath);
  if ('error' in selection) return { error: selection.error };
  return resolveSelectedPackDir({ ...a, packsPath: selection.packsPath, explicitPath: selection.explicitPath });
}

/**
 * `resolvePackDir` at a catalog folder the caller has already selected.
 * `explicitPath` is the call's own catalog path alone (see `selectPacksPath`).
 * @param {{ root: string, library?: string, packsPath: string, explicitPath?: string, name: string, fetch: boolean, source?: string, ref?: string, custom?: boolean, trackedRef?: string, access?: GitHubAccess | null }} a
 * @returns {Promise<{ packDir: string, origin: string, sourceIdentity: SourceIdentity, dispose?: () => Promise<void> } | { error: string, reason?: RefusalReason }>}
 */
async function resolveSelectedPackDir({ root, library, packsPath, explicitPath, name, fetch, source, ref, custom, trackedRef, access }) {
  if (custom) {
    return source
      ? resolveCustomPackDir({ source, explicitPath, name, fetch, ref, trackedRef, access })
      : { error: 'a custom source needs an explicit location' };
  }
  /** @type {{ dir: string, where: string } | null} */
  let local = null;
  if (!source) {
    const candidate = localCatalog(root, library, packsPath);
    if ('error' in candidate) return { error: candidate.error };
    local = candidate;
    if (isDir(local.dir)) {
      const localDir = path.join(local.dir, name);
      if (isDir(localDir) && exists(path.join(localDir, 'pack.md'))) {
        return {
          packDir: localDir,
          origin: 'local',
          sourceIdentity: { type: 'local', location: fs.realpathSync(local.dir) },
        };
      }
      if (fetch === false) {
        return { error: `pack not found in catalog: ${rel(localDir)}` };
      }
    } else if (fetch === false) {
      return { error: `no pack catalog found ${local.where}; --no-fetch does not read the upstream source` };
    }
  } else if (fetch === false && !isDir(source)) {
    // --no-fetch never authorizes reaching a remote, even an explicit one.
    return { error: `pack "${name}" cannot be read from explicit source ${source}: --no-fetch does not fetch it` };
  }
  let src = source || '';
  let sref = ref || '';
  if (!src) {
    const man = readManifestSource(root);
    if (man) {
      src = man.source_repo;
      if (!sref) sref = man.source_ref;
    }
  }
  if (!src) {
    const searched = local && !isDir(local.dir)
      ? `no pack catalog found ${local.where}`
      : `pack "${name}" is not in the local catalog ${local?.where ?? ''}`;
    return {
      error: `${searched} and no upstream source is configured (seed ${WORKSPACE_PATHS.BUNDLE_MANIFEST} or pass --source)`,
    };
  }
  if (!sref) sref = 'main';
  if (isDir(src)) {
    const folder = sourceFolderCatalog(src, packsPath);
    if ('error' in folder) return { error: folder.error };
    if (!isDir(folder.dir)) return { error: `no pack catalog found in ${src} at ${packsPath}` };
    const packDir = path.join(folder.dir, name);
    if (isDir(packDir) && exists(path.join(packDir, 'pack.md'))) {
      return { packDir, origin: `source ${src}`, sourceIdentity: { type: 'local', location: folder.sourceRoot } };
    }
    return { error: `pack "${name}" not found in source ${src} at ${packsPath}` };
  }
  try {
    const { acquireRemotePack } = await loadRemoteAcquisition();
    const acquired = await acquireRemotePack({ repository: src, ref: sref, name, packsPath, trackedRef, access });
    return {
      packDir: acquired.packDir,
      origin: `${src} @ ${sref}`,
      sourceIdentity: acquired.sourceIdentity,
      dispose: acquired.dispose,
    };
  } catch (error) {
    return failedAcquisition(error);
  }
}

/**
 * Resolve the catalog directory to enumerate for `list`. An explicit `source`
 * is exclusive: the local catalog is skipped, and a fetch or missing-catalog
 * failure is returned to the caller rather than answered from anywhere else.
 * Without one, prefer the local catalog when the bundle vendors one; otherwise
 * (a released core ships no catalog) fall back to the bundle's configured
 * upstream source so `list` can still show installable packs. A catalog that no
 * permitted read finds is reported with the source and folder searched, never
 * answered as an empty list; an existing empty catalog is an empty list.
 *
 * Every built-in root is read at the same catalog folder, selected as
 * `resolvePackDir` selects it, and an explicit `library` replaces only the
 * local candidate. Except for that explicit directory, the answer names the
 * root the catalog was resolved beneath as `sourceRoot`, with the selected
 * `packsPath`: the bundle root, a local source folder's real location, a
 * clone's checkout, or a GitHub acquisition's temporary root. `dir` is that
 * folder beneath it. A `custom` source is read as given (see `resolvePackDir`):
 * `dir` is the location itself, one pack or a folder of packs, beneath its
 * `sourceRoot`. Every answer says which (`layout`) and carries the
 * `sourceIdentity` a pack added from it records, so a caller can enumerate it
 * with `listResolvedCatalog`, and match it, without reading it again.
 *
 * A remote catalog is acquired anew for this call into a temporary folder that
 * the caller must release with `dispose()` once it has read the catalog. A failed
 * acquisition answers its error and the reason GitHub refused it, if any.
 * Explicit `access` reaches only a GitHub source's API requests.
 * @param {{ root: string, library?: string, packsPath?: string, fetch: boolean, source?: string, ref?: string, custom?: boolean, access?: GitHubAccess | null }} a
 * @returns {Promise<ResolvedCatalog | { error: string, reason?: RefusalReason }>}
 */
async function resolveCatalogDir(a) {
  const selection = selectPacksPath(a.root, a.packsPath);
  if ('error' in selection) return { error: selection.error };
  return resolveSelectedCatalogDir({ ...a, packsPath: selection.packsPath, explicitPath: selection.explicitPath });
}

/**
 * `resolveCatalogDir` at a catalog folder the caller has already selected.
 * `explicitPath` is the call's own catalog path alone (see `selectPacksPath`).
 * @param {{ root: string, library?: string, packsPath: string, explicitPath?: string, fetch: boolean, source?: string, ref?: string, custom?: boolean, access?: GitHubAccess | null }} a
 * @returns {Promise<ResolvedCatalog | { error: string, reason?: RefusalReason }>}
 */
async function resolveSelectedCatalogDir({ root, library, packsPath, explicitPath, fetch, source, ref, custom, access }) {
  if (custom) {
    return source
      ? resolveCustomCatalogDir({ source, explicitPath, fetch, ref, access })
      : { error: 'a custom source needs an explicit location' };
  }
  /** @type {{ dir: string, where: string } | null} */
  let local = null;
  if (!source) {
    const candidate = localCatalog(root, library, packsPath);
    if ('error' in candidate) return { error: candidate.error };
    local = candidate;
    if (isDir(candidate.dir)) {
      let location;
      try {
        location = fs.realpathSync(candidate.dir);
      } catch (error) {
        return { error: `cannot read the pack catalog ${candidate.where}: ${error instanceof Error ? error.message : String(error)}` };
      }
      return {
        dir: candidate.dir,
        origin: 'local',
        layout: 'catalog',
        sourceIdentity: { type: 'local', location },
        ...(candidate.sourceRoot ? { sourceRoot: candidate.sourceRoot, packsPath } : {}),
      };
    }
    if (fetch === false) {
      return { error: `no pack catalog found ${candidate.where}; --no-fetch does not read the upstream source` };
    }
  } else if (fetch === false && !isDir(source)) {
    // --no-fetch never authorizes reaching a remote, even an explicit one.
    return { error: `explicit source ${source} cannot be listed: --no-fetch does not fetch it` };
  }
  let src = source || '';
  let sref = ref || '';
  if (!src) {
    const man = readManifestSource(root);
    if (man) {
      src = man.source_repo;
      if (!sref) sref = man.source_ref;
    }
  }
  if (!src) {
    return {
      error: `no pack catalog found ${local?.where ?? ''} and no upstream source is configured (seed ${WORKSPACE_PATHS.BUNDLE_MANIFEST} or pass --source)`,
    };
  }
  if (!sref) sref = 'main';
  if (isDir(src)) {
    const folder = sourceFolderCatalog(src, packsPath);
    if ('error' in folder) return { error: folder.error };
    if (!isDir(folder.dir)) return { error: `no pack catalog found in ${src} at ${packsPath}` };
    return {
      dir: folder.dir,
      origin: `source ${src}`,
      sourceRoot: folder.sourceRoot,
      packsPath,
      layout: 'catalog',
      sourceIdentity: { type: 'local', location: folder.sourceRoot },
    };
  }
  try {
    const { acquireRemoteCatalog } = await loadRemoteAcquisition();
    const acquired = await acquireRemoteCatalog({ repository: src, ref: sref, packsPath, access });
    return {
      dir: acquired.catalogDir,
      origin: `${src} @ ${sref}`,
      sourceRoot: acquired.sourceRoot,
      packsPath,
      layout: 'catalog',
      sourceIdentity: acquired.sourceIdentity,
      dispose: acquired.dispose,
    };
  } catch (error) {
    return failedAcquisition(error);
  }
}

/** @param {string} root */
function profileVerificationDiagnostic(root) {
  const p = profilePath(root);
  if (!exists(p)) return { status: 'absent' };
  try {
    readProfile(root);
    return { status: 'valid', path: WORKSPACE_PATHS.PROFILE };
  } catch (error) {
    return { status: 'invalid', path: WORKSPACE_PATHS.PROFILE, conflicts: [error instanceof Error ? error.message : String(error)] };
  }
}

/**
 * Import one direct packaged dependency from its current bytes. The content key
 * prevents an earlier import of that entry module from masking its replacement
 * at the same path; its static dependencies retain Node's usual cache semantics.
 * @param {string} modulePath
 * @param {string} label
 */
async function importPackagedModule(modulePath, label) {
  let bytes;
  try {
    bytes = fs.readFileSync(modulePath);
  } catch (error) {
    throw new Error(`cannot load packaged ${label} '${modulePath}': ${error instanceof Error ? error.message : String(error)}`);
  }
  const key = crypto.createHash('sha256').update(bytes).digest('hex');
  try {
    return await import(`${pathToFileURL(modulePath).href}?sha256=${key}`);
  } catch (error) {
    throw new Error(`cannot load packaged ${label} '${modulePath}': ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Load rendering dependencies only for commands that create profiles.
 * @param {string} root
 */
async function loadProjectionDependencies(root) {
  const engineRoot = path.resolve(root, '.github', 'skills', 'dude-engine');
  const mapPath = path.join(engineRoot, 'lib', 'agent-model-map.mjs');
  const projectionPath = path.join(engineRoot, 'lib', 'agent-projection.mjs');
  const modelMap = await importPackagedModule(mapPath, 'agent model loader');
  if (typeof modelMap.loadAgentModelConfig !== 'function') {
    throw new Error(`packaged agent model loader '${mapPath}' has no loadAgentModelConfig export`);
  }
  const configPath = path.resolve(engineRoot, 'config', 'agent-models.json');
  const config = modelMap.loadAgentModelConfig(configPath);

  const projection = await importPackagedModule(projectionPath, 'Copilot renderer');
  for (const name of ['parseAgentSource', 'validateAgentSet', 'copilotAgentPath', 'renderCopilotAgent']) {
    if (typeof projection[name] !== 'function') {
      throw new Error(`packaged Copilot renderer '${projectionPath}' has no ${name} export`);
    }
  }
  return { config, ...projection };
}

/* ----------------------------------------------------------------- commands */

/**
 * @param {{ kind: string, destRel: string, name: string }} artifact
 * @param {string} packName
 * @returns {boolean} true when this artifact's direct destination carries the
 *   pack namespace on its own stem.
 */
function artifactInNamespace(artifact, packName) {
  if (artifact.kind === 'agents' && !artifact.name.endsWith(AGENT_SOURCE_SUFFIX)) return false;
  if (artifact.kind === 'instructions' && !artifact.name.endsWith('.instructions.md')) return false;
  if (artifact.kind === 'prompts' && !artifact.name.endsWith('.prompt.md')) return false;
  if (artifact.kind === 'apps' && artifact.name.length <= `dude-pack-${packName}-`.length) return false;
  return belongsToPack(artifact.destRel, packName);
}

/**
 * Stage a pack's current source shape into a fresh temp directory. Source-shape
 * only: it resolves the pack source, matches the
 * manifest name, enumerates and namespace-checks the artifacts, validates the
 * agent set, projects/copies each artifact into `<stageRoot>/install`, and
 * returns the source identity and direct destinations. It owns no profile, collision, conflict,
 * or transaction policy — the caller does.
 *
 * The temp directory is created via `mkdtempSync(stagePrefix)` only after every
 * pre-stage validation passes, so an invalid source never creates a stage
 * directory. On success the caller owns cleanup of the returned `stageRoot`; on
 * a staging failure the helper removes its own stage directory before returning.
 * A remote source's acquired copy is removed before this returns, whether the
 * pack staged or not, so it never outlives the call or reaches a transaction.
 * The returned `manifest` is the pack's `pack.md` text, for a caller that reads
 * more of it after that copy is gone. Explicit `access` reaches only a GitHub
 * source's API requests, and a failed acquisition keeps its refusal reason.
 * `packsPath` is the catalog folder the caller already selected, and
 * `explicitPath`, `custom` and `trackedRef` are as `resolveSelectedPackDir`
 * reads them.
 * @param {{ root: string, library?: string, packsPath: string, explicitPath?: string, name: string, projection: any, stagePrefix: string, fetch?: boolean, source?: string, ref?: string, custom?: boolean, trackedRef?: string, access?: GitHubAccess | null, validateDiscoveryMetadata?: boolean, includeApps?: boolean, appsOnly?: boolean }} args
 * @returns {Promise<{ origin: string, sourceIdentity: SourceIdentity, staged: StagedArtifact[], stageRoot: string, manifest: string, availableApps: { dirName: string, name: string }[], appManifests: Map<string, import('../dude-engine/lib/pack-app.mjs').PackAppManifest> } | { error: string, reason?: RefusalReason }>}
 */
async function stagePackFromSource({
  root,
  library,
  packsPath,
  explicitPath,
  name,
  projection,
  stagePrefix,
  fetch = true,
  source,
  ref,
  custom,
  trackedRef,
  access,
  validateDiscoveryMetadata = true,
  includeApps = true,
  appsOnly = false,
}) {
  const resolved = await resolveSelectedPackDir({
    root, library, packsPath, explicitPath, name, fetch, source, ref, custom, trackedRef, access,
  });
  if ('error' in resolved) {
    return { error: resolved.error, ...reasonOf(resolved) };
  }
  /** @type {Awaited<ReturnType<typeof stagePackFromSource>>} */
  let staged;
  try {
    staged = stageResolvedPack(resolved, {
      name,
      projection,
      stagePrefix,
      validateDiscoveryMetadata,
      includeApps,
      appsOnly,
    });
  } catch (error) {
    staged = { error: error instanceof Error ? error.message : String(error) };
  }
  const released = await releaseResolved(resolved);
  if (!released) return staged;
  if (!('error' in staged)) removePath(staged.stageRoot);
  return { error: 'error' in staged ? `${staged.error}; ${released}` : released };
}

/**
 * The synchronous part of staging, over a resolved pack directory.
 * @param {{ packDir: string, origin: string, sourceIdentity: SourceIdentity }} resolved
 * @param {{ name: string, projection: any, stagePrefix: string, validateDiscoveryMetadata: boolean, includeApps?: boolean, appsOnly?: boolean }} options
 * @returns {{ origin: string, sourceIdentity: SourceIdentity, staged: StagedArtifact[], stageRoot: string, manifest: string, availableApps: { dirName: string, name: string }[], appManifests: Map<string, import('../dude-engine/lib/pack-app.mjs').PackAppManifest> } | { error: string }}
 */
function stageResolvedPack(
  { packDir, origin, sourceIdentity },
  { name, projection, stagePrefix, validateDiscoveryMetadata, includeApps = true, appsOnly = false },
) {
  let manifest;
  let manifestName;
  if (validateDiscoveryMetadata) {
    try {
      manifest = fs.readFileSync(path.join(packDir, 'pack.md'), 'utf8');
      manifestName = parsePackManifestMetadata(manifest).name;
    } catch (error) {
      return {
        error: `pack "${name}" has invalid metadata: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  } else {
    manifest = fs.readFileSync(path.join(packDir, 'pack.md'), 'utf8');
    manifestName = frontmatterName(manifest);
  }
  if (manifestName && manifestName !== name) {
    return { error: `pack.md name "${manifestName}" does not match directory "${name}"` };
  }

  let declaredApps;
  try {
    declaredApps = parsePackApps(manifest);
  } catch (error) {
    return {
      error: `pack "${name}" has invalid provides.apps: ${error instanceof Error ? error.message : String(error)}`,
    };
  }

  let artifacts;
  try {
    artifacts = packArtifacts(packDir);
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
  for (const artifact of artifacts) {
    if (!artifactInNamespace(artifact, name)) {
      return { error: `artifact "${artifact.destRel}" is outside the approved namespace and ownership rules for pack "${name}"` };
    }
  }

  const shippedApps = artifacts
    .filter((artifact) => artifact.kind === 'apps')
    .map((artifact) => artifact.name)
    .sort();
  if (declaredApps.length > 0 || shippedApps.length > 0) {
    const declaredSorted = [...declaredApps].sort();
    const declaredSet = new Set(declaredSorted);
    const shippedSet = new Set(shippedApps);
    const missingFromDisk = declaredSorted.filter((appName) => !shippedSet.has(appName));
    const undeclaredOnDisk = shippedApps.filter((appName) => !declaredSet.has(appName));
    if (missingFromDisk.length > 0 || undeclaredOnDisk.length > 0) {
      const parts = [];
      if (missingFromDisk.length > 0) {
        parts.push(`declared in pack.md provides.apps but missing from apps/: ${missingFromDisk.join(', ')}`);
      }
      if (undeclaredOnDisk.length > 0) {
        parts.push(`present in apps/ but missing from pack.md provides.apps: ${undeclaredOnDisk.join(', ')}`);
      }
      return { error: `pack "${name}" provides.apps mismatch: ${parts.join('; ')}` };
    }
  }

  if (artifacts.length === 0) {
    return { error: `pack "${name}" ships no installable artifacts` };
  }

  /** @type {{ dirName: string, name: string }[]} */
  const availableApps = [];
  /** @type {Map<string, import('../dude-engine/lib/pack-app.mjs').PackAppManifest>} */
  const appManifests = new Map();
  if (shippedApps.length > 0) {
    const ownSkills = new Set(
      artifacts.filter((artifact) => artifact.kind === 'skills').map((artifact) => artifact.name),
    );
    const ownAgents = new Set(
      artifacts
        .filter((artifact) => artifact.kind === 'agents')
        .map((artifact) => artifact.name.slice(0, -AGENT_SOURCE_SUFFIX.length)),
    );
    const ownPrefix = `dude-pack-${name}-`;
    for (const artifact of artifacts) {
      if (artifact.kind !== 'apps') continue;
      let validated;
      try {
        validated = validatePackAppDirectory(artifact.srcAbs, name, artifact.name);
      } catch (error) {
        return {
          error: `pack "${name}" app "${artifact.name}" is invalid: ${error instanceof Error ? error.message : String(error)}`,
        };
      }
      for (const route of validated.manifest.routes) {
        if (!route.name.startsWith(ownPrefix)) continue;
        const existsInPack = route.kind === 'skill'
          ? ownSkills.has(route.name)
          : ownAgents.has(route.name);
        if (!existsInPack) {
          return {
            error: `pack "${name}" app "${artifact.name}" declares pack-owned ${route.kind} route "${route.name}" that is not shipped by pack "${name}"`,
          };
        }
      }
      availableApps.push({ dirName: artifact.name, name: validated.manifest.name });
      appManifests.set(artifact.destRel, validated.manifest);
    }
    availableApps.sort((a, b) => a.dirName.localeCompare(b.dirName));
  }

  let artifactsToStage;
  if (appsOnly) {
    artifactsToStage = artifacts.filter((artifact) => artifact.kind === 'apps');
    if (artifactsToStage.length === 0) {
      return { error: `pack "${name}" declares no mini-app(s)` };
    }
  } else {
    artifactsToStage = includeApps ? artifacts : artifacts.filter((artifact) => artifact.kind !== 'apps');
    if (!includeApps && artifactsToStage.length === 0) {
      return { error: `pack "${name}" ships only mini-app(s); excluding apps leaves no installable artifacts` };
    }
  }

  const agentRecords = new Map();
  if (!appsOnly) {
    try {
      for (const artifact of artifactsToStage) {
        if (artifact.kind !== 'agents') continue;
        const stem = artifact.name.slice(0, -AGENT_SOURCE_SUFFIX.length);
        agentRecords.set(
          artifact,
          projection.parseAgentSource(fs.readFileSync(artifact.srcAbs), { stem, config: projection.config }),
        );
      }
      projection.validateAgentSet([...agentRecords.values()]);
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }

  // Every pre-stage validation passed; only now create the stage directory so an
  // invalid source never creates one.
  const stageRoot = fs.mkdtempSync(stagePrefix);
  try {
    /** @type {StagedArtifact[]} */
    const staged = [];
    for (const artifact of artifactsToStage) {
      // An `agents` source installs as one rendered Copilot profile; every
      // other kind is copied one-to-one.
      const record = artifact.kind === 'agents' ? agentRecords.get(artifact) : null;
      if (artifact.kind === 'agents' && !record) {
        throw new Error(`agent source '${artifact.name}' was not parsed before staging`);
      }
      const output = record
        ? {
          relPath: projection.copilotAgentPath(record.stem),
          bytes: projection.renderCopilotAgent(record, projection.config),
        }
        : { relPath: artifact.destRel, bytes: null };
      const stagedAbs = path.join(stageRoot, 'install', ...output.relPath.split('/'));
      if (output.bytes) {
        ensureDir(path.dirname(stagedAbs));
        fs.writeFileSync(stagedAbs, output.bytes);
      } else {
        copyRecursive(artifact.srcAbs, stagedAbs);
      }
      if (origin !== 'local') normalizePath(stagedAbs);
      staged.push({ artifact, destRel: output.relPath, stagedAbs });
    }
    return { origin, sourceIdentity, staged, stageRoot, manifest, availableApps, appManifests };
  } catch (error) {
    removePath(stageRoot);
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Prepare an add up to its first write: the name, the catalog folder, the
 * projection dependencies, the profile that authorizes it, the hyphen-prefix
 * guard, and the staged pack. `cmdAdd` and `cmdPreviewAdd` share it, so a
 * preview resolves, stages, and checks what its add would, at the same catalog
 * folder. The caller owns a returned `stageRoot`. A `custom` source is read as
 * given, and the staged source records that full location, marked custom;
 * `trackedRef` is the ref that record tracks when `ref` pins the read to a
 * previewed commit (see `resolvePackDir`).
 * @param {{ root: string, library?: string, packsPath?: string, name: string, fetch?: boolean, source?: string, ref?: string, custom?: boolean, trackedRef?: string, access?: GitHubAccess | null, validateDiscoveryMetadata?: boolean, includeApps?: boolean }} args
 * @returns {Promise<{ ok: boolean, code: number, mutation?: 'none', result?: any, error?: string, reason?: RefusalReason }>}
 */
async function prepareAdd({
  root,
  library,
  packsPath,
  name,
  fetch = true,
  source,
  ref,
  custom,
  trackedRef,
  access,
  validateDiscoveryMetadata = true,
  includeApps = true,
}) {
  if (!PACK_NAME_RE.test(name)) {
    return { ok: false, code: 1, mutation: 'none', error: `invalid pack name: ${name}` };
  }
  if (typeof includeApps !== 'boolean') {
    return { ok: false, code: 1, mutation: 'none', error: 'includeApps must be a boolean' };
  }
  const selection = selectPacksPath(root, packsPath);
  if ('error' in selection) return { ok: false, code: selection.code, mutation: 'none', error: selection.error };
  let projection;
  try {
    projection = await loadProjectionDependencies(root);
    resolveMutationPath(root, WORKSPACE_PATHS.PROFILE);
  } catch (error) {
    return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
  }

  // The exact profile bytes read here, or their absence, authorize this add.
  // Staging can wait on a remote source, so they are compared again before any
  // write, and a changed profile is refused rather than overwritten.
  const loadedProfile = loadProfile(root);
  if ('error' in loadedProfile) return { ok: false, code: 2, mutation: 'none', error: loadedProfile.error };
  const { profile, bytes: authorizedProfileBytes } = loadedProfile;
  if (Object.hasOwn(profile.installed, name)) {
    return { ok: true, code: 0, result: { added: name, files: [], alreadyInstalled: true } };
  }

  // Prefix-collision guard: pack names must not be hyphen-prefixes of one
  // another, because `remove` matches on the `dude-pack-<name>-` prefix. This is
  // a profile-level constraint independent of the pack source, so it runs before
  // any staging (no stage directory is created when a name collides).
  for (const other of Object.keys(profile.installed)) {
    if (name.startsWith(`${other}-`) || other.startsWith(`${name}-`)) {
      return { ok: false, code: 2, mutation: 'none', error: `pack name "${name}" collides with installed pack "${other}" (hyphen-prefix)` };
    }
  }

  const stagedResult = await stagePackFromSource({
    root,
    library,
    packsPath: selection.packsPath,
    explicitPath: selection.explicitPath,
    name,
    projection,
    stagePrefix: path.join(os.tmpdir(), `dude-compose-add-${name}-`),
    fetch,
    source,
    ref,
    custom,
    trackedRef,
    access,
    validateDiscoveryMetadata,
    includeApps,
  });
  if ('error' in stagedResult) {
    return { ok: false, code: 2, mutation: 'none', error: stagedResult.error, ...reasonOf(stagedResult) };
  }
  return {
    ok: true,
    code: 0,
    result: {
      ...stagedResult,
      profile,
      authorizedProfileBytes,
      includeApps,
      files: stagedResult.staged.map((item) => item.destRel).sort(),
    },
  };
}

/**
 * Classify a staged add's destinations against other packs' recorded files and
 * what already exists. `cmdAdd` refuses any conflict and `cmdPreviewAdd` reports
 * them. `force` lets an add replace an existing agent or skill, never an
 * instruction, prompt, or app.
 * @param {{ root: string, name: string, profile: Profile, staged: StagedArtifact[], force: boolean }} args
 * @returns {{ targets: { relPath: string, destination: string, stagedAbs: string }[], conflicts: { relPath: string, reason: string }[] }}
 */
function addTargets({ root, name, profile, staged, force }) {
  const claimedBy = new Map();
  for (const [packName, entry] of Object.entries(profile.installed)) {
    for (const relPath of entry.files) claimedBy.set(relPath, packName);
  }

  /** @type {{ relPath: string, reason: string }[]} */
  const conflicts = [];
  /** @type {{ relPath: string, destination: string, stagedAbs: string }[]} */
  const targets = [];
  for (const item of staged) {
    const { artifact, destRel, stagedAbs } = item;
    const owner = claimedBy.get(destRel);
    if (owner && owner !== name) {
      conflicts.push({ relPath: destRel, reason: `claimed by pack "${owner}"` });
      continue;
    }
    const destination = resolveProfileArtifact(root, destRel, name);
    if (exists(destination)
      && (!force || artifact.kind === 'instructions' || artifact.kind === 'prompts' || artifact.kind === 'apps')) {
      conflicts.push({ relPath: destRel, reason: 'already exists as a core, project, or foreign artifact' });
    }
    targets.push({ relPath: destRel, destination, stagedAbs });
  }
  return { targets, conflicts };
}

/**
 * Install one pack as one transaction. An optional async `beforeWrite` is
 * awaited after staging and before the final recheck and writes; any answer
 * other than `true` writes nothing. Explicit `access` is used only while the pack
 * is acquired, which ends before `beforeWrite` is asked. A `custom` source and
 * `trackedRef` are as `prepareAdd` reads them.
 * @param {{ root: string, library?: string, packsPath?: string, name: string, force: boolean, fetch?: boolean, source?: string, ref?: string, custom?: boolean, trackedRef?: string, access?: GitHubAccess | null, validateDiscoveryMetadata?: boolean, includeApps?: boolean, beforeWrite?: () => Promise<boolean> }} args
 * @returns {Promise<{ ok: boolean, code: number, mutation?: 'none' | 'restored' | 'uncertain', result?: any, error?: string, reason?: RefusalReason }>}
 */
async function cmdAdd({
  root,
  library,
  packsPath,
  name,
  force,
  fetch = true,
  source,
  ref,
  custom,
  trackedRef,
  access,
  validateDiscoveryMetadata = true,
  includeApps = true,
  beforeWrite,
}) {
  /** @type {string | null} */
  let stageRoot = null;
  try {
    const prepared = await prepareAdd({
      root, library, packsPath, name, fetch, source, ref, custom, trackedRef, access, validateDiscoveryMetadata, includeApps,
    });
    if (!prepared.ok || prepared.result.alreadyInstalled) return prepared;
    stageRoot = prepared.result.stageRoot;
    const { origin, sourceIdentity, staged, profile, authorizedProfileBytes, files, includeApps: effectiveIncludeApps } = prepared.result;
    const backupRoot = path.join(stageRoot, 'backup');

    // The optional write gate is the last await, so everything below rechecks
    // what may have changed while it waited.
    if (beforeWrite && (await beforeWrite()) !== true) {
      return { ok: false, code: 2, mutation: 'none', error: `write not confirmed for add of pack "${name}"; refusing add` };
    }

    // From this reauthorization through the profile write nothing awaits, so no
    // other operation in this process can change the profile or a destination
    // between these checks and the writes they authorize.
    const authorityError = reauthorizeAdd(root, name, authorizedProfileBytes);
    if (authorityError) return { ok: false, code: 2, mutation: 'none', error: authorityError };

    const { targets, conflicts } = addTargets({ root, name, profile, staged, force });
    if (conflicts.length > 0) {
      const listed = conflicts.map((conflict) => `${conflict.relPath} (${conflict.reason})`);
      return { ok: false, code: 2, mutation: 'none', error: `destination ownership conflict:\n  ${listed.join('\n  ')}` };
    }

    const nextProfile = structuredClone(profile);
    nextProfile.installed[name] = {
      files,
      source: sourceIdentity,
      ...(effectiveIncludeApps ? {} : { exclude_apps: true }),
    };
    const nextProfileBody = serializeProfile(root, nextProfile);
    // Reauthorization proved the profile still has these bytes (or is absent).
    const previousProfile = authorizedProfileBytes;

    /** @type {{ relPath: string, destination: string, backup: string | null }[]} */
    const applied = [];
    /** @type {Set<string>} */
    const createdParents = new Set();
    for (const target of targets) {
      const parent = path.dirname(target.destination);
      if (!exists(parent)) createdParents.add(parent);
    }
    try {
      // Back up every existing force-overwrite target before the first deletion.
      // A later backup failure therefore leaves every destination untouched.
      const backups = new Map();
      for (const target of targets) {
        if (exists(target.destination)) {
          const backup = path.join(backupRoot, ...target.relPath.split('/'));
          copyRecursive(target.destination, backup);
          backups.set(target.relPath, backup);
        }
      }
      for (const target of targets) {
        const backup = backups.get(target.relPath) ?? null;
        if (backup) {
          removePath(target.destination);
        }
        applied.push({ relPath: target.relPath, destination: target.destination, backup });
        copyRecursive(target.stagedAbs, target.destination);
      }
      writeProfileDocument(root, nextProfileBody);
    } catch (error) {
      /** @type {string[]} */
      const rollbackErrors = [];
      for (const target of [...applied].reverse()) {
        try {
          removePath(target.destination);
          if (target.backup) copyRecursive(target.backup, target.destination);
        } catch (rollbackError) {
          rollbackErrors.push(`${target.relPath}: ${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}`);
        }
      }
      for (const parent of createdParents) {
        try {
          if (isDir(parent) && fs.readdirSync(parent).length === 0) fs.rmdirSync(parent);
        } catch {
          // best effort: empty install root created during rolled-back add
        }
      }
      try {
        if (previousProfile) fs.writeFileSync(profilePath(root), previousProfile);
        else removePath(profilePath(root));
        sweepProfileTransactionResidue(profilePath(root));
      } catch (rollbackError) {
        rollbackErrors.push(`${WORKSPACE_PATHS.PROFILE}: ${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}`);
      }
      if (rollbackErrors.length > 0) {
        return {
          ok: false,
          code: 2,
          mutation: 'uncertain',
          error: `pack add failed (${error instanceof Error ? error.message : String(error)}); rollback failed: ${rollbackErrors.join('; ')}`,
        };
      }
      return { ok: false, code: 2, mutation: 'restored', error: `pack add failed and was rolled back: ${error instanceof Error ? error.message : String(error)}` };
    }

    return { ok: true, code: 0, result: { added: name, files: files.sort(), origin } };
  } catch (error) {
    // The transaction above catches its own failures, so this is before any write.
    return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
  } finally {
    if (stageRoot) removePath(stageRoot);
  }
}

/**
 * Preview an add without writing: `cmdAdd`'s own preparation, profile recheck,
 * and destination checks, reported instead of applied. Conflicts and required
 * tools are reported rather than refused, and the stage is always removed.
 * @param {{ root: string, library?: string, packsPath?: string, name: string, force?: boolean, fetch?: boolean, source?: string, ref?: string, custom?: boolean, trackedRef?: string, access?: GitHubAccess | null, includeApps?: boolean }} args
 * @returns {Promise<{ ok: boolean, code: number, mutation?: 'none', result?: any, error?: string, reason?: RefusalReason }>}
 */
async function cmdPreviewAdd({
  root,
  library,
  packsPath,
  name,
  force = false,
  fetch = true,
  source,
  ref,
  custom,
  trackedRef,
  access,
  includeApps = true,
}) {
  /** @type {string | null} */
  let stageRoot = null;
  try {
    const prepared = await prepareAdd({
      root, library, packsPath, name, fetch, source, ref, custom, trackedRef, access, includeApps,
    });
    if (!prepared.ok) return prepared;
    if (prepared.result.alreadyInstalled) {
      return { ok: false, code: 2, mutation: 'none', error: `pack "${name}" is already installed` };
    }
    stageRoot = prepared.result.stageRoot;
    const {
      sourceIdentity,
      staged,
      profile,
      authorizedProfileBytes,
      files,
      manifest,
      availableApps,
      includeApps: effectiveIncludeApps,
    } = prepared.result;
    const authorityError = reauthorizeAdd(root, name, authorizedProfileBytes);
    if (authorityError) return { ok: false, code: 2, mutation: 'none', error: authorityError };
    const { conflicts } = addTargets({ root, name, profile, staged, force });
    return {
      ok: true,
      code: 0,
      result: {
        items: staged.map(({ artifact, destRel }) => {
          const [kind, suffix] = PREVIEW_KINDS[artifact.kind];
          const base = path.posix.basename(destRel);
          return { kind, name: base.slice(0, base.length - suffix.length) };
        }),
        files,
        source: sourceIdentity,
        conflicts: conflicts.map((conflict) => conflict.relPath),
        tools: parseRequiredTools(manifest).map((tool) => ({ name: tool, found: toolOnPath(tool) })),
        ...(availableApps.length > 0 ? { availableApps, includeApps: effectiveIncludeApps } : {}),
      },
    };
  } catch (error) {
    return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
  } finally {
    if (stageRoot) removePath(stageRoot);
  }
}

/**
 * Re-establish an add's authority immediately before it writes: the profile path
 * is still a safe mutation target, and the profile still has exactly the bytes,
 * or the absence, that authorized the add.
 * @param {string} root
 * @param {string} name
 * @param {Buffer | null} authorizedProfileBytes
 * @returns {string} the refusal, or '' when the add may write
 */
function reauthorizeAdd(root, name, authorizedProfileBytes) {
  try {
    resolveMutationPath(root, WORKSPACE_PATHS.PROFILE);
    return profileUnchanged(root, authorizedProfileBytes)
      ? ''
      : `profile changed after authorizing add of pack "${name}"; refusing add`;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/**
 * Best-effort sweep of leftover profile-transaction siblings so the metadata
 * directory matches its prior state after a rollback. The atomic writer
 * normally removes these, but a cleanup failure can strand a `.backup-*` (or
 * `.tmp-*`). Bounded to the profile's own directory; never throws.
 * @param {string} profileAbsolutePath
 */
function sweepProfileTransactionResidue(profileAbsolutePath) {
  const dir = path.dirname(profileAbsolutePath);
  const base = path.basename(profileAbsolutePath);
  let entries;
  try {
    entries = fs.readdirSync(dir);
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.startsWith(`${base}.backup-`) || entry.startsWith(`${base}.tmp-`)) {
      try {
        removePath(path.join(dir, entry));
      } catch {
        // best effort: the metadata tree already reflects the restored profile
      }
    }
  }
}

/**
 * The checks a removal makes before it deletes anything: a safe profile path, a
 * valid name, an installed entry, and a safe path for every recorded file.
 * `cmdRemove` and `cmdPreviewRemove` share them.
 * @param {string} root
 * @param {string} name
 * @returns {{ ok: boolean, code: number, mutation?: 'none', result?: any, error?: string }}
 */
function prepareRemove(root, name) {
  const currentProfilePath = profilePath(root);
  try {
    resolveMutationPath(root, WORKSPACE_PATHS.PROFILE);
  } catch (error) {
    return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
  }
  if (!PACK_NAME_RE.test(name)) {
    return { ok: false, code: 1, mutation: 'none', error: `invalid pack name: ${name}` };
  }
  /** @type {Buffer | null} */
  let authorizedProfileBytes = null;
  /** @type {Profile} */
  let profile = { installed: {} };
  try {
    if (exists(currentProfilePath)) {
      authorizedProfileBytes = fs.readFileSync(currentProfilePath);
      profile = parseProfileDocument(authorizedProfileBytes, { root });
    }
  } catch (error) {
    return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
  }

  const entry = profile.installed[name];
  if (!entry || !authorizedProfileBytes) {
    return { ok: false, code: 2, mutation: 'none', error: `pack "${name}" is not installed` };
  }

  const targets = entry.files.slice();

  /** @type {{ relPath: string, absolutePath: string }[]} */
  const resolvedTargets = [];
  for (const t of targets) {
    try {
      const abs = resolveProfileArtifact(root, t, name);
      resolvedTargets.push({ relPath: t, absolutePath: abs });
    } catch (error) {
      return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
    }
  }
  return { ok: true, code: 0, result: { currentProfilePath, authorizedProfileBytes, profile, resolvedTargets } };
}

/**
 * Preview a removal without deleting: the pack's recorded files, after the same
 * checks `cmdRemove` makes.
 * @param {{ root: string, name: string }} args
 * @returns {{ ok: boolean, code: number, mutation?: 'none', result?: any, error?: string }}
 */
function cmdPreviewRemove({ root, name }) {
  const prepared = prepareRemove(root, name);
  if (!prepared.ok) return prepared;
  return { ok: true, code: 0, result: { files: prepared.result.resolvedTargets.map((target) => target.relPath) } };
}

/**
 * @param {{ root: string, name: string }} args
 * @returns {{ ok: boolean, code: number, mutation?: 'none' | 'restored' | 'uncertain', result?: any, error?: string }}
 */
function cmdRemove({ root, name }) {
  const prepared = prepareRemove(root, name);
  if (!prepared.ok) return prepared;
  const { currentProfilePath, authorizedProfileBytes, profile, resolvedTargets } = prepared.result;

  const nextProfile = structuredClone(profile);
  delete nextProfile.installed[name];
  let nextProfileBody;
  try {
    nextProfileBody = serializeProfile(root, nextProfile);
  } catch (error) {
    return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
  }

  try {
    resolveMutationPath(root, WORKSPACE_PATHS.PROFILE);
    const currentProfileBytes = exists(currentProfilePath) ? fs.readFileSync(currentProfilePath) : null;
    if (!currentProfileBytes || !authorizedProfileBytes.equals(currentProfileBytes)) {
      return { ok: false, code: 2, mutation: 'none', error: `profile changed after authorizing removal of pack "${name}"; refusing deletion` };
    }
  } catch (error) {
    return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
  }

  const transactionRoot = fs.mkdtempSync(path.join(os.tmpdir(), `dude-compose-remove-${name}-`));
  /** @type {{ relPath: string, absolutePath: string, backup: string }[]} */
  const removed = [];
  try {
    try {
      // Phase 1: back up every present artifact before deleting any of them, so
      // a mid-transaction failure never strands a deletion with no backup.
      for (const target of resolvedTargets) {
        if (!exists(target.absolutePath)) continue;
        const backup = path.join(transactionRoot, ...target.relPath.split('/'));
        copyRecursive(target.absolutePath, backup);
        removed.push({ ...target, backup });
      }
      // Phase 2: delete the fully backed-up artifacts, then replace the profile.
      for (const target of removed) {
        removePath(target.absolutePath);
      }
      writeProfileDocument(root, nextProfileBody);
    } catch (error) {
      /** @type {string[]} */
      const rollbackErrors = [];
      for (const target of [...removed].reverse()) {
        try {
          removePath(target.absolutePath);
          copyRecursive(target.backup, target.absolutePath);
        } catch (rollbackError) {
          rollbackErrors.push(`${target.relPath}: ${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}`);
        }
      }
      try {
        fs.writeFileSync(currentProfilePath, authorizedProfileBytes);
        sweepProfileTransactionResidue(currentProfilePath);
      } catch (rollbackError) {
        rollbackErrors.push(`${WORKSPACE_PATHS.PROFILE}: ${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}`);
      }
      return {
        ok: false,
        code: 2,
        mutation: rollbackErrors.length > 0 ? 'uncertain' : 'restored',
        error: rollbackErrors.length > 0
          ? `pack removal failed (${error instanceof Error ? error.message : String(error)}); rollback failed: ${rollbackErrors.join('; ')}`
          : `pack removal failed and was rolled back: ${error instanceof Error ? error.message : String(error)}`,
      };
    }

    return { ok: true, code: 0, result: { removed: name, files: removed.map((target) => target.relPath).sort() } };
  } finally {
    removePath(transactionRoot);
  }
}

/**
 * Prepare an installed pack's ordinary refresh projection. The caller owns the
 * successful stage directory and either previews it or runs the transaction.
 * The catalog folder is selected once here, so a preview and its refresh read
 * the same folder for the same inputs.
 *
 * Without an explicit `source`, the installed record chooses where to read. A
 * pack marked custom is read from the full location its record names and
 * nowhere else (see `recordedCustomRead`), so a same-named pack in a catalog is
 * never taken; a location that cannot supply the pack is refused, naming that
 * location, before anything is written. An unmarked pack is read from the
 * catalog, local first and then the configured upstream, whatever location its
 * record names. An explicit `source` replaces either: read as given when the
 * caller says `custom`, as the command line's `--source` does, and otherwise as
 * a built-in root. The new record names what was read. `trackedRef` is the ref
 * a remote record tracks when `ref` pins the read to a previewed commit (see
 * `resolvePackDir`).
 * @param {{ root: string, library?: string, packsPath?: string, name: string, fetch?: boolean, source?: string, ref?: string, custom?: boolean, trackedRef?: string, access?: GitHubAccess | null }} args
 * @returns {Promise<{ ok: boolean, code: number, result?: any, error?: string, reason?: RefusalReason }>}
 */
async function prepareRefresh({ root, library, packsPath, name, fetch = true, source, ref, custom, trackedRef, access }) {
  const currentProfilePath = profilePath(root);
  try {
    resolveMutationPath(root, WORKSPACE_PATHS.PROFILE);
  } catch (error) {
    return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
  }
  if (!PACK_NAME_RE.test(name)) {
    return { ok: false, code: 1, mutation: 'none', error: `invalid pack name: ${name}` };
  }
  const selection = selectPacksPath(root, packsPath);
  if ('error' in selection) return { ok: false, code: selection.code, mutation: 'none', error: selection.error };

  /** @type {Buffer | null} */
  let authorizedProfileBytes = null;
  /** @type {Profile} */
  let profile = { installed: {} };
  try {
    if (exists(currentProfilePath)) {
      authorizedProfileBytes = fs.readFileSync(currentProfilePath);
      profile = parseProfileDocument(authorizedProfileBytes, { root });
    }
  } catch (error) {
    return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
  }

  const entry = profile.installed[name];
  if (!entry || !authorizedProfileBytes) {
    return { ok: false, code: 2, mutation: 'none', error: `pack "${name}" is not installed` };
  }

  const recordedFiles = entry.files.slice();
  const oldFiles = new Set(recordedFiles);

  // Every recorded target must still resolve safely, but it may be missing or
  // edited because pack output is replaceable.
  /** @type {Map<string, string>} */
  const oldResolved = new Map();
  for (const file of recordedFiles) {
    try {
      const abs = resolveProfileArtifact(root, file, name);
      oldResolved.set(file, abs);
    } catch (error) {
      return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
    }
  }

  // Where this refresh reads: the caller's explicit source, else the location
  // a custom record names, else the catalog.
  let read = { source, ref, custom, explicitPath: selection.explicitPath };
  /** @param {string} detail @returns {string} */
  let unreadable = (detail) => detail;
  if (!source && entry.source.custom === true) {
    const recorded = recordedCustomRead(entry.source, { ref, explicitPath: selection.explicitPath, fetch });
    unreadable = (detail) => `pack "${name}" could not be refreshed from its custom source ${recorded.where}: ${detail}`;
    if (recorded.refusal) return { ok: false, code: 2, mutation: 'none', error: unreadable(recorded.refusal) };
    read = { source: recorded.source, ref: recorded.ref, custom: true, explicitPath: recorded.explicitPath };
  }

  let projection;
  try {
    projection = await loadProjectionDependencies(root);
  } catch (error) {
    return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
  }

  const effectiveIncludeApps = entry.exclude_apps !== true;

  /** @type {string | null} */
  let stageRoot = null;
  let ready = false;
  try {
    // Staging can wait on a remote source. The authorized profile bytes read
    // above are compared again below, after staging and before any answer.
    const stagedResult = await stagePackFromSource({
      root,
      library,
      packsPath: selection.packsPath,
      explicitPath: read.explicitPath,
      name,
      projection,
      stagePrefix: path.join(os.tmpdir(), `dude-compose-refresh-${name}-`),
      fetch,
      source: read.source,
      ref: read.ref,
      custom: read.custom,
      trackedRef,
      access,
      includeApps: effectiveIncludeApps,
    });
    if ('error' in stagedResult) {
      return { ok: false, code: 2, mutation: 'none', error: unreadable(stagedResult.error), ...reasonOf(stagedResult) };
    }
    stageRoot = stagedResult.stageRoot;
    const { sourceIdentity, staged } = stagedResult;
    const stagedByPath = new Map(staged.map((item) => [item.destRel, item.stagedAbs]));
    const newFiles = staged.map((item) => item.destRel).sort();
    const newFileSet = new Set(newFiles);

    // Other packs' destination claims (this pack's own claims are authorized by
    // the installed-side gate above and must not conflict with themselves).
    const claimedBy = new Map();
    for (const [packName, packEntry] of Object.entries(profile.installed)) {
      if (packName === name) continue;
      for (const relPath of packEntry.files) claimedBy.set(relPath, packName);
    }

    // Destination-set difference: same-path replacements, new-only additions,
    // old-only removals. The additive preflight refuses before any mutation.
    /** @type {{ relPath: string, destination: string, stagedAbs: string }[]} */
    const replacements = [];
    /** @type {{ relPath: string, destination: string, stagedAbs: string }[]} */
    const additions = [];
    /** @type {{ relPath: string, destination: string }[]} */
    const removals = [];
    /** @type {string[]} */
    const conflicts = [];
    try {
      for (const file of newFiles) {
        const stagedAbs = /** @type {string} */ (stagedByPath.get(file));
        if (oldFiles.has(file)) {
          // A same-path existing pack destination is replaceable, whether it is
          // present, missing, or locally edited.
          const destination = resolveProfileArtifact(root, file, name);
          replacements.push({ relPath: file, destination, stagedAbs });
        } else {
          // New-only addition: authorize creation only through namespace, path,
          // and ownership validation plus absence and other-pack checks. No force
          // exception for any kind.
          const owner = claimedBy.get(file);
          if (owner) {
            conflicts.push(`${file} (claimed by pack "${owner}")`);
            continue;
          }
          const destination = resolveProfileArtifact(root, file, name);
          if (exists(destination)) {
            conflicts.push(`${file} (already exists as a core, project, or foreign artifact)`);
            continue;
          }
          additions.push({ relPath: file, destination, stagedAbs });
        }
      }
    } catch (error) {
      return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
    }
    for (const file of recordedFiles) {
      if (!newFileSet.has(file)) {
        removals.push({ relPath: file, destination: /** @type {string} */ (oldResolved.get(file)) });
      }
    }
    if (conflicts.length > 0) {
      return { ok: false, code: 2, mutation: 'none', error: `destination ownership conflict:\n  ${conflicts.join('\n  ')}` };
    }

    // Build the next canonical profile, then re-establish authority over the
    // record and every affected destination immediately before application.
    const nextProfile = structuredClone(profile);
    nextProfile.installed[name] = {
      files: newFiles,
      source: sourceIdentity,
      ...(effectiveIncludeApps ? {} : { exclude_apps: true }),
    };
    let nextProfileBody;
    try {
      nextProfileBody = serializeProfile(root, nextProfile);
    } catch (error) {
      return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
    }
    const authorityError = reauthorizeRefresh({
      root,
      name,
      currentProfilePath,
      authorizedProfileBytes,
      replacements,
      additions,
      removals,
    });
    if (authorityError) return { ok: false, code: 2, mutation: 'none', error: authorityError };

    ready = true;
    return {
      ok: true,
      code: 0,
      result: {
        name,
        sourceIdentity,
        staged,
        stageRoot,
        currentProfilePath,
        authorizedProfileBytes,
        replacements,
        additions,
        removals,
        newFiles,
        nextProfileBody,
      },
    };
  } catch (error) {
    return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
  } finally {
    if (stageRoot && !ready) removePath(stageRoot);
  }
}

/**
 * Re-establish a refresh's authority immediately before it answers or writes:
 * the profile path is still a safe mutation target and still has exactly the
 * authorized bytes, and every affected destination (replacement, addition, and
 * removal) still passes the artifact-path check, so neither it nor a parent has
 * become a symbolic link. Removal destinations were resolved before staging
 * waited on the source, so they are checked again here rather than trusted.
 * @param {{ root: string, name: string, currentProfilePath: string, authorizedProfileBytes: Buffer,
 *   replacements: { relPath: string }[], additions: { relPath: string }[], removals: { relPath: string }[] }} prepared
 * @returns {string} the refusal, or '' when the refresh may proceed
 */
function reauthorizeRefresh(prepared) {
  try {
    resolveMutationPath(prepared.root, WORKSPACE_PATHS.PROFILE);
    const currentProfileBytes = exists(prepared.currentProfilePath) ? fs.readFileSync(prepared.currentProfilePath) : null;
    if (!currentProfileBytes || !prepared.authorizedProfileBytes.equals(currentProfileBytes)) {
      return `profile changed after authorizing refresh of pack "${prepared.name}"; refusing refresh`;
    }
    for (const item of [...prepared.replacements, ...prepared.additions, ...prepared.removals]) {
      resolveProfileArtifact(prepared.root, item.relPath, prepared.name);
    }
    return '';
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/**
 * Return the ordinary refresh projection without writing pack artifacts or the
 * profile. The caller receives only the public preview shape.
 * @param {{ root: string, library?: string, packsPath?: string, name: string, fetch?: boolean, source?: string, ref?: string, custom?: boolean, trackedRef?: string, access?: GitHubAccess | null }} args
 */
async function cmdPreviewRefresh(args) {
  const prepared = await prepareRefresh(args);
  if (!prepared.ok) return prepared;
  const data = prepared.result;
  try {
    const authorityError = reauthorizeRefresh({ ...data, root: args.root });
    if (authorityError) return { ok: false, code: 2, mutation: 'none', error: authorityError };
    return {
      ok: true,
      code: 0,
      result: {
        previewed: data.name,
        replaced: data.replacements.map((item) => item.relPath).sort(),
        added: data.additions.map((item) => item.relPath).sort(),
        removed: data.removals.map((item) => item.relPath).sort(),
        files: data.newFiles.slice(),
        source: data.sourceIdentity,
      },
    };
  } finally {
    removePath(data.stageRoot);
  }
}

/**
 * Refresh an installed pack as one transaction. An optional async `beforeWrite`
 * is awaited after staging and before the final recheck and writes; any answer
 * other than `true` writes nothing. Explicit `access` is used only while the pack
 * is acquired, which ends before `beforeWrite` is asked.
 * @param {{ root: string, library?: string, packsPath?: string, name: string, fetch?: boolean, source?: string, ref?: string, custom?: boolean, trackedRef?: string, access?: GitHubAccess | null, beforeWrite?: () => Promise<boolean> }} args
 */
async function cmdRefresh(args) {
  const prepared = await prepareRefresh(args);
  if (!prepared.ok) return prepared;
  const data = prepared.result;
  let transactionRoot = null;
  let mutationStarted = false;
  try {
    if (args.beforeWrite && (await args.beforeWrite()) !== true) {
      return { ok: false, code: 2, mutation: 'none', error: `write not confirmed for refresh of pack "${data.name}"; refusing refresh` };
    }

    // `prepareRefresh` and the optional write gate were the last awaits. Recheck
    // the profile bytes and every destination path here, before the first backup
    // or write; nothing below awaits until the transaction ends.
    const authorityError = reauthorizeRefresh({ ...data, root: args.root });
    if (authorityError) return { ok: false, code: 2, mutation: 'none', error: authorityError };

    const {
      name,
      currentProfilePath,
      authorizedProfileBytes,
      replacements,
      additions,
      removals,
      newFiles,
      nextProfileBody,
    } = data;

    // All-or-restored transaction: back up every replacement and removal target
    // before mutating any; apply removals, then replacements, then additions,
    // then the profile; on any failure reverse the applied mutations and restore
    // the record.
    transactionRoot = fs.mkdtempSync(path.join(os.tmpdir(), `dude-compose-refresh-${name}-txn-`));
    /** @type {{ relPath: string, destination: string, stagedAbs: string | null, action: 'replace' | 'add' | 'remove', backup: string | null }[]} */
    const applied = [];
    /** @type {Set<string>} */
    const createdParents = new Set();
    for (const item of [...replacements, ...additions]) {
      const parent = path.dirname(item.destination);
      if (!exists(parent)) createdParents.add(parent);
    }
    try {
      // Phase 1: back up every existing replacement and removal target before
      // mutating any destination.
      /** @type {Map<string, string>} */
      const backups = new Map();
      for (const item of [...replacements, ...removals]) {
        if (!exists(item.destination)) continue;
        const backup = path.join(transactionRoot, ...item.relPath.split('/'));
        copyRecursive(item.destination, backup);
        backups.set(item.relPath, backup);
      }
      // Phase 2: removals, then replacements, then additions, then the profile.
      for (const item of removals) {
        mutationStarted = true;
        applied.push({ relPath: item.relPath, destination: item.destination, stagedAbs: null, action: 'remove', backup: backups.get(item.relPath) ?? null });
        removePath(item.destination);
      }
      for (const item of replacements) {
        mutationStarted = true;
        applied.push({ relPath: item.relPath, destination: item.destination, stagedAbs: item.stagedAbs, action: 'replace', backup: backups.get(item.relPath) ?? null });
        removePath(item.destination);
        copyRecursive(item.stagedAbs, item.destination);
      }
      for (const item of additions) {
        mutationStarted = true;
        applied.push({ relPath: item.relPath, destination: item.destination, stagedAbs: item.stagedAbs, action: 'add', backup: null });
        copyRecursive(item.stagedAbs, item.destination);
      }
      mutationStarted = true;
      writeProfileDocument(args.root, nextProfileBody);
    } catch (error) {
      /** @type {string[]} */
      const rollbackErrors = [];
      for (const item of [...applied].reverse()) {
        try {
          if (item.action === 'add') {
            removePath(item.destination);
          } else if (item.action === 'replace') {
            removePath(item.destination);
            if (item.backup) copyRecursive(item.backup, item.destination);
          } else if (item.backup) {
            copyRecursive(item.backup, item.destination);
          }
        } catch (rollbackError) {
          rollbackErrors.push(`${item.relPath}: ${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}`);
        }
      }
      for (const parent of createdParents) {
        try {
          if (isDir(parent) && fs.readdirSync(parent).length === 0) fs.rmdirSync(parent);
        } catch {
          // best effort: empty install root created during rolled-back refresh
        }
      }
      try {
        fs.writeFileSync(currentProfilePath, authorizedProfileBytes);
        sweepProfileTransactionResidue(currentProfilePath);
      } catch (rollbackError) {
        rollbackErrors.push(`${WORKSPACE_PATHS.PROFILE}: ${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}`);
      }
      return {
        ok: false,
        code: 2,
        mutation: rollbackErrors.length > 0 ? 'uncertain' : 'restored',
        error: rollbackErrors.length > 0
          ? `pack refresh failed (${error instanceof Error ? error.message : String(error)}); rollback failed: ${rollbackErrors.join('; ')}`
          : `pack refresh failed and was rolled back: ${error instanceof Error ? error.message : String(error)}`,
      };
    }

    return {
      ok: true,
      code: 0,
      result: {
        refreshed: name,
        replaced: replacements.map((item) => item.relPath).sort(),
        added: additions.map((item) => item.relPath).sort(),
        removed: removals.map((item) => item.relPath).sort(),
        files: newFiles.slice().sort(),
      },
    };
  } catch (error) {
    return {
      ok: false,
      code: 2,
      mutation: mutationStarted ? 'uncertain' : 'none',
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    if (transactionRoot) removePath(transactionRoot);
    removePath(data.stageRoot);
  }
}

/**
 * Verify a live workspace file exists as a regular non-symlink file with no
 * symbolic links anywhere in its ancestor chain.
 * @param {string} root
 * @param {string} relPath
 * @returns {boolean}
 */
function checkLiveRegularFile(root, relPath) {
  let abs;
  try {
    abs = resolveMutationPath(root, relPath);
  } catch {
    return false;
  }
  const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0);
  let fd;
  try {
    fd = fs.openSync(abs, flags);
    return fs.fstatSync(fd).isFile();
  } catch {
    return false;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

/**
 * Verify that every pack-owned route declared by each staged mini-app already
 * exists live on disk as a regular non-symlink file and is owned in the
 * installed pack's recorded `files` list.
 * @param {string} root
 * @param {string} name
 * @param {ProfileEntry} entry
 * @param {StagedArtifact[]} stagedNew
 * @param {Map<string, import('../dude-engine/lib/pack-app.mjs').PackAppManifest>} appManifests
 * @returns {string} error message, or '' when all pack-owned routes exist live
 */
function verifyLivePackRoutes(root, name, entry, stagedNew, appManifests) {
  const existingFiles = new Set(entry.files);
  const ownPrefix = `dude-pack-${name}-`;
  for (const item of stagedNew) {
    const manifest = appManifests.get(item.destRel);
    if (!manifest) {
      return `pack "${name}" app "${item.artifact.name}" manifest metadata was not staged`;
    }
    for (const route of manifest.routes) {
      if (!route.name.startsWith(ownPrefix)) continue;
      const ownedRel = route.kind === 'skill'
        ? `.github/skills/${route.name}`
        : `.github/agents/${route.name}.agent.md`;
      const liveRel = route.kind === 'skill'
        ? `.github/skills/${route.name}/SKILL.md`
        : `.github/agents/${route.name}.agent.md`;
      if (!existingFiles.has(ownedRel) || !checkLiveRegularFile(root, liveRel)) {
        return `pack "${name}" app "${item.artifact.name}" requires live ${route.kind} route "${route.name}" at "${liveRel}", which is not installed`;
      }
    }
  }
  return '';
}

/**
 * Re-establish an add-app operation's authority immediately before it answers
 * or writes: the profile path is still safe and has the exact authorized bytes,
 * and every recorded file and new app destination resolves safely without
 * symbolic links.
 * @param {string} root
 * @param {string} name
 * @param {Buffer} authorizedProfileBytes
 * @param {ProfileEntry} entry
 * @param {StagedArtifact[]} stagedNew
 * @returns {string}
 */
function reauthorizeAddApp(root, name, authorizedProfileBytes, entry, stagedNew) {
  try {
    resolveMutationPath(root, WORKSPACE_PATHS.PROFILE);
    if (!profileUnchanged(root, authorizedProfileBytes)) {
      return `profile changed after authorizing add-app of pack "${name}"; refusing add-app`;
    }
    for (const file of entry.files) {
      resolveProfileArtifact(root, file, name);
    }
    for (const item of stagedNew) {
      resolveProfileArtifact(root, item.destRel, name);
    }
    return '';
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/**
 * Prepare an explicit non-overwriting app-only addition for an already-installed
 * pack. Stages ONLY `.github/apps/dude-pack-<name>-*` artifacts, verifies every
 * pack-owned declared route exists live on disk, and leaves every skill, agent,
 * instruction, and prompt file untouched. Caller owns returned `stageRoot`.
 * @param {{ root: string, library?: string, packsPath?: string, name: string, fetch?: boolean, source?: string, ref?: string, custom?: boolean, trackedRef?: string, access?: GitHubAccess | null }} args
 * @returns {Promise<{ ok: boolean, code: number, mutation?: 'none', result?: any, error?: string, reason?: RefusalReason }>}
 */
async function prepareAddApp({
  root,
  library,
  packsPath,
  name,
  fetch = true,
  source,
  ref,
  custom,
  trackedRef,
  access,
}) {
  if (!PACK_NAME_RE.test(name)) {
    return { ok: false, code: 1, mutation: 'none', error: `invalid pack name: ${name}` };
  }
  const currentProfilePath = profilePath(root);
  try {
    resolveMutationPath(root, WORKSPACE_PATHS.PROFILE);
  } catch (error) {
    return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
  }
  const selection = selectPacksPath(root, packsPath);
  if ('error' in selection) return { ok: false, code: selection.code, mutation: 'none', error: selection.error };

  const loadedProfile = loadProfile(root);
  if ('error' in loadedProfile) return { ok: false, code: 2, mutation: 'none', error: loadedProfile.error };
  const { profile, bytes: authorizedProfileBytes } = loadedProfile;
  const entry = profile.installed[name];
  if (!entry || !authorizedProfileBytes) {
    return { ok: false, code: 2, mutation: 'none', error: `pack "${name}" is not installed` };
  }

  for (const file of entry.files) {
    try {
      resolveProfileArtifact(root, file, name);
    } catch (error) {
      return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
    }
  }

  let read = { source, ref, custom, explicitPath: selection.explicitPath };
  /** @param {string} detail @returns {string} */
  let unreadable = (detail) => detail;
  if (!source && entry.source.custom === true) {
    const recorded = recordedCustomRead(entry.source, { ref, explicitPath: selection.explicitPath, fetch });
    unreadable = (detail) => `pack "${name}" app could not be read from its custom source ${recorded.where}: ${detail}`;
    if (recorded.refusal) return { ok: false, code: 2, mutation: 'none', error: unreadable(recorded.refusal) };
    read = { source: recorded.source, ref: recorded.ref, custom: true, explicitPath: recorded.explicitPath };
  }

  const stagedResult = await stagePackFromSource({
    root,
    library,
    packsPath: selection.packsPath,
    explicitPath: read.explicitPath,
    name,
    projection: null,
    stagePrefix: path.join(os.tmpdir(), `dude-compose-add-app-${name}-`),
    fetch,
    source: read.source,
    ref: read.ref,
    custom: read.custom,
    trackedRef,
    access,
    appsOnly: true,
  });
  if ('error' in stagedResult) {
    return { ok: false, code: 2, mutation: 'none', error: unreadable(stagedResult.error), ...reasonOf(stagedResult) };
  }

  const existingFiles = new Set(entry.files);
  const stagedNew = stagedResult.staged.filter((item) => !existingFiles.has(item.destRel));
  if (stagedNew.length === 0) {
    removePath(stagedResult.stageRoot);
    return { ok: true, code: 0, result: { addedApp: name, files: [], alreadyInstalled: true } };
  }

  const routeError = verifyLivePackRoutes(root, name, entry, stagedNew, stagedResult.appManifests);
  if (routeError) {
    removePath(stagedResult.stageRoot);
    return { ok: false, code: 2, mutation: 'none', error: routeError };
  }

  return {
    ok: true,
    code: 0,
    result: {
      origin: stagedResult.origin,
      sourceIdentity: stagedResult.sourceIdentity,
      stageRoot: stagedResult.stageRoot,
      appManifests: stagedResult.appManifests,
      stagedNew,
      addedFiles: stagedNew.map((item) => item.destRel).sort(),
      profile,
      entry,
      currentProfilePath,
      authorizedProfileBytes,
    },
  };
}

/**
 * Preview an explicit app-only addition without writing.
 * @param {{ root: string, library?: string, packsPath?: string, name: string, fetch?: boolean, source?: string, ref?: string, custom?: boolean, trackedRef?: string, access?: GitHubAccess | null }} args
 * @returns {Promise<{ ok: boolean, code: number, mutation?: 'none', result?: any, error?: string, reason?: RefusalReason }>}
 */
async function cmdPreviewAddApp(args) {
  /** @type {string | null} */
  let stageRoot = null;
  try {
    const prepared = await prepareAddApp(args);
    if (!prepared.ok) return prepared;
    if (prepared.result.alreadyInstalled) {
      return { ok: false, code: 2, mutation: 'none', error: `mini-app(s) for pack "${args.name}" are already installed` };
    }
    stageRoot = prepared.result.stageRoot;
    const {
      sourceIdentity,
      stagedNew,
      addedFiles,
      profile,
      entry,
      authorizedProfileBytes,
      appManifests,
    } = prepared.result;

    const authorityError = reauthorizeAddApp(args.root, args.name, authorizedProfileBytes, entry, stagedNew);
    if (authorityError) return { ok: false, code: 2, mutation: 'none', error: authorityError };
    const routeError = verifyLivePackRoutes(args.root, args.name, entry, stagedNew, appManifests);
    if (routeError) return { ok: false, code: 2, mutation: 'none', error: routeError };

    const { conflicts } = addTargets({ root: args.root, name: args.name, profile, staged: stagedNew, force: false });
    return {
      ok: true,
      code: 0,
      result: {
        items: stagedNew.map(({ artifact }) => ({ kind: 'App', name: artifact.name })),
        files: addedFiles,
        source: sourceIdentity,
        conflicts: conflicts.map((conflict) => conflict.relPath),
      },
    };
  } catch (error) {
    return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
  } finally {
    if (stageRoot) removePath(stageRoot);
  }
}

/**
 * Add an already-installed pack's mini-app(s) as one app-only transaction
 * without opening, modifying, or overwriting any skill, agent, instruction, or
 * prompt file. Preserves `entry.source` untouched and clears `exclude_apps`.
 * @param {{ root: string, library?: string, packsPath?: string, name: string, fetch?: boolean, source?: string, ref?: string, custom?: boolean, trackedRef?: string, access?: GitHubAccess | null, beforeWrite?: () => Promise<boolean> }} args
 * @returns {Promise<{ ok: boolean, code: number, mutation?: 'none' | 'restored' | 'uncertain', result?: any, error?: string, reason?: RefusalReason }>}
 */
async function cmdAddApp(args) {
  /** @type {string | null} */
  let stageRoot = null;
  try {
    const prepared = await prepareAddApp(args);
    if (!prepared.ok || prepared.result.alreadyInstalled) return prepared;
    stageRoot = prepared.result.stageRoot;
    const {
      origin,
      stagedNew,
      addedFiles,
      profile,
      entry,
      currentProfilePath,
      authorizedProfileBytes,
      appManifests,
    } = prepared.result;

    if (args.beforeWrite && (await args.beforeWrite()) !== true) {
      return { ok: false, code: 2, mutation: 'none', error: `write not confirmed for add-app of pack "${args.name}"; refusing add-app` };
    }

    const authorityError = reauthorizeAddApp(args.root, args.name, authorizedProfileBytes, entry, stagedNew);
    if (authorityError) return { ok: false, code: 2, mutation: 'none', error: authorityError };
    const routeError = verifyLivePackRoutes(args.root, args.name, entry, stagedNew, appManifests);
    if (routeError) return { ok: false, code: 2, mutation: 'none', error: routeError };

    const { targets, conflicts } = addTargets({ root: args.root, name: args.name, profile, staged: stagedNew, force: false });
    if (conflicts.length > 0) {
      const listed = conflicts.map((conflict) => `${conflict.relPath} (${conflict.reason})`);
      return { ok: false, code: 2, mutation: 'none', error: `destination ownership conflict:\n  ${listed.join('\n  ')}` };
    }

    const nextProfile = structuredClone(profile);
    nextProfile.installed[args.name] = {
      files: [...new Set([...entry.files, ...addedFiles])].sort(),
      source: entry.source,
    };
    const nextProfileBody = serializeProfile(args.root, nextProfile);

    /** @type {{ relPath: string, destination: string }[]} */
    const applied = [];
    /** @type {Set<string>} */
    const createdParents = new Set();
    for (const target of targets) {
      const parent = path.dirname(target.destination);
      if (!exists(parent)) createdParents.add(parent);
    }
    try {
      for (const target of targets) {
        applied.push({ relPath: target.relPath, destination: target.destination });
        copyRecursive(target.stagedAbs, target.destination);
      }
      writeProfileDocument(args.root, nextProfileBody);
    } catch (error) {
      /** @type {string[]} */
      const rollbackErrors = [];
      for (const target of [...applied].reverse()) {
        try {
          removePath(target.destination);
        } catch (rollbackError) {
          rollbackErrors.push(`${target.relPath}: ${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}`);
        }
      }
      for (const parent of createdParents) {
        try {
          if (isDir(parent) && fs.readdirSync(parent).length === 0) fs.rmdirSync(parent);
        } catch {
          // best effort: empty .github/apps created during rolled-back add-app
        }
      }
      try {
        fs.writeFileSync(currentProfilePath, authorizedProfileBytes);
        sweepProfileTransactionResidue(currentProfilePath);
      } catch (rollbackError) {
        rollbackErrors.push(`${WORKSPACE_PATHS.PROFILE}: ${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}`);
      }
      if (rollbackErrors.length > 0) {
        return {
          ok: false,
          code: 2,
          mutation: 'uncertain',
          error: `pack add-app failed (${error instanceof Error ? error.message : String(error)}); rollback failed: ${rollbackErrors.join('; ')}`,
        };
      }
      return {
        ok: false,
        code: 2,
        mutation: 'restored',
        error: `pack add-app failed and was rolled back: ${error instanceof Error ? error.message : String(error)}`,
      };
    }

    return { ok: true, code: 0, result: { addedApp: args.name, files: addedFiles, origin } };
  } catch (error) {
    return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
  } finally {
    if (stageRoot) removePath(stageRoot);
  }
}

/**
 * Validate preconditions for an explicit app-only removal of an installed pack.
 * Refuses uninstalled packs, packs without recorded `.github/apps/` paths, and
 * app-only packs (zero remaining non-app files) before touching disk.
 * @param {string} root
 * @param {string} name
 * @returns {{ ok: boolean, code: number, mutation?: 'none', result?: any, error?: string }}
 */
function prepareRemoveApp(root, name) {
  const currentProfilePath = profilePath(root);
  try {
    resolveMutationPath(root, WORKSPACE_PATHS.PROFILE);
  } catch (error) {
    return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
  }
  if (!PACK_NAME_RE.test(name)) {
    return { ok: false, code: 1, mutation: 'none', error: `invalid pack name: ${name}` };
  }
  /** @type {Buffer | null} */
  let authorizedProfileBytes = null;
  /** @type {Profile} */
  let profile = { installed: {} };
  try {
    if (exists(currentProfilePath)) {
      authorizedProfileBytes = fs.readFileSync(currentProfilePath);
      profile = parseProfileDocument(authorizedProfileBytes, { root });
    }
  } catch (error) {
    return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
  }

  const entry = profile.installed[name];
  if (!entry || !authorizedProfileBytes) {
    return { ok: false, code: 2, mutation: 'none', error: `pack "${name}" is not installed` };
  }

  const appFiles = entry.files.filter((relPath) => relPath.startsWith('.github/apps/')).sort();
  const nonAppFiles = entry.files.filter((relPath) => !relPath.startsWith('.github/apps/')).sort();
  if (appFiles.length === 0) {
    return { ok: false, code: 2, mutation: 'none', error: `pack "${name}" has no installed mini-app(s)` };
  }
  if (nonAppFiles.length === 0) {
    return { ok: false, code: 2, mutation: 'none', error: `pack "${name}" ships only mini-app(s); use "remove" to uninstall the pack` };
  }

  /** @type {{ relPath: string, absolutePath: string }[]} */
  const resolvedTargets = [];
  for (const t of appFiles) {
    try {
      const abs = resolveProfileArtifact(root, t, name);
      resolvedTargets.push({ relPath: t, absolutePath: abs });
    } catch (error) {
      return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
    }
  }
  return {
    ok: true,
    code: 0,
    result: { currentProfilePath, authorizedProfileBytes, profile, entry, nonAppFiles, resolvedTargets },
  };
}

/**
 * Preview an explicit app-only removal without deleting anything.
 * @param {{ root: string, name: string }} args
 * @returns {{ ok: boolean, code: number, mutation?: 'none', result?: any, error?: string }}
 */
function cmdPreviewRemoveApp({ root, name }) {
  const prepared = prepareRemoveApp(root, name);
  if (!prepared.ok) return prepared;
  return { ok: true, code: 0, result: { files: prepared.result.resolvedTargets.map((target) => target.relPath) } };
}

/**
 * Remove ONLY `.github/apps/dude-pack-<name>-*` directories from an installed
 * pack as one transaction, setting `exclude_apps: true` while leaving every
 * skill, agent, instruction, and prompt file byte-for-byte untouched.
 * @param {{ root: string, name: string }} args
 * @returns {{ ok: boolean, code: number, mutation?: 'none' | 'restored' | 'uncertain', result?: any, error?: string }}
 */
function cmdRemoveApp({ root, name }) {
  const prepared = prepareRemoveApp(root, name);
  if (!prepared.ok) return prepared;
  const { currentProfilePath, authorizedProfileBytes, profile, entry, nonAppFiles, resolvedTargets } = prepared.result;

  const nextProfile = structuredClone(profile);
  nextProfile.installed[name] = {
    files: nonAppFiles,
    source: entry.source,
    exclude_apps: true,
  };
  let nextProfileBody;
  try {
    nextProfileBody = serializeProfile(root, nextProfile);
  } catch (error) {
    return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
  }

  try {
    resolveMutationPath(root, WORKSPACE_PATHS.PROFILE);
    const currentProfileBytes = exists(currentProfilePath) ? fs.readFileSync(currentProfilePath) : null;
    if (!currentProfileBytes || !authorizedProfileBytes.equals(currentProfileBytes)) {
      return { ok: false, code: 2, mutation: 'none', error: `profile changed after authorizing remove-app of pack "${name}"; refusing deletion` };
    }
  } catch (error) {
    return { ok: false, code: 2, mutation: 'none', error: error instanceof Error ? error.message : String(error) };
  }

  const transactionRoot = fs.mkdtempSync(path.join(os.tmpdir(), `dude-compose-remove-app-${name}-`));
  /** @type {{ relPath: string, absolutePath: string, backup: string }[]} */
  const removed = [];
  try {
    try {
      for (const target of resolvedTargets) {
        if (!exists(target.absolutePath)) continue;
        const backup = path.join(transactionRoot, ...target.relPath.split('/'));
        copyRecursive(target.absolutePath, backup);
        removed.push({ ...target, backup });
      }
      for (const target of removed) {
        removePath(target.absolutePath);
      }
      writeProfileDocument(root, nextProfileBody);
    } catch (error) {
      /** @type {string[]} */
      const rollbackErrors = [];
      for (const target of [...removed].reverse()) {
        try {
          removePath(target.absolutePath);
          copyRecursive(target.backup, target.absolutePath);
        } catch (rollbackError) {
          rollbackErrors.push(`${target.relPath}: ${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}`);
        }
      }
      try {
        fs.writeFileSync(currentProfilePath, authorizedProfileBytes);
        sweepProfileTransactionResidue(currentProfilePath);
      } catch (rollbackError) {
        rollbackErrors.push(`${WORKSPACE_PATHS.PROFILE}: ${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}`);
      }
      return {
        ok: false,
        code: 2,
        mutation: rollbackErrors.length > 0 ? 'uncertain' : 'restored',
        error: rollbackErrors.length > 0
          ? `pack remove-app failed (${error instanceof Error ? error.message : String(error)}); rollback failed: ${rollbackErrors.join('; ')}`
          : `pack remove-app failed and was rolled back: ${error instanceof Error ? error.message : String(error)}`,
      };
    }

    return { ok: true, code: 0, result: { removedApp: name, files: removed.map((target) => target.relPath).sort() } };
  } finally {
    removePath(transactionRoot);
  }
}

/**
 * List one catalog's packs with their installed flags, in catalog order.
 * Installed flags come from the profile read before the catalog; reading a
 * remote catalog can wait, so the list is refused if that profile changed
 * meanwhile rather than answered from a stale membership. A catalog that no
 * permitted read finds is refused with the source and folder searched; an
 * existing empty catalog lists no packs. A `custom` source is read as given
 * (see `resolveCatalogDir`), and a location holding one pack lists that pack.
 * @param {{ root: string, library?: string, packsPath?: string, fetch?: boolean, source?: string, ref?: string, custom?: boolean, useCase?: string }} args
 * @returns {Promise<{ ok: boolean, code: number, result?: any, error?: string }>}
 */
async function cmdList({ root, library, packsPath, fetch = true, source, ref, custom, useCase }) {
  if (useCase !== undefined && (typeof useCase !== 'string' || !USE_CASE_ID_RE.test(useCase))) {
    return { ok: false, code: 1, error: `invalid use case: ${JSON.stringify(useCase)}` };
  }
  const selection = selectPacksPath(root, packsPath);
  if ('error' in selection) return { ok: false, code: selection.code, error: selection.error };
  const loadedProfile = loadProfile(root);
  if ('error' in loadedProfile) return { ok: false, code: 2, error: loadedProfile.error };
  const { profile, bytes: profileBytes } = loadedProfile;
  const installedSet = new Set(Object.keys(profile.installed));
  const cat = await resolveSelectedCatalogDir({
    root, library, packsPath: selection.packsPath, explicitPath: selection.explicitPath, fetch, source, ref, custom,
  });
  if ('error' in cat) return { ok: false, code: 2, error: cat.error };
  /** @type {{ packs: { name: string, installed: boolean, description: string, use_cases: string[] }[] } | { error: string }} */
  let listed;
  try {
    listed = listResolvedPacks(cat, installedSet);
  } catch (error) {
    listed = { error: error instanceof Error ? error.message : String(error) };
  }
  const released = await releaseResolved(cat);
  if ('error' in listed || released) {
    return { ok: false, code: 2, error: ['error' in listed ? listed.error : '', released].filter(Boolean).join('; ') };
  }
  try {
    if (!profileUnchanged(root, profileBytes)) {
      return { ok: false, code: 2, error: 'profile changed while the catalog was read; refusing stale installed flags' };
    }
  } catch (error) {
    return { ok: false, code: 2, error: error instanceof Error ? error.message : String(error) };
  }
  const { packs } = listed;
  return {
    ok: true,
    code: 0,
    result: {
      packs: useCase === undefined ? packs : packs.filter((pack) => pack.use_cases.includes(useCase)),
      enabled_packs: [...installedSet].sort(),
      origin: cat.origin,
    },
  };
}

/**
 * Read every pack manifest in one catalog directory. Invalid metadata fails the
 * whole list rather than dropping that pack.
 * @param {string} dir
 * @param {Set<string>} installedSet
 * @returns {{ packs: { name: string, installed: boolean, description: string, use_cases: string[] }[] } | { error: string }}
 */
function listCatalogPacks(dir, installedSet) {
  const packs = [];
  for (const name of availablePacks(dir)) {
    let metadata;
    try {
      metadata = parsePackManifestMetadata(fs.readFileSync(path.join(dir, name, 'pack.md'), 'utf8'));
    } catch (error) {
      return { error: `pack "${name}" has invalid metadata: ${error instanceof Error ? error.message : String(error)}` };
    }
    packs.push({
      name,
      installed: installedSet.has(name),
      description: metadata.description,
      use_cases: metadata.useCases,
    });
  }
  return { packs };
}

/**
 * The packs of one resolved catalog: every direct pack of a folder of packs,
 * or the one pack a custom location holds, named by its pack.md alone. Invalid
 * metadata, or a single pack without a declared name, fails the whole list.
 * @param {{ dir: string, origin: string, layout?: Layout }} catalog
 * @param {Set<string>} installedSet
 * @returns {{ packs: { name: string, installed: boolean, description: string, use_cases: string[] }[] } | { error: string }}
 */
function listResolvedPacks(catalog, installedSet) {
  if (catalog.layout !== 'pack') return listCatalogPacks(catalog.dir, installedSet);
  let metadata;
  try {
    metadata = parsePackManifestMetadata(fs.readFileSync(path.join(catalog.dir, 'pack.md'), 'utf8'));
  } catch (error) {
    return { error: `the pack in ${catalog.origin} has invalid metadata: ${error instanceof Error ? error.message : String(error)}` };
  }
  if (!metadata.name) return { error: `the pack in ${catalog.origin} must declare its name in pack.md` };
  return {
    packs: [{
      name: metadata.name,
      installed: installedSet.has(metadata.name),
      description: metadata.description,
      use_cases: metadata.useCases,
    }],
  };
}

/**
 * List a catalog `resolveCatalogDir` already resolved, built-in or custom, one
 * pack or a folder of packs, without reading or acquiring it again: its packs
 * with installed flags from the profile read now, in `cmdList`'s answer shape.
 * The caller still releases an acquired catalog with its `dispose()`.
 * @param {{ root: string, catalog: { dir: string, origin: string, layout?: Layout } }} args
 * @returns {{ ok: boolean, code: number, result?: any, error?: string }}
 */
function listResolvedCatalog({ root, catalog }) {
  const loadedProfile = loadProfile(root);
  if ('error' in loadedProfile) return { ok: false, code: 2, error: loadedProfile.error };
  const installedSet = new Set(Object.keys(loadedProfile.profile.installed));
  /** @type {ReturnType<typeof listResolvedPacks>} */
  let listed;
  try {
    listed = listResolvedPacks(catalog, installedSet);
  } catch (error) {
    listed = { error: error instanceof Error ? error.message : String(error) };
  }
  if ('error' in listed) return { ok: false, code: 2, error: listed.error };
  return {
    ok: true,
    code: 0,
    result: { packs: listed.packs, enabled_packs: [...installedSet].sort(), origin: catalog.origin },
  };
}

/**
 * @param {{ root: string }} args
 * @returns {{ ok: boolean, code: number, result: any }}
 */
function cmdStatus({ root }) {
  const loadedProfile = loadProfile(root);
  if ('error' in loadedProfile) return { ok: false, code: 2, error: loadedProfile.error };
  const { profile } = loadedProfile;
  return {
    ok: true,
    code: 0,
    result: {
      enabled_packs: Object.keys(profile.installed).sort(),
      installed: profile.installed,
    },
  };
}

/**
 * Verify catalog packs by temp-installing each into a throwaway copy of the
 * current bundle and running dude-lint against it. Reports per-pack warning /
 * failure / leftover counts. This is the pack-source lint integration: it
 * surfaces issues (stale handles, malformed frontmatter, removal leftovers)
 * that the core linter cannot see while a pack still lives in the catalog.
 *
 * Only a local catalog is verified: the selected catalog folder beneath the
 * root, or an explicit `library`. Each throwaway copy receives that catalog at
 * the selected folder, beside the copied manifest, and installs from it there.
 * A missing catalog fails rather than passing over zero packs; an existing
 * empty catalog verifies none.
 *
 * An explicit `library` is copied from its real location, so a link to a
 * catalog verifies as `list` and `add` read it; the selected folder beneath the
 * root is still resolved without following a link. A link or other unsupported
 * entry inside the copied bundle or catalog is refused as an operation error
 * that fails the whole verify, since every pack's copy would meet it.
 * @param {{ root: string, library?: string, packsPath?: string }} a
 * @returns {Promise<{ ok: boolean, code: number, result?: any, error?: string }>}
 */
async function cmdVerify({ root, library, packsPath }) {
  const selection = selectPacksPath(root, packsPath);
  if ('error' in selection) return { ok: false, code: selection.code, error: selection.error };
  try {
    await loadProjectionDependencies(root);
  } catch (error) {
    return { ok: false, code: 2, error: error instanceof Error ? error.message : String(error) };
  }
  const catalog = localCatalog(root, library, selection.packsPath);
  if ('error' in catalog) return { ok: false, code: 2, error: catalog.error };
  if (!isDir(catalog.dir)) {
    return { ok: false, code: 2, error: `no pack catalog found ${catalog.where}; verify reads only a local catalog` };
  }
  let catalogDir = catalog.dir;
  if (library) {
    try {
      catalogDir = fs.realpathSync(catalog.dir);
    } catch (error) {
      return { ok: false, code: 2, error: `cannot read the pack catalog ${catalog.where}: ${error instanceof Error ? error.message : String(error)}` };
    }
  }
  const lintPath = fileURLToPath(new URL('../dude-lint/lint.mjs', import.meta.url));
  const profile = profileVerificationDiagnostic(root);
  const names = availablePacks(catalogDir);
  /** @type {{ name: string, warnings: number, failures: number, leftovers: number, error?: string }[]} */
  const verified = [];

  for (const name of names) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `dude-verify-${name}-`));
    try {
      try {
        for (const location of PACK_INSTALL_LOCATIONS) {
          const srcAbs = path.join(root, ...location.split('/'));
          if (isDir(srcAbs)) copyRecursive(srcAbs, path.join(tmp, ...location.split('/')));
        }
        const metadataSource = path.join(root, ...WORKSPACE_PATHS.METADATA_DIR.split('/'));
        if (isDir(metadataSource)) {
          copyRecursive(metadataSource, path.join(tmp, ...WORKSPACE_PATHS.METADATA_DIR.split('/')));
        }
        copyRecursive(catalogDir, path.join(tmp, ...selection.packsPath.split('/')));
      } catch (error) {
        return {
          ok: false,
          code: 2,
          error: `verify cannot copy the bundle and its catalog into a throwaway root: ${error instanceof Error ? error.message : String(error)}`,
        };
      }

      const add = await cmdAdd({
        root: tmp,
        packsPath: selection.packsPath,
        name,
        force: false,
        fetch: false,
        validateDiscoveryMetadata: false,
      });
      if (!add.ok) {
        verified.push({ name, warnings: 0, failures: 1, leftovers: 0, error: add.error });
        continue;
      }
      const lint = spawnSync(process.execPath, [lintPath, tmp], { encoding: 'utf8' });
      const out = `${lint.stdout || ''}${lint.stderr || ''}`;
      const m = /Findings:\s*(\d+)\s*warning\(s\),\s*(\d+)\s*failure\(s\)/.exec(out);
      const warnings = m ? Number(m[1]) : 0;
      const failures = m ? Number(m[2]) : lint.status ? 1 : 0;

      const removal = cmdRemove({ root: tmp, name });
      let leftovers = 0;
      for (const location of PACK_INSTALL_LOCATIONS) {
        const subAbs = path.join(tmp, ...location.split('/'));
        if (!isDir(subAbs)) continue;
        for (const e of fs.readdirSync(subAbs)) {
          if (belongsToPack(`${location}/${e}`, name)) leftovers += 1;
        }
      }
      verified.push({
        name,
        warnings,
        failures,
        leftovers,
        ...(!removal.ok ? { error: removal.error } : {}),
      });
    } finally {
      removePath(tmp);
    }
  }

  const profileFailed = profile.status === 'invalid';
  const anyFail = profileFailed || verified.some((v) => v.failures > 0 || v.leftovers > 0 || v.error);
  return { ok: !anyFail, code: anyFail ? 2 : 0, result: { verified, profile } };
}

/* --------------------------------------------------------------------- cli */

const HELP = `dude-compose — install / remove optional packs

Usage:
  node compose.mjs list [--use-case <id>] list catalog packs (local or fetched) + installed
  node compose.mjs status               list installed packs
  node compose.mjs add <name>           install a pack into .github/ (optional --no-apps)
  node compose.mjs remove <name>        uninstall a pack
  node compose.mjs refresh <name>       update an installed pack from its current source
  node compose.mjs add-app <name>       install only mini-app(s) for an installed pack
  node compose.mjs remove-app <name>    remove only mini-app(s) from an installed pack
  node compose.mjs verify               temp-install + lint every local catalog pack

Flags:
  --root <dir>        bundle root (default: cwd)
  --packs-path <path> catalog folder relative to a repository root, for list, add,
                      refresh, add-app, and verify; this invocation only
                      (default: the manifest's packs_path, else packs);
                      for a custom --source or a custom pack's recorded
                      location, a folder below that local folder or
                      repository's root
  --library <dir>     local catalog directory, in place of <root>/<catalog folder>
  --source <loc>      list, add, refresh, add-app: a custom source read as given,
                      never with the catalog folder appended: a folder or repository
                      URL holding one pack or pack folders; a GitHub folder URL
                      https://github.com/<owner>/<repo>/tree/<ref>/<folder>
                      names a folder. Exclusive: skips the local catalog and
                      never falls back. Without it, refresh and add-app read a
                      custom pack's recorded location, and any other pack from the
                      catalog
  --ref <ref>         ref for source resolution (default: a folder URL's or a
                      custom pack's recorded ref, else manifest / main)
  --no-fetch          never fetch; read only a local catalog or folder
  --no-apps           on add: install non-app pack artifacts only and record exclude_apps
  --json              machine-readable output
  --dry-run           preview add, remove, refresh, add-app, or remove-app without writing
  --force             overwrite existing files on add
  --use-case <id>     exact discovery filter for list
`;

/** Commands that read a catalog, and so accept `--packs-path`. */
const CATALOG_COMMANDS = Object.freeze(['list', 'add', 'refresh', 'add-app', 'verify']);

/**
 * @param {string[]} argv
 * @returns {{ cmd?: string, name?: string, root: string, library?: string, packsPath?: string, json: boolean, force: boolean, dryRun: boolean, fetch: boolean, includeApps: boolean, noAppsSeen?: boolean, help: boolean, useCase?: string, useCaseSeen?: boolean, packsPathSeen?: boolean, usageError?: string }}
 */
function parseArgs(argv) {
  /** @type {any} */
  const out = { root: process.cwd(), json: false, force: false, dryRun: false, fetch: true, includeApps: true, help: false };
  /** @type {string[]} */
  const positionals = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') out.json = true;
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--force') out.force = true;
    else if (a === '--no-fetch') out.fetch = false;
    else if (a === '--no-apps') { out.includeApps = false; out.noAppsSeen = true; }
    else if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--root') out.root = argv[++i];
    else if (a === '--library') out.library = argv[++i];
    else if (a === '--source') out.source = argv[++i];
    else if (a === '--ref') out.ref = argv[++i];
    else if (a === '--packs-path') {
      const repeated = out.packsPathSeen === true;
      out.packsPathSeen = true;
      if (repeated) out.usageError ||= '--packs-path may be specified only once';
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('-')) {
        out.usageError ||= '--packs-path requires a path';
      } else {
        i += 1;
        // Checked here, before any command reads the manifest or a catalog.
        try {
          out.packsPath = normalizePacksPath(value, '--packs-path');
        } catch (error) {
          out.usageError ||= error instanceof Error ? error.message : String(error);
        }
      }
    } else if (a.startsWith('--packs-path=')) {
      out.packsPathSeen = true;
      out.usageError ||= '--packs-path requires a separate path';
    }
    else if (a === '--use-case') {
      const repeated = out.useCaseSeen === true;
      out.useCaseSeen = true;
      if (repeated) out.usageError ||= '--use-case may be specified only once';
      const value = argv[i + 1];
      if (!value || value.startsWith('-')) {
        out.usageError ||= '--use-case requires an identifier';
      } else {
        i += 1;
        out.useCase = value;
        if (!USE_CASE_ID_RE.test(value)) {
          out.usageError ||= `invalid use case: ${JSON.stringify(value)}`;
        }
      }
    } else if (a.startsWith('--use-case=')) {
      out.useCaseSeen = true;
      out.usageError ||= '--use-case requires a separate identifier';
    }
    else if (a.startsWith('--')) out.help = true;
    else positionals.push(a);
  }
  out.cmd = positionals[0];
  out.name = positionals[1];
  if (out.dryRun && !['add', 'remove', 'refresh', 'add-app', 'remove-app'].includes(out.cmd)) out.help = true;
  if (out.noAppsSeen && out.cmd !== 'add') {
    out.usageError ||= '--no-apps is only supported by add';
  }
  if (out.useCaseSeen && out.cmd !== 'list') {
    out.usageError ||= '--use-case is only supported by list';
  }
  if (out.packsPathSeen && !CATALOG_COMMANDS.includes(out.cmd)) {
    out.usageError ||= '--packs-path is only supported by list, add, refresh, add-app, and verify';
  }
  return out;
}

/** @param {any} r @param {boolean} json @param {string | undefined} useCase */
function report(r, json, useCase) {
  if (json) {
    process.stdout.write(JSON.stringify(
      r.ok
        ? { ok: true, ...r.result }
        : { ok: false, error: r.error, ...r.result, ...(r.plan ? { plan: r.plan } : {}) },
      null,
      2,
    ) + '\n');
    return;
  }
  const res = r.result || {};
  if (!r.ok && !res.verified) {
    process.stderr.write(`[FAIL] ${r.error}\n`);
    return;
  }
  if (res.packs) {
    if (res.origin && res.origin !== 'local') {
      process.stdout.write(`# catalog: ${res.origin}\n`);
    }
    for (const p of res.packs) {
      process.stdout.write(`${p.installed ? '[x]' : '[ ]'} ${p.name}${p.description ? ' — ' + p.description : ''}\n`);
    }
    if (res.packs.length === 0) {
      process.stdout.write(
        useCase === undefined
          ? 'No packs available in the catalog.\n'
          : `No packs match use case "${useCase}".\n`,
      );
    }
    if (res.note) process.stderr.write(`[INFO] ${res.note}\n`);
  } else if (res.refreshed) {
    process.stdout.write(
      `[OK] refreshed pack "${res.refreshed}" (${res.replaced.length} replaced, ${res.added.length} added, ${res.removed.length} removed)\n`
    );
  } else if (res.previewed) {
    process.stdout.write(
      `[OK] previewed pack "${res.previewed}" (${res.replaced.length} replaced, ${res.added.length} added, ${res.removed.length} removed)\n`
    );
  } else if (res.addedApp) {
    const from = res.origin && res.origin !== 'local' ? ` from ${res.origin}` : '';
    process.stdout.write(
      res.alreadyInstalled
        ? `[INFO] mini-app(s) for pack "${res.addedApp}" already installed\n`
        : `[OK] installed mini-app(s) for pack "${res.addedApp}" (${res.files.length} item(s))${from}\n`
    );
  } else if (res.removedApp) {
    process.stdout.write(`[OK] removed mini-app(s) from pack "${res.removedApp}" (${res.files.length} item(s))\n`);
  } else if (res.added) {
    const from = res.origin && res.origin !== 'local' ? ` from ${res.origin}` : '';
    process.stdout.write(
      res.alreadyInstalled
        ? `[INFO] pack "${res.added}" already installed\n`
        : `[OK] installed pack "${res.added}" (${res.files.length} item(s))${from}\n`
    );
  } else if (res.removed) {
    process.stdout.write(`[OK] removed pack "${res.removed}" (${res.files.length} item(s))\n`);
  } else if (res.enabled_packs) {
    process.stdout.write(res.enabled_packs.length ? `Installed: ${res.enabled_packs.join(', ')}\n` : 'No packs installed.\n');
  } else if (res.verified) {
    if (res.profile.status === 'invalid') {
      process.stdout.write(`[FAIL] invalid profile: ${(res.profile.conflicts ?? []).join('; ')}\n`);
    }
    if (res.verified.length === 0) process.stdout.write('No packs available in the catalog.\n');
    for (const v of res.verified) {
      const bad = v.failures > 0 || v.leftovers > 0 || v.error;
      const detail = v.error
        ? `error: ${v.error}`
        : `${v.warnings} warning(s), ${v.failures} failure(s), ${v.leftovers} leftover(s)`;
      process.stdout.write(`${bad ? '[FAIL]' : '[OK]  '} ${v.name} — ${detail}\n`);
    }
  } else if (res.items) {
    if (Array.isArray(res.tools)) {
      const missing = res.tools.filter((tool) => !tool.found).map((tool) => tool.name);
      process.stdout.write(
        `[OK] add preview: ${res.items.length} item(s), ${res.conflicts.length} conflict(s), ${missing.length ? `missing tools: ${missing.join(', ')}` : 'no missing tools'}\n`
      );
    } else {
      process.stdout.write(
        `[OK] add-app preview: ${res.items.length} item(s), ${res.conflicts.length} conflict(s)\n`
      );
    }
  } else if (res.files) {
    process.stdout.write(`[OK] remove preview: ${res.files.length} recorded file(s)\n`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.usageError) {
    report({ ok: false, code: 1, error: args.usageError }, args.json, args.useCase);
    process.exit(1);
  }
  if (args.help || !args.cmd) {
    process.stdout.write(HELP);
    process.exit(args.help ? 0 : 1);
  }
  const root = path.resolve(args.root);
  // An explicit --library replaces only the local candidate; without one, the
  // selected catalog folder beneath the root is tried.
  const library = args.library ? path.resolve(args.library) : undefined;
  const { packsPath } = args;
  // A --source on the command line is a custom source, read as given, for list,
  // add, and refresh alike.
  const custom = Boolean(args.source);

  /** @type {{ ok: boolean, code: number, result?: any, error?: string }} */
  let r;
  switch (args.cmd) {
    case 'list':
      r = await cmdList({
        root,
        library,
        packsPath,
        fetch: args.fetch,
        source: args.source,
        ref: args.ref,
        custom,
        useCase: args.useCase,
      });
      break;
    case 'status':
      r = cmdStatus({ root });
      break;
    case 'add':
      if (!args.name) {
        r = { ok: false, code: 1, error: 'add requires a pack name' };
      } else {
        const addArgs = {
          root,
          library,
          packsPath,
          name: args.name,
          force: args.force,
          fetch: args.fetch,
          source: args.source,
          ref: args.ref,
          custom,
          includeApps: args.includeApps,
        };
        r = args.dryRun ? await cmdPreviewAdd(addArgs) : await cmdAdd(addArgs);
      }
      break;
    case 'remove':
      if (!args.name) {
        r = { ok: false, code: 1, error: 'remove requires a pack name' };
      } else {
        r = args.dryRun ? cmdPreviewRemove({ root, name: args.name }) : cmdRemove({ root, name: args.name });
      }
      break;
    case 'add-app':
      if (!args.name) {
        r = { ok: false, code: 1, error: 'add-app requires a pack name' };
      } else {
        const addAppArgs = {
          root, library, packsPath, name: args.name, fetch: args.fetch, source: args.source, ref: args.ref, custom,
        };
        r = args.dryRun ? await cmdPreviewAddApp(addAppArgs) : await cmdAddApp(addAppArgs);
      }
      break;
    case 'remove-app':
      if (!args.name) {
        r = { ok: false, code: 1, error: 'remove-app requires a pack name' };
      } else {
        r = args.dryRun ? cmdPreviewRemoveApp({ root, name: args.name }) : cmdRemoveApp({ root, name: args.name });
      }
      break;
    case 'refresh':
      if (!args.name) {
        r = { ok: false, code: 1, error: 'refresh requires a pack name' };
      } else {
        const refreshArgs = {
          root, library, packsPath, name: args.name, fetch: args.fetch, source: args.source, ref: args.ref, custom,
        };
        r = args.dryRun ? await cmdPreviewRefresh(refreshArgs) : await cmdRefresh(refreshArgs);
      }
      break;
    case 'verify':
      r = await cmdVerify({ root, library, packsPath });
      break;
    default:
      r = { ok: false, code: 1, error: `unknown command: ${args.cmd}` };
  }

  report(r, args.json, args.useCase);
  process.exit(r.code);
}

/**
 * Is this module being executed directly (vs. imported)? Robust to script
 * paths that contain spaces (percent-encoded in a `file://` URL) and to symlinks
 * (e.g. macOS `/tmp` -> `/private/tmp`), where `import.meta.url` is realpath-
 * resolved but `process.argv[1]` is not.
 * @param {string} metaUrl `import.meta.url`
 * @param {string | undefined} argv1 `process.argv[1]`
 * @returns {boolean}
 */
function isMainModule(metaUrl, argv1) {
  if (!argv1) return false;
  try {
    return fs.realpathSync(fileURLToPath(metaUrl)) === fs.realpathSync(path.resolve(argv1));
  } catch {
    return false;
  }
}

// Run only when invoked directly (allows importing for tests).
if (isMainModule(import.meta.url, process.argv[1])) {
  void main();
}

export {
  cmdAdd,
  cmdPreviewAdd,
  cmdRemove,
  cmdPreviewRemove,
  cmdRefresh,
  cmdPreviewRefresh,
  cmdAddApp,
  cmdPreviewAddApp,
  cmdRemoveApp,
  cmdPreviewRemoveApp,
  cmdList,
  cmdStatus,
  cmdVerify,
  readProfile,
  availablePacks,
  packArtifacts,
  resolvePackDir,
  resolveCatalogDir,
  listResolvedCatalog,
  readManifestSource,
  isMainModule,
};
