// @ts-check
/**
 * The project's pack catalog folder: the optional `packs_path` field of the
 * bundle manifest, relative to the repository root. An absent field selects
 * `packs`; nothing else is searched, and an invalid value is reported rather
 * than replaced by that default.
 *
 * This module owns the default, the field's value rules, reading the project's
 * value, and resolving a selected catalog beneath a repository or source root.
 * Callers keep their own rules for the other manifest fields, including which
 * keys they accept.
 *
 * Validating a value never touches the filesystem, so a manifest is valid
 * whether or not its catalog exists: a core-only release ships none. Resolution
 * reuses the workspace mutation-safe checks; whether the resolved catalog exists
 * or is empty is the caller's question.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  WORKSPACE_PATHS,
  normalizeWorkspacePath,
  resolveMutationPath,
} from './workspace-paths.mjs';

/** The bundle-manifest field that names the project's catalog folder. */
export const PACKS_PATH_FIELD = 'packs_path';

/** The catalog folder selected when the manifest has no `packs_path`. */
export const DEFAULT_PACKS_PATH = 'packs';

// A lone letter before the colon is a Windows drive, so only longer schemes are
// URLs. An scp-style address (`git@host:owner/repo`) also names a remote.
const URL_SCHEME_RE = /^[A-Za-z][A-Za-z0-9+.-]+:/;
const SCP_ADDRESS_RE = /^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+:/;
const DRIVE_RE = /^[A-Za-z]:/;
const MANIFEST_JSON_RE = /```json\s*\r?\n([\s\S]*?)\r?\n```/;

/**
 * Describe why a catalog path is invalid. A valid path is a non-empty string
 * naming a folder below a repository root: not absolute or drive-qualified, not
 * a URL or remote address, and without a parent-traversal, empty, or `.`
 * component. Backslashes, one leading `./`, and trailing slashes normalize as
 * workspace paths do. A drive-qualified component is refused anywhere because
 * Windows reads `a/c:b` as a drive change rather than a folder named `c:b`, and
 * the manifest is shared across platforms. Messages name the field, never the
 * rejected value, which may carry a credential typed into a URL.
 * @param {unknown} value
 * @param {string} label how the message names the value
 * @returns {string | null} the problem, or null when the path is valid
 */
function packsPathProblem(value, label) {
  if (typeof value !== 'string') return `${label} must be a string`;
  if (!value.trim()) return `${label} must not be empty`;
  const slashed = value.replace(/\\/g, '/');
  const parts = normalizeWorkspacePath(value).split('/');
  if (path.posix.isAbsolute(slashed) || path.win32.isAbsolute(slashed) || parts.some((part) => DRIVE_RE.test(part))) {
    return `${label} must be relative to the repository root, not an absolute or drive-qualified path`;
  }
  if (URL_SCHEME_RE.test(slashed) || SCP_ADDRESS_RE.test(slashed)) {
    return `${label} must name a folder in the repository, not a URL or remote address`;
  }
  if (parts.includes('..')) return `${label} must not contain a parent-traversal ('..') component`;
  if (parts.some((part) => part === '' || part === '.')) {
    return `${label} must name a folder below the repository root, without empty or '.' components`;
  }
  return null;
}

/**
 * Validate a supplied catalog path and return it normalized, for example
 * `./resources/capabilities/` as `resources/capabilities`.
 * @param {unknown} value
 * @param {string} [label] how an error names the value, such as a command option
 * @returns {string}
 * @throws {Error} naming `label` when the path is invalid
 */
export function normalizePacksPath(value, label = PACKS_PATH_FIELD) {
  const problem = packsPathProblem(value, label);
  if (problem) throw new Error(problem);
  return normalizeWorkspacePath(/** @type {string} */ (value));
}

/**
 * The optional-field check for a parsed bundle manifest: an absent `packs_path`
 * is valid and selects the default; a present one must be a valid catalog path.
 * Other fields are not judged here.
 * @param {Record<string, unknown>} manifest the manifest's parsed JSON object
 * @returns {string | null} a problem naming `packs_path`, or null
 */
export function manifestPacksPathProblem(manifest) {
  const value = manifest[PACKS_PATH_FIELD];
  return value === undefined ? null : packsPathProblem(value, PACKS_PATH_FIELD);
}

/**
 * The catalog folder a parsed bundle manifest selects: its normalized
 * `packs_path`, or the default when the field is absent.
 * @param {Record<string, unknown>} manifest the manifest's parsed JSON object
 * @returns {string}
 * @throws {Error} naming `packs_path` when the field is invalid
 */
export function manifestPacksPath(manifest) {
  const value = manifest[PACKS_PATH_FIELD];
  return value === undefined ? DEFAULT_PACKS_PATH : normalizePacksPath(value);
}

/**
 * Read the project's catalog folder from the bundle manifest beneath `root`.
 * A missing manifest holds no setting, so the default applies. A manifest whose
 * fenced JSON object cannot be read, or whose `packs_path` is invalid, throws:
 * the default never stands in for a setting that cannot be read. The manifest
 * is located with the workspace mutation-safe checks.
 * @param {string} root the repository root
 * @returns {string} the normalized repository-relative catalog folder
 */
export function readProjectPacksPath(root) {
  const manifestPath = resolveMutationPath(root, WORKSPACE_PATHS.BUNDLE_MANIFEST);
  let stat;
  try {
    stat = fs.lstatSync(manifestPath);
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return DEFAULT_PACKS_PATH;
    throw error;
  }
  const where = WORKSPACE_PATHS.BUNDLE_MANIFEST;
  if (!stat.isFile()) throw new Error(`${where} must be a regular file to read ${PACKS_PATH_FIELD}`);
  const block = MANIFEST_JSON_RE.exec(fs.readFileSync(manifestPath, 'utf8'));
  if (!block) throw new Error(`${where} has no fenced JSON block to read ${PACKS_PATH_FIELD} from`);
  let data;
  try {
    data = JSON.parse(block[1]);
  } catch {
    data = null;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`${where} JSON is malformed, so ${PACKS_PATH_FIELD} cannot be read`);
  }
  const problem = manifestPacksPathProblem(data);
  if (problem) throw new Error(`${where}: ${problem}`);
  return manifestPacksPath(data);
}

/**
 * Resolve a catalog folder beneath a repository or source root. The path is
 * validated before any filesystem access, then resolved with the workspace
 * mutation-safe checks, which refuse a symbolic link at any existing component
 * and an existing non-directory above the catalog. A missing catalog still
 * resolves; it is never created here.
 * @param {string} root the root the catalog path is relative to
 * @param {string} packsPath the selected catalog folder
 * @returns {string} the absolute catalog directory
 */
export function resolvePackCatalog(root, packsPath) {
  return resolveMutationPath(root, normalizePacksPath(packsPath));
}
