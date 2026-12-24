// @ts-check
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { compile, optimize } from '@tailwindcss/node';
import { Scanner } from '@tailwindcss/oxide';

const TOOL_ROOT = path.dirname(fileURLToPath(import.meta.url));
const REPOSITORY_ROOT = path.resolve(TOOL_ROOT, '..', '..');
const FRONTEND_DIRECTORY = path.join(REPOSITORY_ROOT, 'src', 'extensions', 'dude', 'frontend');
const ENTRY_FILE = path.join(FRONTEND_DIRECTORY, 'app.jsx');
const STYLES_FILE = path.join(FRONTEND_DIRECTORY, 'styles.css');
const ASSETS_DIRECTORY = path.join(REPOSITORY_ROOT, 'src', 'extensions', 'dude', 'ui', 'assets');
const CSS_OUTPUT_FILE = path.join(ASSETS_DIRECTORY, 'app.css');
const OUTPUT_FILE = path.join(ASSETS_DIRECTORY, 'app.js');
const LEGAL_OUTPUT_FILE = `${OUTPUT_FILE}.LEGAL.txt`;
const DEPENDENCY_DIRECTORY = path.join(TOOL_ROOT, 'node_modules');
const PELE_DIRECTORY = path.join(DEPENDENCY_DIRECTORY, 'pele');
const PELE_OUTPUT_FILE = path.join(ASSETS_DIRECTORY, 'pele.js');
const VIEWER_OUTPUT_FILE = path.join(ASSETS_DIRECTORY, 'viewer.js');
const ALLOWED_OUTPUTS = new Set(['app.css', 'app.js', 'app.js.LEGAL.txt', 'pele.js', 'viewer.js']);
const LICENSE_FILENAME = /^(?:licen[cs]e|copying)(?:\.[A-Za-z0-9._-]+)?$/i;
const PACKAGE_SECTION_START = '----- BEGIN BUNDLED PACKAGE LICENSE -----';
const PACKAGE_SECTION_END = '----- END BUNDLED PACKAGE LICENSE -----';

/** @param {string} candidate */
function lstatOrNull(candidate) {
  try {
    return fs.lstatSync(candidate);
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return null;
    throw error;
  }
}

/** @param {string} base @param {string} candidate */
function isPathWithin(base, candidate) {
  const relative = path.relative(base, candidate);
  return relative !== ''
    && relative !== '..'
    && !relative.startsWith(`..${path.sep}`)
    && !path.isAbsolute(relative);
}

/** @param {string} base @param {string} candidate */
function isPathWithinOrEqual(base, candidate) {
  const relative = path.relative(base, candidate);
  return relative === '' || (
    relative !== '..'
    && !relative.startsWith(`..${path.sep}`)
    && !path.isAbsolute(relative)
  );
}

/** @param {string} value */
function codeUnitKey(value) {
  return value.split(path.sep).join('/');
}

/** @param {Buffer} bytes @param {string} label */
function decodeNotice(bytes, label) {
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error(`${label} is not valid UTF-8`);
  }
  if (!text.trim() || text.includes('\0')) throw new Error(`${label} is empty or unsafe`);
  return text;
}

/** @param {string} text @param {string} label */
function verifyCompleteMitNotice(text, label) {
  const normalized = text.replace(/\s+/g, ' ').toLowerCase();
  for (const required of [
    'copyright',
    'permission is hereby granted, free of charge',
    'the above copyright notice and this permission notice shall be included',
    'without warranty of any kind',
    'in no event shall the authors or copyright holders be liable',
  ]) {
    if (!normalized.includes(required)) {
      throw new Error(`${label} is missing complete MIT terms: ${required}`);
    }
  }
}

/**
 * Resolve one esbuild input to its npm package root. Inputs outside the scoped
 * dependency directory return null; inputs under any other node_modules tree
 * are rejected by collectBundledPackageLicenses.
 * @param {string} input
 * @param {{repositoryRoot:string, dependencyDirectory:string}} roots
 */
export function resolveBundledPackageRoot(input, roots) {
  if (typeof input !== 'string' || !input) throw new Error('esbuild emitted an invalid input path');
  const inputPath = path.isAbsolute(input) ? path.normalize(input) : path.resolve(roots.repositoryRoot, input);
  let relativeInput;
  if (isPathWithin(roots.dependencyDirectory, inputPath)) {
    relativeInput = path.relative(roots.dependencyDirectory, inputPath);
  } else {
    const inputStat = lstatOrNull(inputPath);
    const dependencyStat = lstatOrNull(roots.dependencyDirectory);
    if (!inputStat || !dependencyStat) return null;
    const dependencyRealpath = fs.realpathSync(roots.dependencyDirectory);
    const inputRealpath = fs.realpathSync(inputPath);
    if (!isPathWithin(dependencyRealpath, inputRealpath)) return null;
    relativeInput = path.relative(dependencyRealpath, inputRealpath);
  }

  const parts = relativeInput.split(path.sep);
  let packageStart = 0;
  for (let index = 0; index < parts.length - 1; index += 1) {
    if (parts[index] === 'node_modules') packageStart = index + 1;
  }
  const scoped = parts[packageStart]?.startsWith('@');
  const packageLength = scoped ? 2 : 1;
  const packageParts = parts.slice(packageStart, packageStart + packageLength);
  if (
    packageParts.length !== packageLength
    || packageParts.some((part) => !part || part === '.' || part === '..')
    || (scoped && packageParts[0] === '@')
  ) {
    throw new Error(`cannot resolve bundled package root for input: ${input}`);
  }

  const rootParts = parts.slice(0, packageStart + packageLength);
  const packageRoot = path.join(roots.dependencyDirectory, ...rootParts);
  const packageName = scoped ? `${packageParts[0]}/${packageParts[1]}` : packageParts[0];
  return {
    inputPath,
    packageName,
    packageRoot,
    rootRelative: codeUnitKey(path.relative(roots.dependencyDirectory, packageRoot)),
  };
}

/**
 * @param {{inputPath:string, packageName:string, packageRoot:string, rootRelative:string}} resolved
 * @param {string} dependencyDirectory
 */
function readPackageLicense(resolved, dependencyDirectory) {
  const dependencyRealpath = fs.realpathSync(dependencyDirectory);
  const relativeRootParts = path.relative(dependencyDirectory, resolved.packageRoot).split(path.sep);
  let boundary = dependencyDirectory;
  for (const part of relativeRootParts) {
    boundary = path.join(boundary, part);
    const stat = lstatOrNull(boundary);
    if (!stat?.isDirectory() || stat.isSymbolicLink()) {
      throw new Error(`unsafe bundled package boundary: ${resolved.rootRelative}`);
    }
  }

  const packageRealpath = fs.realpathSync(resolved.packageRoot);
  if (!isPathWithin(dependencyRealpath, packageRealpath)) {
    throw new Error(`bundled package escapes scoped dependencies: ${resolved.rootRelative}`);
  }
  const inputStat = lstatOrNull(resolved.inputPath);
  if (!inputStat?.isFile() || inputStat.isSymbolicLink()) {
    throw new Error(`unsafe bundled package input: ${resolved.inputPath}`);
  }
  const inputRealpath = fs.realpathSync(resolved.inputPath);
  if (!isPathWithin(packageRealpath, inputRealpath)) {
    throw new Error(`bundled package input escapes its package root: ${resolved.inputPath}`);
  }

  const metadataPath = path.join(resolved.packageRoot, 'package.json');
  const metadataStat = lstatOrNull(metadataPath);
  if (!metadataStat?.isFile() || metadataStat.isSymbolicLink()) {
    throw new Error(`missing or unsafe package metadata: ${resolved.rootRelative}/package.json`);
  }
  let metadata;
  try {
    metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
  } catch {
    throw new Error(`invalid package metadata: ${resolved.rootRelative}/package.json`);
  }
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    throw new Error(`invalid package metadata: ${resolved.rootRelative}/package.json`);
  }
  if (metadata.name !== resolved.packageName) {
    throw new Error(`ambiguous package identity at ${resolved.rootRelative}/package.json`);
  }
  if (
    typeof metadata.version !== 'string'
    || !metadata.version
    || /[\s\x00-\x1f]/.test(metadata.version)
    || typeof metadata.license !== 'string'
    || !metadata.license
    || /[\r\n\x00]/.test(metadata.license)
  ) {
    throw new Error(`missing or unsafe package version/license metadata: ${resolved.rootRelative}/package.json`);
  }

  const matchingEntries = fs.readdirSync(resolved.packageRoot, { withFileTypes: true })
    .filter((entry) => LICENSE_FILENAME.test(entry.name))
    .sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
  for (const entry of matchingEntries) {
    if (!entry.isFile() || entry.isSymbolicLink()) {
      throw new Error(`unsafe package license file: ${resolved.rootRelative}/${entry.name}`);
    }
  }
  if (matchingEntries.length > 1) {
    throw new Error(`ambiguous package license files: ${resolved.rootRelative}`);
  }
  if (matchingEntries.length === 0) {
    throw new Error(`missing package license file: ${resolved.rootRelative}`);
  }

  const licensePath = path.join(resolved.packageRoot, matchingEntries[0].name);
  const licenseRealpath = fs.realpathSync(licensePath);
  if (!isPathWithin(packageRealpath, licenseRealpath)) {
    throw new Error(`package license escapes its package root: ${resolved.rootRelative}`);
  }
  const licenseBytes = fs.readFileSync(licensePath);
  const licenseSource = matchingEntries[0].name;

  const licenseText = decodeNotice(licenseBytes, `license for ${metadata.name}@${metadata.version}`);
  if (metadata.license === 'MIT') {
    verifyCompleteMitNotice(licenseText, `license for ${metadata.name}@${metadata.version}`);
  }
  if (licenseText.includes(PACKAGE_SECTION_START) || licenseText.includes(PACKAGE_SECTION_END)) {
    throw new Error(`package license contains reserved section marker: ${resolved.rootRelative}`);
  }
  return {
    license: metadata.license,
    licenseBytes,
    licenseSource,
    name: metadata.name,
    rootRelative: resolved.rootRelative,
    version: metadata.version,
  };
}

/**
 * Derive package records only from inputs that contributed bytes to app.js.
 * @param {{
 *   metafile: import('esbuild').Metafile,
 *   outputFile: string,
 *   repositoryRoot: string,
 *   dependencyDirectory: string,
 * }} options
 */
export function collectBundledPackageLicenses(options) {
  const outputMatches = Object.entries(options.metafile.outputs).filter(([output]) => {
    const absolute = path.isAbsolute(output) ? path.normalize(output) : path.resolve(options.repositoryRoot, output);
    return absolute === path.normalize(options.outputFile);
  });
  if (outputMatches.length !== 1) throw new Error('esbuild metafile does not identify exactly one app.js output');

  const [, output] = outputMatches[0];
  /** @type {Map<string, ReturnType<typeof resolveBundledPackageRoot>>} */
  const roots = new Map();
  for (const [input, contribution] of Object.entries(output.inputs || {})) {
    if (!Number.isFinite(contribution.bytesInOutput) || contribution.bytesInOutput <= 0) continue;
    const resolved = resolveBundledPackageRoot(input, options);
    if (!resolved) {
      const absolute = path.isAbsolute(input) ? path.normalize(input) : path.resolve(options.repositoryRoot, input);
      if (absolute.split(path.sep).includes('node_modules')) {
        throw new Error(`bundled dependency escaped scoped node_modules: ${input}`);
      }
      continue;
    }
    roots.set(resolved.rootRelative, resolved);
  }
  if (roots.size === 0) throw new Error('esbuild metafile contains no bundled npm package inputs');
  return [...roots.values()]
    .sort((left, right) => (
      left.rootRelative < right.rootRelative ? -1 : left.rootRelative > right.rootRelative ? 1 : 0
    ))
    .map((resolved) => readPackageLicense(resolved, options.dependencyDirectory));
}

/** @param {ReturnType<typeof collectBundledPackageLicenses>} packages */
function renderThirdPartyLicenses(packages) {
  /** @type {Buffer[]} */
  const chunks = [Buffer.from(
    '\n\n'
    + '================================================================================\n'
    + 'Third-party package licenses (metafile-derived)\n'
    + '================================================================================\n'
    + 'Only npm packages with code bytes in app.js are listed. Package roots are\n'
    + 'derived from the esbuild output metafile for this build.\n\n',
    'utf8',
  )];
  for (const entry of packages) {
    chunks.push(Buffer.from(
      `${PACKAGE_SECTION_START}\n`
      + `Package: ${JSON.stringify(entry.name)}\n`
      + `Version: ${JSON.stringify(entry.version)}\n`
      + `Package root: ${JSON.stringify(entry.rootRelative)}\n`
      + `License: ${JSON.stringify(entry.license)}\n`
      + `License source: ${JSON.stringify(entry.licenseSource)}\n`
      + 'License text:\n',
      'utf8',
    ));
    chunks.push(entry.licenseBytes);
    if (entry.licenseBytes.at(-1) !== 0x0a) chunks.push(Buffer.from('\n'));
    chunks.push(Buffer.from(`${PACKAGE_SECTION_END}\n\n`, 'utf8'));
  }
  return Buffer.concat(chunks);
}

function prepareAssetsDirectory() {
  const relativeParts = ['src', 'extensions', 'dude', 'ui', 'assets'];
  let current = REPOSITORY_ROOT;
  for (const part of relativeParts) {
    current = path.join(current, part);
    const stat = lstatOrNull(current);
    if (!stat) continue;
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      throw new Error(`refusing unsafe asset boundary: ${path.relative(REPOSITORY_ROOT, current)}`);
    }
  }

  fs.rmSync(ASSETS_DIRECTORY, { recursive: true, force: true });
  fs.mkdirSync(ASSETS_DIRECTORY);
}

function verifyOutputs() {
  const entries = fs.readdirSync(ASSETS_DIRECTORY, { withFileTypes: true });
  const names = entries.map((entry) => entry.name).sort();
  for (const entry of entries) {
    if (!entry.isFile() || !ALLOWED_OUTPUTS.has(entry.name)) {
      throw new Error(`unexpected frontend build output: ${entry.name}`);
    }
  }
  if (
    names.length !== ALLOWED_OUTPUTS.size
    || names.some((name) => !ALLOWED_OUTPUTS.has(name))
  ) {
    throw new Error('frontend build did not emit exactly app.css, app.js, app.js.LEGAL.txt, pele.js, and viewer.js');
  }
}

/**
 * Extract a CSS export target from a package.json `exports` entry.
 * @param {unknown} entry
 * @returns {string | null}
 */
function cssExportTarget(entry) {
  if (typeof entry === 'string') return entry.endsWith('.css') ? entry : null;
  if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
    const record = /** @type {Record<string, unknown>} */ (entry);
    for (const condition of ['style', 'default']) {
      const target = cssExportTarget(record[condition]);
      if (target) return target;
    }
  }
  return null;
}

/**
 * Resolve one candidate CSS file path strictly inside `rootRealpath`, rejecting
 * lexical escapes, symlinks along any path segment, non-`.css` files, and
 * realpath escapes. Returns `null` when the candidate does not exist, is a
 * directory, or lacks `.css` so a caller can probe `.css` extensions before
 * failing closed.
 * @param {string} rootRealpath
 * @param {string} baseRealpath
 * @param {string} candidate
 * @param {string} label
 * @returns {string | null}
 */
function resolveContainedCssFile(rootRealpath, baseRealpath, candidate, label) {
  if (typeof candidate !== 'string' || !candidate || candidate.includes('\0') || candidate.includes('\\')) {
    throw new Error(`unsafe CSS import target: ${label}`);
  }
  const absolute = path.resolve(baseRealpath, candidate);
  if (!isPathWithin(rootRealpath, absolute)) {
    throw new Error(`CSS import escapes allowed boundaries: ${label}`);
  }
  if (!absolute.endsWith('.css')) return null;
  const segments = path.relative(rootRealpath, absolute).split(path.sep);
  let current = rootRealpath;
  for (let index = 0; index < segments.length; index += 1) {
    current = path.join(current, segments[index]);
    const stat = lstatOrNull(current);
    if (!stat) return null;
    if (stat.isSymbolicLink()) {
      throw new Error(`unsafe symlink in CSS import: ${label}`);
    }
    const isFinal = index === segments.length - 1;
    if (!isFinal) {
      if (!stat.isDirectory()) return null;
      continue;
    }
    if (stat.isDirectory()) return null;
    if (!stat.isFile()) {
      throw new Error(`unsafe CSS import target: ${label}`);
    }
  }
  const real = fs.realpathSync(absolute);
  if (!isPathWithin(rootRealpath, real)) {
    throw new Error(`CSS import escapes allowed boundaries: ${label}`);
  }
  return real;
}

/**
 * Resolve bare CSS package imports strictly inside `DEPENDENCY_DIRECTORY` and
 * relative CSS imports strictly inside `FRONTEND_DIRECTORY` or
 * `DEPENDENCY_DIRECTORY`. Always throws an explicit containment Error on
 * unresolved or escaping imports (never returns `false` or `undefined`), so
 * `@tailwindcss/node` never falls back to `enhanced-resolve` parent lookup.
 * @param {string} id
 * @param {string} base
 * @returns {Promise<string>}
 */
export async function resolveScopedCssImport(id, base) {
  if (typeof id !== 'string' || !id || id.includes('\0')) {
    throw new Error(`invalid CSS import specifier: ${String(id)}`);
  }
  if (id.startsWith('/') || id.startsWith('\\') || path.isAbsolute(id) || /^[A-Za-z]:/.test(id)) {
    throw new Error(`disallowed absolute CSS import outside allowed boundaries: ${id}`);
  }
  const frontendRealpath = fs.realpathSync(FRONTEND_DIRECTORY);
  const dependencyRealpath = fs.realpathSync(DEPENDENCY_DIRECTORY);

  if (id.startsWith('.')) {
    if (id !== '.' && id !== '..' && !id.startsWith('./') && !id.startsWith('../')) {
      throw new Error(`invalid relative CSS import specifier: ${id}`);
    }
    if (id.includes('\\')) {
      throw new Error(`unsafe relative CSS import specifier: ${id}`);
    }
    if (typeof base !== 'string' || !base || base.includes('\0')) {
      throw new Error(`invalid CSS import base directory: ${String(base)}`);
    }
    const baseStat = lstatOrNull(base);
    if (!baseStat?.isDirectory() || baseStat.isSymbolicLink()) {
      throw new Error(`unsafe CSS import base directory: ${base}`);
    }
    const baseRealpath = fs.realpathSync(base);
    /** @type {string | null} */
    let allowedRoot = null;
    if (isPathWithinOrEqual(frontendRealpath, baseRealpath)) {
      allowedRoot = frontendRealpath;
    } else if (isPathWithinOrEqual(dependencyRealpath, baseRealpath)) {
      allowedRoot = dependencyRealpath;
    } else {
      throw new Error(`CSS import base escapes allowed boundaries: ${base}`);
    }
    for (const candidate of id.endsWith('.css') ? [id] : [id, `${id}.css`]) {
      const file = resolveContainedCssFile(allowedRoot, baseRealpath, candidate, id);
      if (file) return file;
    }
    throw new Error(`cannot resolve relative CSS import inside allowed boundaries: ${id}`);
  }

  const parts = id.split('/');
  const scoped = parts[0].startsWith('@');
  const nameLength = scoped ? 2 : 1;
  if (parts.length < nameLength) {
    throw new Error(`invalid bare CSS import specifier: ${id}`);
  }
  const nameParts = parts.slice(0, nameLength);
  if (
    nameParts.some((part) => !part || part === '.' || part === '..' || part.includes('\\'))
    || (scoped && nameParts[0] === '@')
  ) {
    throw new Error(`invalid bare CSS import specifier: ${id}`);
  }
  const subpathParts = parts.slice(nameLength);
  if (subpathParts.some((part) => !part || part === '.' || part === '..' || part.includes('\\'))) {
    throw new Error(`bare CSS import escapes package boundary: ${id}`);
  }
  const subpath = subpathParts.join('/');
  if (scoped) {
    const scopeStat = lstatOrNull(path.join(DEPENDENCY_DIRECTORY, nameParts[0]));
    if (!scopeStat?.isDirectory() || scopeStat.isSymbolicLink()) {
      throw new Error(`bare CSS import outside scoped dependencies: ${id}`);
    }
  }
  const packageRoot = path.join(DEPENDENCY_DIRECTORY, ...nameParts);
  const packageStat = lstatOrNull(packageRoot);
  if (!packageStat?.isDirectory() || packageStat.isSymbolicLink()) {
    throw new Error(`bare CSS import outside scoped dependencies: ${id}`);
  }
  const packageRealpath = fs.realpathSync(packageRoot);
  if (!isPathWithin(dependencyRealpath, packageRealpath)) {
    throw new Error(`bare CSS import escapes scoped dependencies: ${id}`);
  }

  /** @param {string} candidate */
  const resolveContainedFile = (candidate) => resolveContainedCssFile(packageRealpath, packageRealpath, candidate, id);

  const metadataPath = path.join(packageRealpath, 'package.json');
  const metadataStat = lstatOrNull(metadataPath);
  if (metadataStat?.isSymbolicLink()) {
    throw new Error(`unsafe package metadata in CSS import: ${id}`);
  }
  if (metadataStat?.isFile()) {
    const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
    if (metadata && typeof metadata === 'object' && !Array.isArray(metadata)) {
      if (metadata.exports && typeof metadata.exports === 'object' && !Array.isArray(metadata.exports)) {
        const exportKey = subpath ? `./${subpath}` : '.';
        const candidates = [exportKey];
        if (subpath && !subpath.endsWith('.css')) candidates.push(`${exportKey}.css`);
        for (const key of candidates) {
          const target = cssExportTarget(metadata.exports[key]);
          if (target) {
            const file = resolveContainedFile(target);
            if (file) return file;
          }
        }
      }
      if (!subpath && typeof metadata.style === 'string') {
        const file = resolveContainedFile(metadata.style);
        if (file) return file;
      }
    }
  }
  if (subpath) {
    for (const candidate of subpath.endsWith('.css') ? [subpath] : [subpath, `${subpath}.css`]) {
      const file = resolveContainedFile(candidate);
      if (file) return file;
    }
  }
  throw new Error(`cannot resolve bare CSS import inside scoped dependencies: ${id}`);
}

/**
 * Validate a single Tailwind source entry (`compiled.root` or an entry in
 * `compiled.sources`) so its base and pattern cannot escape `frontendRealpath`
 * (or `dependencyRealpath` when originating from a scoped dependency).
 * @param {{ base: string, pattern: string, negated: boolean }} entry
 * @param {string} frontendRealpath
 * @param {string} dependencyRealpath
 * @returns {{ base: string, pattern: string, negated: boolean }}
 */
function assertContainedTailwindSource(entry, frontendRealpath, dependencyRealpath) {
  if (!entry || typeof entry !== 'object') {
    throw new Error('invalid Tailwind source entry');
  }
  const { base, pattern } = entry;
  if (typeof base !== 'string' || !base || base.includes('\0')) {
    throw new Error(`invalid Tailwind source base: ${String(base)}`);
  }
  if (typeof pattern !== 'string' || !pattern || pattern.includes('\0')) {
    throw new Error(`invalid Tailwind source pattern: ${String(pattern)}`);
  }
  const baseStat = lstatOrNull(base);
  if (!baseStat?.isDirectory() || baseStat.isSymbolicLink()) {
    throw new Error(`unsafe Tailwind source base: ${base}`);
  }
  const baseRealpath = fs.realpathSync(base);
  /** @type {string | null} */
  let allowedRoot = null;
  if (isPathWithinOrEqual(frontendRealpath, baseRealpath)) {
    allowedRoot = frontendRealpath;
  } else if (isPathWithinOrEqual(dependencyRealpath, baseRealpath)) {
    allowedRoot = dependencyRealpath;
  } else {
    throw new Error(`Tailwind source base escapes allowed boundaries: ${base}`);
  }

  if (
    pattern.startsWith('/')
    || pattern.startsWith('\\')
    || pattern.includes('\\')
    || path.isAbsolute(pattern)
    || /^[A-Za-z]:/.test(pattern)
  ) {
    throw new Error(`Tailwind source pattern escapes allowed boundaries: ${pattern}`);
  }

  const segments = pattern.split('/');
  const globMeta = /[*?{}[\]()!]/;
  let staticEnd = 0;
  while (staticEnd < segments.length && !globMeta.test(segments[staticEnd])) {
    staticEnd += 1;
  }
  const staticSegments = segments.slice(0, staticEnd);
  const globSuffix = segments.slice(staticEnd).join('/');
  if (
    globSuffix && (
      /(?:^|[/,{])\.\.(?:$|[/,}])/.test(globSuffix)
      || /(?:^|[{,])\//.test(globSuffix)
      || /(?:^|[/,{])[A-Za-z]:/.test(globSuffix)
    )
  ) {
    throw new Error(`Tailwind source pattern escapes allowed boundaries: ${pattern}`);
  }

  let current = baseRealpath;
  for (const segment of staticSegments) {
    if (!segment || segment === '.') continue;
    if (segment === '..') {
      current = path.dirname(current);
      if (!isPathWithinOrEqual(allowedRoot, current)) {
        throw new Error(`Tailwind source pattern escapes allowed boundaries: ${pattern}`);
      }
      continue;
    }
    current = path.join(current, segment);
    if (!isPathWithinOrEqual(allowedRoot, current)) {
      throw new Error(`Tailwind source pattern escapes allowed boundaries: ${pattern}`);
    }
    const stat = lstatOrNull(current);
    if (stat) {
      if (stat.isSymbolicLink()) {
        throw new Error(`Tailwind source pattern traverses symlink: ${pattern}`);
      }
      const currentReal = fs.realpathSync(current);
      if (!isPathWithinOrEqual(allowedRoot, currentReal)) {
        throw new Error(`Tailwind source pattern escapes allowed boundaries: ${pattern}`);
      }
    }
  }

  return {
    base: baseRealpath,
    pattern,
    negated: Boolean(entry.negated),
  };
}

/**
 * Validate `compiled.root` and every entry in `compiled.sources` before passing
 * sources to Tailwind Oxide `Scanner`, failing closed on any escaping directive.
 * @param {{
 *   root: 'none' | { base: string, pattern: string } | null,
 *   sources: Array<{ base: string, pattern: string, negated: boolean }>,
 * }} compiled
 * @param {string} [frontendRealpath]
 * @param {string} [dependencyRealpath]
 * @returns {Array<{ base: string, pattern: string, negated: boolean }>}
 */
export function resolveScopedTailwindSources(
  compiled,
  frontendRealpath = fs.realpathSync(FRONTEND_DIRECTORY),
  dependencyRealpath = fs.realpathSync(DEPENDENCY_DIRECTORY),
) {
  /** @type {Array<{ base: string, pattern: string, negated: boolean }>} */
  const rawSources = [];
  if (compiled.root === null) {
    rawSources.push({ base: frontendRealpath, pattern: '**/*.{js,jsx,css}', negated: false });
  } else if (compiled.root !== 'none') {
    if (!compiled.root || typeof compiled.root !== 'object') {
      throw new Error('invalid Tailwind compiled root');
    }
    rawSources.push({
      base: compiled.root.base,
      pattern: compiled.root.pattern,
      negated: false,
    });
  }
  if (!Array.isArray(compiled.sources)) {
    throw new Error('invalid Tailwind compiled sources');
  }
  for (const entry of compiled.sources) {
    rawSources.push(entry);
  }
  return rawSources.map((entry) => assertContainedTailwindSource(entry, frontendRealpath, dependencyRealpath));
}

/**
 * Compile `src/extensions/dude/frontend/styles.css` with Tailwind CSS v4 into
 * a deterministic minified `src/extensions/dude/ui/assets/app.css` with zero
 * source maps and zero temporary artifacts.
 */
async function buildCanvasCss() {
  const stylesStat = lstatOrNull(STYLES_FILE);
  if (!stylesStat?.isFile() || stylesStat.isSymbolicLink()) {
    throw new Error(`missing or unsafe frontend stylesheet entry: ${path.relative(REPOSITORY_ROOT, STYLES_FILE)}`);
  }
  const frontendRealpath = fs.realpathSync(FRONTEND_DIRECTORY);
  const dependencyRealpath = fs.realpathSync(DEPENDENCY_DIRECTORY);
  const stylesRealpath = fs.realpathSync(STYLES_FILE);
  if (!isPathWithin(frontendRealpath, stylesRealpath)) {
    throw new Error('frontend stylesheet entry escapes src/extensions/dude/frontend');
  }

  const rawCss = fs.readFileSync(STYLES_FILE, 'utf8');
  const compiled = await compile(rawCss, {
    base: FRONTEND_DIRECTORY,
    from: STYLES_FILE,
    onDependency(depPath) {
      const depRealpath = fs.realpathSync(depPath);
      if (!isPathWithin(frontendRealpath, depRealpath) && !isPathWithin(dependencyRealpath, depRealpath)) {
        throw new Error(`CSS dependency escaped allowed boundaries: ${depPath}`);
      }
    },
    customCssResolver: resolveScopedCssImport,
  });

  const sources = resolveScopedTailwindSources(compiled, frontendRealpath, dependencyRealpath);
  const scanner = new Scanner({ sources });
  const candidates = scanner.scan().sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
  for (const scannedFile of scanner.files) {
    const stat = lstatOrNull(scannedFile);
    if (!stat?.isFile() || stat.isSymbolicLink()) {
      throw new Error(`Tailwind scanner read unsafe file: ${scannedFile}`);
    }
    const fileRealpath = fs.realpathSync(scannedFile);
    if (!isPathWithin(frontendRealpath, fileRealpath) && !isPathWithin(dependencyRealpath, fileRealpath)) {
      throw new Error(`Tailwind scanner escaped allowed boundaries: ${scannedFile}`);
    }
  }
  const builtCss = compiled.build(candidates);
  const optimized = optimize(builtCss, {
    file: 'app.css',
    minify: true,
  });
  if (!optimized.code.trim() || optimized.code.includes('sourceMappingURL')) {
    throw new Error('Tailwind CSS build emitted empty CSS or a source map reference');
  }
  fs.writeFileSync(CSS_OUTPUT_FILE, optimized.code, 'utf8');
}

export async function buildCanvasUi() {
  prepareAssetsDirectory();
  await buildCanvasCss();
  const result = await build({
    absWorkingDir: REPOSITORY_ROOT,
    bundle: true,
    charset: 'utf8',
    define: {
      'process.env.NODE_ENV': '"production"',
    },
    entryPoints: [ENTRY_FILE],
    format: 'esm',
    legalComments: 'linked',
    logLevel: 'info',
    metafile: true,
    minify: true,
    nodePaths: [DEPENDENCY_DIRECTORY],
    outfile: OUTPUT_FILE,
    platform: 'browser',
    sourcemap: false,
    target: 'es2022',
    treeShaking: true,
  });
  const packages = collectBundledPackageLicenses({
    metafile: result.metafile,
    outputFile: OUTPUT_FILE,
    repositoryRoot: REPOSITORY_ROOT,
    dependencyDirectory: DEPENDENCY_DIRECTORY,
  });
  const generatedLegalStat = lstatOrNull(LEGAL_OUTPUT_FILE);
  if (!generatedLegalStat?.isFile() || generatedLegalStat.isSymbolicLink()) {
    throw new Error('esbuild did not emit a safe app.js.LEGAL.txt');
  }
  fs.appendFileSync(LEGAL_OUTPUT_FILE, renderThirdPartyLicenses(packages));

  // Pele ships unchanged in its own file, so only a page that draws a diagram loads it.
  const pele = JSON.parse(fs.readFileSync(path.join(PELE_DIRECTORY, 'package.json'), 'utf8'));
  const peleLicense = fs.readFileSync(path.join(PELE_DIRECTORY, 'LICENSE'), 'utf8');
  fs.writeFileSync(PELE_OUTPUT_FILE, `/*!\n${pele.name} ${pele.version}\n\n${peleLicense}*/\n`);
  fs.appendFileSync(PELE_OUTPUT_FILE, fs.readFileSync(path.join(PELE_DIRECTORY, 'dist', 'pele.js')));

  // The diagram viewer brings its own styles, so a page loads one file when a diagram opens.
  await build({
    bundle: true,
    charset: 'utf8',
    format: 'esm',
    legalComments: 'inline',
    loader: { '.css': 'text' },
    logLevel: 'info',
    minify: true,
    outfile: VIEWER_OUTPUT_FILE,
    stdin: {
      contents: `
        export * from './viewer.mjs';
        import css from './viewer.css';
        const style = document.createElement('style');
        style.textContent = css;
        document.head.append(style);
      `,
      resolveDir: FRONTEND_DIRECTORY,
    },
    target: 'es2022',
  });
  verifyOutputs();
}

/** @param {string} metaUrl @param {string | undefined} argv1 */
function isMainModule(metaUrl, argv1) {
  if (!argv1) return false;
  try {
    return fs.realpathSync(fileURLToPath(metaUrl)) === fs.realpathSync(path.resolve(argv1));
  } catch {
    return false;
  }
}

if (isMainModule(import.meta.url, process.argv[1])) await buildCanvasUi();
