// @ts-check
/**
 * T010/T011 maintainer-build and static browser-contract coverage. These tests use
 * only a disposable copy of the build boundary. They deliberately do not run
 * npm or contact the registry, so recursive repository tests stay offline.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const TOOL_ROOT = path.join(ROOT, 'scripts', 'dude-canvas-ui');
const FRONTEND_ROOT = path.join(ROOT, 'src', 'extensions', 'dude', 'frontend');
const ASSET_ROOT = path.join(ROOT, 'src', 'extensions', 'dude', 'ui', 'assets');
const DEPLOYED_ASSET_ROOT = path.join(ROOT, '.github', 'extensions', 'dude', 'ui', 'assets');
const EXPECTED_ASSETS = Object.freeze(['app.css', 'app.js', 'app.js.LEGAL.txt', 'pele.js', 'viewer.js']);
const REVIEW_ROOT = path.join(ROOT, 'src', 'extensions', 'dude', 'ui', 'review');
const DEPLOYED_REVIEW_ROOT = path.join(ROOT, '.github', 'extensions', 'dude', 'ui', 'review');
const EXPECTED_REVIEW_STATIC = Object.freeze([
  'NOTICE.txt',
  'bridge.mjs',
  'capture.mjs',
  'engine.mjs',
  'geometry.mjs',
  'image-editor.mjs',
  'inspector.mjs',
  'panel.mjs',
  'shapes.mjs',
  'styles.css',
]);
const PACKAGE_SECTION_START = '----- BEGIN BUNDLED PACKAGE LICENSE -----';
const PACKAGE_SECTION_END = '----- END BUNDLED PACKAGE LICENSE -----';
const SCOPED_DEPENDENCY_SKIP = 'requires installed scoped dependencies; run `npm ci --prefix scripts/dude-canvas-ui` (intentionally outside recursive tests)';
// 431 KiB: raised from 422 KiB (+9 KiB) for 107-canvas-visual-epic-builder (`Plan an Epic` in `New work` with one search for all its
// lists, the rows with `Waits for`, and the diagram of the order, and the dialog that edits the links on an item's page;
// +9,818 B combined gzip -9 -n: 430,327 B -> 440,145 B, keeping 1,199 B >= 1,024 B).
// 422 KiB: raised from 413 KiB (+9 KiB) for 113-canvas-next-actions (the card with Dude's next step on every page: ten kinds
// with their icons, track, tiles, lists, and picture, the answers, and the text field; the new page of a message in `Inbox`;
// and the status of a mockup on an item's page, with `Ask for mockup` and the way to the approval;
// +8,962 B combined gzip -9 -n: 421,250 B -> 430,212 B, keeping 1,916 B >= 1,024 B). 106-lightweight-epic-authoring
// keeps it: -118 B for the simpler `Epics` groups -> 430,094 B, keeping 2,034 B >= 1,024 B. 127-canvas-horizontal-answer-cards
// keeps it, too: +191 B for the answers as a choice with one button -> 430,285 B, keeping 1,843 B >= 1,024 B. 126-canvas-small-fixes:
// +42 B -> 430,327 B, keeping 1,801 B >= 1,024 B.
// 413 KiB: raised from 407 KiB (+6 KiB) for 124-canvas-official-a2ui (official A2UI screens: lists from the data,
// `justify`, `align`, and `weight`, names for screen readers, reasons on blocked buttons, and all 59 icon names;
// +6,289 B combined gzip -9 -n: 414,961 B -> 421,250 B, keeping 1,662 B >= 1,024 B).
// 407 KiB: raised from 406 KiB (+1 KiB) for 121-canvas-direct-fix (the two ways and the three checkboxes in the
// `Ship` dialog; +635 B combined gzip -9 -n: 414,326 B -> 414,961 B). Of the 1,418 B that were free, 1,024 B
// have to stay free, so 394 B were left. Now 1,807 B are free.
// 406 KiB: recalibrated from 402 KiB (+4 KiB) for 100-canvas-interactive-review
// (Play and Pause, the strip of screens, marks grouped by screen, `Start again`, the Send question,
// and history cards; +3,524 B combined gzip -9 -n: 409,215 B -> 412,739 B). 101-canvas-pele-diagrams
// keeps it: +1,224 B for the reader -> 413,963 B. Pele and the diagram viewer load on demand, so they don't
// count. 120-canvas-diagram-viewer keeps it too: +358 B for the Workbench map and the button on Canvas's own
// diagrams -> 414,321 B. 116-canvas-apps-single-click-open: +5 B -> 414,326 B, keeping 1,418 B >= 1,024 B.
const APP_GZIP_BUDGET_BYTES = 441_344;
const LEGACY_FRAMEWORK_PATTERN = /@fluentui|@griffel|\btabster\b|\bkeyborg\b/i;

/** @param {string} relative */
function read(relative) {
  return fs.readFileSync(path.join(ROOT, ...relative.split('/')), 'utf8');
}

/** @param {Buffer | string} bytes */
function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Assert the portable gzip contract for a single asset without pinning one
 * compressor's DEFLATE choices or OS marker.
 * @param {Buffer} compressed
 * @param {Buffer} repeated
 * @param {Buffer} source
 * @param {string} label
 */
function assertPortableGzipStream(compressed, repeated, source, label) {
  assert.deepEqual(
    [...compressed.subarray(0, 3)],
    [0x1f, 0x8b, 0x08],
    `${label} uses the gzip container and DEFLATE method`,
  );
  assert.equal(compressed[3], 0, `${label} carries no optional name, comment, or header metadata`);
  assert.deepEqual(
    [...compressed.subarray(4, 8)],
    [0, 0, 0, 0],
    `${label} carries no variable modification time`,
  );
  assert.equal(compressed[8], 2, `${label} records maximum compression`);
  assert.ok(compressed.equals(repeated), `${label} is deterministic for repeated input`);
  assert.ok(gunzipSync(compressed).equals(source), `${label} decodes to the exact source bytes`);
}

/**
 * Assert the combined deterministic gzip budget across app.js + app.css.
 * @param {number} appGzipBytes
 * @param {number} cssGzipBytes
 * @param {string} label
 */
function assertCombinedGzipBudget(appGzipBytes, cssGzipBytes, label) {
  const combined = appGzipBytes + cssGzipBytes;
  assert.ok(
    combined <= APP_GZIP_BUDGET_BYTES,
    `${label} combined app.js (${appGzipBytes}) + app.css (${cssGzipBytes}) = ${combined} bytes; budget is ${APP_GZIP_BUDGET_BYTES} bytes`,
  );
}

/** @param {string} directory */
function filesBelow(directory) {
  /** @type {string[]} */
  const files = [];
  /** @param {string} current */
  const visit = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const absolute = path.join(current, entry.name);
      if (entry.isDirectory()) visit(absolute);
      else if (entry.isFile()) files.push(path.relative(directory, absolute).split(path.sep).join('/'));
      else assert.fail(`unsupported fixture entry: ${absolute}`);
    }
  };
  visit(directory);
  return files.sort();
}

/** @param {string} directory */
function snapshotTree(directory) {
  /** @type {Array<{path:string,type:string,bytes?:Buffer,target?:string}>} */
  const rows = [];
  /** @param {string} current @param {string} prefix */
  const visit = (current, prefix) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })
      .sort((left, right) => left.name.localeCompare(right.name))) {
      const absolute = path.join(current, entry.name);
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      const stat = fs.lstatSync(absolute);
      if (stat.isSymbolicLink()) rows.push({ path: relative, type: 'symlink', target: fs.readlinkSync(absolute) });
      else if (stat.isDirectory()) {
        rows.push({ path: relative, type: 'directory' });
        visit(absolute, relative);
      } else if (stat.isFile()) rows.push({ path: relative, type: 'file', bytes: fs.readFileSync(absolute) });
      else assert.fail(`unsupported fixture entry: ${absolute}`);
    }
  };
  visit(directory, '');
  return rows;
}

/** @param {string} root @param {string} relative @param {string | Buffer} bytes */
function write(root, relative, bytes) {
  const target = path.join(root, ...relative.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, bytes);
}

/** @param {Record<string, unknown>} packages @param {string} from @param {string} dependency */
function resolvesLockedDependency(packages, from, dependency) {
  if (Object.hasOwn(packages, `${from}/node_modules/${dependency}`)) return true;
  let packagePath = from;
  while (true) {
    const nestedMarker = packagePath.lastIndexOf('/node_modules/');
    const parent = nestedMarker < 0 ? '' : packagePath.slice(0, nestedMarker);
    const candidate = `${parent ? `${parent}/` : ''}node_modules/${dependency}`;
    if (Object.hasOwn(packages, candidate)) return true;
    if (nestedMarker < 0) return false;
    packagePath = parent;
  }
}

/**
 * Create a separate repository shape because build.mjs intentionally fixes its
 * output boundary relative to its own source file.
 * @returns {{sandbox:string, repo:string}}
 */
function buildFixture() {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-build-'));
  const repo = path.join(sandbox, 'repo');
  fs.cpSync(FRONTEND_ROOT, path.join(repo, 'src', 'extensions', 'dude', 'frontend'), { recursive: true });
  for (const libFile of ['a2ui.mjs', 'ag-ui.mjs', 'mini-app-catalog.mjs', 'request-display.mjs']) {
    write(
      repo,
      `src/extensions/dude/lib/${libFile}`,
      fs.readFileSync(path.join(ROOT, 'src', 'extensions', 'dude', 'lib', libFile)),
    );
  }
  // 107: the page shares its rules for names and titles with the server and the script.
  write(
    repo,
    'src/skills/dude-engine/lib/epic-links.mjs',
    fs.readFileSync(path.join(ROOT, 'src', 'skills', 'dude-engine', 'lib', 'epic-links.mjs')),
  );
  write(
    repo,
    'scripts/dude-canvas-ui/build.mjs',
    fs.readFileSync(path.join(TOOL_ROOT, 'build.mjs')),
  );
  write(repo, 'src/extensions/dude/ui/index.html', '<!doctype html>\n');
  write(repo, 'src/extensions/dude/ui/keep.txt', 'sibling runtime bytes\n');
  for (const filename of EXPECTED_REVIEW_STATIC) {
    write(
      repo,
      `src/extensions/dude/ui/review/${filename}`,
      fs.readFileSync(path.join(REVIEW_ROOT, filename)),
    );
  }
  write(repo, 'README.md', 'project bytes\n');
  write(repo, 'src/extensions/dude/ui/assets/app.css', 'obsolete stylesheet bytes\n');
  write(repo, 'src/extensions/dude/ui/assets/app.js', 'obsolete application bytes\n');
  write(repo, 'src/extensions/dude/ui/assets/app.js.LEGAL.txt', 'obsolete legal bytes\n');
  write(repo, 'src/extensions/dude/ui/assets/stale.txt', 'must be removed\n');
  fs.symlinkSync(
    path.join(TOOL_ROOT, 'node_modules'),
    path.join(repo, 'scripts', 'dude-canvas-ui', 'node_modules'),
    'dir',
  );
  return { sandbox, repo };
}

// Copies deliberately omit node_modules. Never move or remove the real install.
function acceptanceFixture() {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-harness-fixture-'));
  for (const file of ['browser.test.mjs', 't011-browser.test.mjs', 'build.test.mjs']) {
    write(repo, `scripts/dude-canvas-ui/${file}`, fs.readFileSync(path.join(TOOL_ROOT, file)));
  }
  fs.cpSync(path.join(ROOT, 'src'), path.join(repo, 'src'), { recursive: true });
  return repo;
}

/** @param {string} repo @param {'browser'|'t011-browser'|'build'} file @param {object} [options] */
function runAcceptanceFixture(repo, file, { env = {}, nodeArgs = [], pattern = '' } = {}) {
  return spawnSync(process.execPath, [
    ...nodeArgs,
    '--test',
    '--test-reporter=tap',
    ...(pattern ? [`--test-name-pattern=${pattern}`] : []),
    `scripts/dude-canvas-ui/${file}.test.mjs`,
  ], {
    cwd: repo,
    encoding: 'utf8',
    timeout: 30_000,
    env: {
      ...process.env,
      // This child is a new runner, not a worker of the parent Node test run.
      NODE_TEST_CONTEXT: undefined,
      DUDE_CANVAS_BROWSER: undefined,
      DUDE_CANVAS_BROWSER_REQUIRED: undefined,
      DUDE_CANVAS_ARTIFACTS_DIR: undefined,
      DUDE_TEST_SHARD: undefined,
      DUDE_CANVAS_ACCEPTANCE_FIXTURE: '1',
      ...env,
    },
  });
}

/**
 * Build a separate repository so git evaluates the production ignore file
 * without inheriting this worktree's index, status, or global exclusions.
 * @returns {{sandbox:string, repo:string}}
 */
function gitIgnoreFixture() {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-gitignore-'));
  const repo = path.join(sandbox, 'repo');
  fs.mkdirSync(repo, { recursive: true });
  write(repo, '.gitignore', read('.gitignore'));
  for (const relative of [
    'scripts/dude-canvas-ui/node_modules/esbuild/bin/esbuild',
    'scripts/dude-canvas-ui/package.json',
    'scripts/dude-canvas-ui/package-lock.json',
    'scripts/dude-canvas-ui/build.mjs',
    'scripts/dude-canvas-ui/build.test.mjs',
    'src/extensions/dude/frontend/app.jsx',
    'src/extensions/dude/ui/assets/app.css',
    'src/extensions/dude/ui/assets/app.js',
    '.github/extensions/dude/ui/assets/app.css',
    '.github/extensions/dude/ui/assets/app.js',
    'node_modules/unrelated/index.js',
    'scripts/another-tool/node_modules/unrelated/index.js',
    'scripts/dude-canvas-uix/node_modules/near-miss/index.js',
    'scripts/dude-canvas-ui/node_modules-near/index.js',
    'scripts/dude-canvas-ui/node_modulesx/index.js',
    'nested/scripts/dude-canvas-ui/node_modules/not-rooted/index.js',
  ]) {
    write(repo, relative, 'fixture bytes\n');
  }
  const initialized = spawnSync('git', ['init', '--quiet'], { cwd: repo, encoding: 'utf8' });
  assert.equal(initialized.status, 0, initialized.stderr);
  return { sandbox, repo };
}

/** @param {string} repo @param {string} relative */
function isIgnoredByFixtureGit(repo, relative) {
  const result = spawnSync(
    'git',
    [
      '-c',
      'core.excludesFile=/dev/null',
      'check-ignore',
      '--no-index',
      '--quiet',
      '--',
      relative,
    ],
    { cwd: repo, encoding: 'utf8' },
  );
  assert.equal(result.error, undefined, `git check-ignore could not run for ${relative}`);
  assert.ok(
    result.status === 0 || result.status === 1,
    `git check-ignore failed for ${relative}: ${result.stderr}`,
  );
  return result.status === 0;
}

/** @param {string} repo */
function runFixtureBuild(repo) {
  return spawnSync(
    process.execPath,
    [path.join(repo, 'scripts', 'dude-canvas-ui', 'build.mjs')],
    { cwd: repo, encoding: 'utf8' },
  );
}

function hasFrontendTestRuntime() {
  return fs.existsSync(path.join(TOOL_ROOT, 'node_modules', 'esbuild'));
}

/** @param {import('node:test').TestContext} context */
function skipScopedDependencies(context) {
  assert.notEqual(process.env.DUDE_CANVAS_BROWSER_REQUIRED, '1', `Required canvas build coverage: ${SCOPED_DEPENDENCY_SKIP}`);
  context.skip(SCOPED_DEPENDENCY_SKIP);
}

/** @param {string} relative */
function installedScopedDependencyPath(relative) {
  const absolute = path.join(TOOL_ROOT, 'node_modules', ...relative.split('/'));
  return fs.existsSync(absolute) ? absolute : null;
}

async function currentBundleMetafile() {
  const esbuild = createRequire(path.join(TOOL_ROOT, 'package.json'))('esbuild');
  const result = await esbuild.build({
    absWorkingDir: ROOT,
    bundle: true,
    charset: 'utf8',
    define: {
      'process.env.NODE_ENV': '"production"',
    },
    entryPoints: [path.join(FRONTEND_ROOT, 'app.jsx')],
    format: 'esm',
    legalComments: 'linked',
    logLevel: 'silent',
    metafile: true,
    minify: true,
    nodePaths: [path.join(TOOL_ROOT, 'node_modules')],
    outfile: path.join(ASSET_ROOT, 'app.js'),
    platform: 'browser',
    sourcemap: false,
    target: 'es2022',
    treeShaking: true,
    write: false,
  });
  return result.metafile;
}

/**
 * Independently derive package roots from contributing output inputs. This is
 * intentionally test-local rather than calling the build's resolver.
 * @param {import('esbuild').Metafile} metafile
 */
function expectedBundledPackages(metafile) {
  const dependencyRoot = path.join(TOOL_ROOT, 'node_modules');
  const outputEntries = Object.entries(metafile.outputs).filter(([output]) => (
    path.resolve(ROOT, output) === path.join(ASSET_ROOT, 'app.js')
  ));
  assert.equal(outputEntries.length, 1, 'metafile has exactly one app.js output');
  const roots = new Set();
  for (const [input, detail] of Object.entries(outputEntries[0][1].inputs || {})) {
    if (detail.bytesInOutput <= 0) continue;
    const relative = path.relative(dependencyRoot, path.resolve(ROOT, input));
    if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) continue;
    const parts = relative.split(path.sep);
    let packageStart = 0;
    for (let index = 0; index < parts.length - 1; index += 1) {
      if (parts[index] === 'node_modules') packageStart = index + 1;
    }
    const packageLength = parts[packageStart].startsWith('@') ? 2 : 1;
    roots.add(parts.slice(0, packageStart + packageLength).join('/'));
  }
  return [...roots].sort().map((rootRelative) => {
    const metadata = JSON.parse(fs.readFileSync(
      path.join(dependencyRoot, ...rootRelative.split('/'), 'package.json'),
      'utf8',
    ));
    return {
      name: metadata.name,
      rootRelative,
      version: metadata.version,
    };
  });
}

/** @param {string} legal */
function parsePackageLicenseSections(legal) {
  const sections = [];
  const expression = new RegExp(
    `${PACKAGE_SECTION_START}\\n([\\s\\S]*?)${PACKAGE_SECTION_END}\\n`,
    'g',
  );
  for (const match of legal.matchAll(expression)) {
    const marker = 'License text:\n';
    const markerIndex = match[1].indexOf(marker);
    assert.notEqual(markerIndex, -1, 'package license section has a text marker');
    const metadata = Object.fromEntries(
      match[1]
        .slice(0, markerIndex)
        .trimEnd()
        .split('\n')
        .map((line) => {
          const separator = line.indexOf(': ');
          assert.notEqual(separator, -1, `malformed package metadata line: ${line}`);
          return [line.slice(0, separator), JSON.parse(line.slice(separator + 2))];
        }),
    );
    sections.push({
      license: metadata.License,
      licenseSource: metadata['License source'],
      licenseText: match[1].slice(markerIndex + marker.length),
      name: metadata.Package,
      rootRelative: metadata['Package root'],
      version: metadata.Version,
    });
  }
  return sections;
}

const COMPLETE_MIT_NOTICE = `MIT License

Copyright (c) Fixture Authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;

/**
 * @param {string} root
 * @param {{licenseFiles?: Record<string,string>, metadata?: string|null}} [options]
 */
function packageEvidenceFixture(root, options = {}) {
  const dependencyDirectory = path.join(root, 'scripts', 'dude-canvas-ui', 'node_modules');
  const packageRoot = path.join(dependencyDirectory, 'fixture-package');
  const input = path.join(packageRoot, 'index.js');
  const outputFile = path.join(root, 'out', 'app.js');
  write(root, 'scripts/dude-canvas-ui/node_modules/fixture-package/index.js', 'export const fixture = true;\n');
  const metadata = options.metadata === undefined
    ? '{"name":"fixture-package","version":"1.0.0","license":"MIT"}\n'
    : options.metadata;
  if (metadata !== null) {
    write(root, 'scripts/dude-canvas-ui/node_modules/fixture-package/package.json', metadata);
  }
  for (const [name, text] of Object.entries(options.licenseFiles || {})) {
    write(root, `scripts/dude-canvas-ui/node_modules/fixture-package/${name}`, text);
  }
  return {
    dependencyDirectory,
    metafile: {
      inputs: {},
      outputs: {
        [outputFile]: {
          bytes: 1,
          entryPoint: input,
          exports: [],
          imports: [],
          inputs: {
            [input]: { bytesInOutput: 1 },
          },
        },
      },
    },
    outputFile,
    packageRoot,
    repositoryRoot: root,
  };
}

/**
 * Compile the authored Markdown component, with its own dependencies bundled
 * as the build bundles them, for a static render. React stays external and
 * resolves through the scoped install, so the component and `renderFrontend`
 * share one React.
 */
async function loadMarkdownForSsr() {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-markdown-ssr-'));
  try {
    const output = path.join(sandbox, 'markdown.testable.mjs');
    fs.symlinkSync(path.join(TOOL_ROOT, 'node_modules'), path.join(sandbox, 'node_modules'), 'dir');
    createRequire(path.join(TOOL_ROOT, 'package.json'))('esbuild').buildSync({
      bundle: true,
      entryPoints: [path.join(FRONTEND_ROOT, 'markdown.jsx')],
      external: ['react', 'react-dom'],
      format: 'esm',
      jsx: 'automatic',
      logLevel: 'silent',
      nodePaths: [path.join(TOOL_ROOT, 'node_modules')],
      outfile: output,
      platform: 'node',
      target: 'node20',
    });
    const { Markdown } = await import(pathToFileURL(output).href);
    return { Markdown, dispose: () => fs.rmSync(sandbox, { recursive: true, force: true }) };
  } catch (error) {
    fs.rmSync(sandbox, { recursive: true, force: true });
    throw error;
  }
}

/** @param {(props: any) => unknown} Component @param {Record<string, unknown>} props */
function renderFrontend(Component, props) {
  const scopedRequire = createRequire(path.join(TOOL_ROOT, 'package.json'));
  const React = scopedRequire('react');
  const { renderToStaticMarkup } = scopedRequire('react-dom/server');
  return renderToStaticMarkup(React.createElement(Component, props));
}

/** @param {string} source @param {string} className */
function cssRule(source, className) {
  const escaped = className.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`^\\s*\\.${escaped}\\s*\\{[^}]*\\}`, 'm').exec(source);
  assert.ok(match, `missing .${className} CSS rule`);
  return match[0];
}

test('scoped manifest and lock have the exact minimal production build closure', () => {
  // Arrange
  const manifest = JSON.parse(read('scripts/dude-canvas-ui/package.json'));
  const lock = JSON.parse(read('scripts/dude-canvas-ui/package-lock.json'));
  const packages = /** @type {Record<string, any>} */ (lock.packages);
  const rootPackage = packages[''];

  // Act + Assert
  assert.equal(fs.existsSync(path.join(ROOT, 'package.json')), false, 'this feature must not create a root workspace');
  assert.equal(manifest.name, '@dude/canvas-ui');
  assert.equal(manifest.private, true);
  assert.deepEqual(manifest.scripts, { build: 'node build.mjs' });
  assert.equal(manifest.engines.node, '>=24');
  assert.deepEqual(manifest.dependencies, {
    '@base-ui/react': '1.9.0',
    clsx: '2.1.1',
    'lucide-react': '1.91.0',
    marked: '18.1.0',
    pele: '1.13.0',
    react: '19.2.8',
    'react-dom': '19.2.8',
    'tailwind-merge': '3.7.3',
  });
  assert.deepEqual(manifest.devDependencies, {
    '@tailwindcss/node': '4.3.5',
    '@tailwindcss/oxide': '4.3.5',
    esbuild: '0.28.2',
    tailwindcss: '4.3.5',
  });
  assert.match(manifest.dependencies.react, /^19\.\d+\.\d+$/);
  assert.equal(manifest.dependencies.react, manifest.dependencies['react-dom']);
  assert.equal(lock.name, manifest.name);
  assert.deepEqual(rootPackage.dependencies, manifest.dependencies);
  assert.deepEqual(rootPackage.devDependencies, manifest.devDependencies);
  assert.deepEqual(rootPackage.engines, manifest.engines);

  for (const [name, version] of Object.entries({
    ...manifest.dependencies,
    ...manifest.devDependencies,
  })) {
    assert.equal(packages[`node_modules/${name}`]?.version, version, `lock direct ${name}`);
  }
  for (const [lockedPath, entry] of Object.entries(packages)) {
    if (lockedPath === '') continue;
    assert.equal(typeof entry.version, 'string', `${lockedPath} needs an exact version`);
    if (!entry.inBundle) {
      assert.match(entry.resolved, /^https:\/\/registry\.npmjs\.org\//, `${lockedPath} needs a registry resolution`);
      assert.match(entry.integrity, /^sha(?:512|1)-/, `${lockedPath} needs an integrity digest`);
    }
    assert.doesNotMatch(lockedPath, LEGACY_FRAMEWORK_PATTERN, `${lockedPath} must not retain legacy UI framework packages`);
    for (const dependency of Object.keys({ ...entry.dependencies, ...entry.optionalDependencies })) {
      assert.equal(
        resolvesLockedDependency(packages, lockedPath, dependency),
        true,
        `${lockedPath} dependency ${dependency} has no lock resolution`,
      );
    }
  }
  assert.doesNotMatch(read('scripts/dude-canvas-ui/package.json'), LEGACY_FRAMEWORK_PATTERN);
  assert.doesNotMatch(read('scripts/dude-canvas-ui/package-lock.json'), LEGACY_FRAMEWORK_PATTERN);
  assert.doesNotMatch(
    JSON.stringify({ ...manifest.dependencies, ...manifest.devDependencies }),
    /\b(?:vite|router|query|jest|vitest|playwright|webpack)\b/i,
    'the maintainer manifest must not carry unused framework or test dependencies',
  );
});

test('root-anchored scoped dependency ignore hides only the private install', () => {
  // Arrange
  const { sandbox, repo } = gitIgnoreFixture();
  const ignored = ['scripts/dude-canvas-ui/node_modules/esbuild/bin/esbuild'];
  const visible = [
    'scripts/dude-canvas-ui/package.json',
    'scripts/dude-canvas-ui/package-lock.json',
    'scripts/dude-canvas-ui/build.mjs',
    'scripts/dude-canvas-ui/build.test.mjs',
    'src/extensions/dude/frontend/app.jsx',
    'src/extensions/dude/ui/assets/app.css',
    'src/extensions/dude/ui/assets/app.js',
    '.github/extensions/dude/ui/assets/app.css',
    '.github/extensions/dude/ui/assets/app.js',
    'node_modules/unrelated/index.js',
    'scripts/another-tool/node_modules/unrelated/index.js',
    'scripts/dude-canvas-uix/node_modules/near-miss/index.js',
    'scripts/dude-canvas-ui/node_modules-near/index.js',
    'scripts/dude-canvas-ui/node_modulesx/index.js',
    'nested/scripts/dude-canvas-ui/node_modules/not-rooted/index.js',
  ];
  const ignoreLines = read('.gitignore').split(/\r?\n/);

  try {
    // Act
    const ignoredResults = ignored.map((relative) => [relative, isIgnoredByFixtureGit(repo, relative)]);
    const visibleResults = visible.map((relative) => [relative, isIgnoredByFixtureGit(repo, relative)]);

    // Assert
    assert.equal(
      ignoreLines.filter((line) => line === '/scripts/dude-canvas-ui/node_modules/').length,
      1,
      'the production rule must remain one exact root-anchored scoped directory rule',
    );
    assert.deepEqual(ignoredResults, ignored.map((relative) => [relative, true]));
    assert.deepEqual(visibleResults, visible.map((relative) => [relative, false]));
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test('build configuration has one fixed browser-ESM entry, Tailwind v4 stylesheet output, and zero legacy framework references', () => {
  // Arrange
  const build = read('scripts/dude-canvas-ui/build.mjs');
  const workflow = read('.github/workflows/ci.yml');
  const canvasCommands = workflow.split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('node --test ') && line.includes('scripts/dude-canvas-ui/'));

  // Act + Assert
  assert.match(build, /const ENTRY_FILE = path\.join\([^;]*'app\.jsx'\)/);
  assert.match(build, /const STYLES_FILE = path\.join\([^;]*'styles\.css'\)/);
  assert.match(build, /const CSS_OUTPUT_FILE = path\.join\([^;]*'app\.css'\)/);
  assert.match(build, /entryPoints: \[ENTRY_FILE\]/);
  assert.match(build, /format: 'esm'/);
  assert.match(build, /platform: 'browser'/);
  assert.match(build, /target: 'es2022'/);
  assert.match(build, /minify: true/);
  assert.match(build, /treeShaking: true/);
  assert.match(build, /legalComments: 'linked'/);
  assert.match(build, /metafile: true/);
  assert.match(build, /sourcemap: false/);
  assert.match(build, /outfile: OUTPUT_FILE/);
  assert.match(build, /new Set\(\['app\.css', 'app\.js', 'app\.js\.LEGAL\.txt', 'pele\.js', 'viewer\.js'\]\)/);
  assert.match(build, /customCssResolver: resolveScopedCssImport/);
  assert.match(build, /resolveScopedTailwindSources/);
  assert.doesNotMatch(build, LEGACY_FRAMEWORK_PATTERN, 'build.mjs contains no legacy UI framework or keyborg alias');
  assert.doesNotMatch(build, /AUDITED_LICENSE_FALLBACKS/, 'build.mjs needs no audited license fallbacks');
  assert.doesNotMatch(build, /\b(?:external|splitting|outdir|plugins)\s*:/);
  assert.match(build, /if \(stat\.isSymbolicLink\(\) \|\| !stat\.isDirectory\(\)\)/);
  assert.match(build, /fs\.rmSync\(ASSETS_DIRECTORY, \{ recursive: true, force: true \}\)/);
  assert.deepEqual(canvasCommands, [
    'node --test --test-reporter=tap --test-concurrency=1 scripts/dude-canvas-ui/build.test.mjs scripts/dude-canvas-ui/browser.test.mjs scripts/dude-canvas-ui/t011-browser.test.mjs',
  ], 'required canvas CI runs the build, T010, and published T011 files once and serially per shard');
});

test('Tailwind v4 CSS import and source containment rejects escaping, unknown, and symlinked targets', async (context) => {
  if (!hasFrontendTestRuntime()) {
    skipScopedDependencies(context);
    return;
  }
  const { resolveScopedCssImport, resolveScopedTailwindSources } = await import('./build.mjs');
  const frontendReal = fs.realpathSync(FRONTEND_ROOT);
  const dependencyReal = fs.realpathSync(path.join(TOOL_ROOT, 'node_modules'));

  const tailwindCss = await resolveScopedCssImport('tailwindcss', FRONTEND_ROOT);
  assert.ok(tailwindCss.startsWith(dependencyReal + path.sep), 'bare tailwindcss resolves inside scoped node_modules');
  assert.equal(await resolveScopedCssImport('./styles.css', FRONTEND_ROOT), fs.realpathSync(path.join(FRONTEND_ROOT, 'styles.css')));

  for (const [id, base, pattern] of [
    ['/etc/passwd', FRONTEND_ROOT, /disallowed absolute CSS import/],
    ['../ui/review/styles.css', FRONTEND_ROOT, /escapes allowed boundaries/],
    ['./missing.css', FRONTEND_ROOT, /cannot resolve relative CSS import/],
    ['tailwindcss/../esbuild/package.json', FRONTEND_ROOT, /escapes package boundary/],
    ['nonexistent-css-package', FRONTEND_ROOT, /outside scoped dependencies/],
    ['./styles.css', ROOT, /CSS import base escapes allowed boundaries/],
  ]) {
    await assert.rejects(() => resolveScopedCssImport(id, base), pattern, `rejects ${id} from ${base}`);
  }

  assert.deepEqual(
    resolveScopedTailwindSources({ root: null, sources: [] }, frontendReal, dependencyReal),
    [{ base: frontendReal, pattern: '**/*.{js,jsx,css}', negated: false }],
  );
  for (const [compiled, pattern] of [
    [{ root: { base: ROOT, pattern: '**/*.jsx' }, sources: [] }, /escapes allowed boundaries/],
    [{ root: { base: frontendReal, pattern: '../**/*.jsx' }, sources: [] }, /escapes allowed boundaries/],
    [{ root: 'none', sources: [{ base: frontendReal, pattern: '/abs/*.jsx', negated: false }] }, /escapes allowed boundaries/],
    [{ root: 'none', sources: [{ base: frontendReal, pattern: '{../escape,ok}/*.jsx', negated: false }] }, /escapes allowed boundaries/],
  ]) {
    assert.throws(() => resolveScopedTailwindSources(compiled, frontendReal, dependencyReal), pattern);
  }
});

test('built runtime is a committed ESM bundle with static stylesheet, legal notice, and no runtime dependency fetch', () => {
  // Arrange
  const sourceFiles = filesBelow(ASSET_ROOT);
  const deployedFiles = filesBelow(DEPLOYED_ASSET_ROOT);
  const reviewFiles = filesBelow(REVIEW_ROOT);
  const deployedReviewFiles = filesBelow(DEPLOYED_REVIEW_ROOT);
  const cssBytes = fs.readFileSync(path.join(ASSET_ROOT, 'app.css'));
  const applicationBytes = fs.readFileSync(path.join(ASSET_ROOT, 'app.js'));
  const legalBytes = fs.readFileSync(path.join(ASSET_ROOT, 'app.js.LEGAL.txt'));
  const css = cssBytes.toString('utf8');
  const application = applicationBytes.toString('utf8');
  const legal = legalBytes.toString('utf8');
  const html = read('src/extensions/dude/ui/index.html');

  // Act + Assert
  assert.equal(read('.github/extensions/dude/ui/index.html'), html, 'index.html is an exact development projection');
  assert.deepEqual(sourceFiles, EXPECTED_ASSETS);
  assert.deepEqual(deployedFiles, EXPECTED_ASSETS);
  assert.deepEqual(reviewFiles, EXPECTED_REVIEW_STATIC);
  assert.deepEqual(deployedReviewFiles, EXPECTED_REVIEW_STATIC);
  for (const filename of EXPECTED_ASSETS) {
    const source = fs.readFileSync(path.join(ASSET_ROOT, filename));
    const deployed = fs.readFileSync(path.join(DEPLOYED_ASSET_ROOT, filename));
    assert.ok(deployed.equals(source), `${filename} is an exact development projection`);
  }
  for (const filename of EXPECTED_REVIEW_STATIC) {
    const source = fs.readFileSync(path.join(REVIEW_ROOT, filename));
    const deployed = fs.readFileSync(path.join(DEPLOYED_REVIEW_ROOT, filename));
    assert.ok(deployed.equals(source), `review/${filename} is an exact development projection`);
  }
  const reviewNotice = fs.readFileSync(path.join(REVIEW_ROOT, 'NOTICE.txt'), 'utf8');
  for (const required of [
    'MIT License',
    'Copyright (c) 2026 Enrique Gonzalez',
    'Permission is hereby granted, free of charge',
    'THE SOFTWARE IS PROVIDED "AS IS"',
    'There is no runtime connection to the source repository.',
  ]) assert.match(reviewNotice, new RegExp(required.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

  assert.ok(cssBytes.length > 20_000, 'compiled app.css must contain the static stylesheet');
  assert.equal(cssBytes.length, 179_907, 'committed app.css raw byte size');
  assert.equal(
    sha256(cssBytes),
    'bb94aac5b7903d7d3c571991ce315fd52dca8dc1480f6cadda15e9b5a0ce7bd1',
    'committed app.css raw SHA-256',
  );
  assert.doesNotMatch(css, /sourceMappingURL/);
  assert.doesNotMatch(
    css.replace(/\/\*[\s\S]*?\*\//g, ''),
    /(?:https?:)?\/\/|url\(\s*['"]?(?:https?:)?\/\//i,
    'compiled app.css rules make no external network reference',
  );
  assert.doesNotMatch(css, LEGACY_FRAMEWORK_PATTERN, 'compiled app.css contains no legacy UI framework markers');
  assert.doesNotMatch(css, /\.fui-/, 'compiled app.css contains no legacy .fui-* selectors');
  assert.match(css, /--dude-bg-surface/);
  assert.match(css, /--dude-fg-default/);
  assert.match(css, /forced-colors:\s*active/);

  assert.ok(application.length > 100_000, 'the application bundle must contain the browser runtime');
  const appGzip = gzipSync(applicationBytes, { level: 9 });
  const repeatedAppGzip = gzipSync(applicationBytes, { level: 9 });
  const cssGzip = gzipSync(cssBytes, { level: 9 });
  const repeatedCssGzip = gzipSync(cssBytes, { level: 9 });
  assert.equal(applicationBytes.length, 1_356_376, 'committed app.js raw byte size');
  assert.equal(
    sha256(applicationBytes),
    '1eaef5fe7107ca3164a752cf0afb610327c9a7b3afa8ad9fdbc26cc65265ccd6',
    'committed app.js raw SHA-256',
  );
  assertPortableGzipStream(appGzip, repeatedAppGzip, applicationBytes, 'Node zlib level-9 app.js');
  assertPortableGzipStream(cssGzip, repeatedCssGzip, cssBytes, 'Node zlib level-9 app.css');
  assertCombinedGzipBudget(appGzip.length, cssGzip.length, 'Node zlib level-9');
  assert.doesNotMatch(application, /sourceMappingURL/);
  assert.doesNotMatch(application, /(?:^|[;\n])\s*import\s*(?:[\w*{]|['"])/);
  assert.doesNotMatch(application, LEGACY_FRAMEWORK_PATTERN, 'committed app.js contains zero legacy UI framework or runtime CSS-in-JS markers');

  assert.match(legal, /Bundled license information/);
  assert.match(legal, /React/);
  assert.match(legal, /lucide-react/);
  assert.match(legal, /@base-ui\/react/);
  assert.match(legal, /MIT License/i);
  assert.match(legal, /Third-party package licenses \(metafile-derived\)/);
  assert.doesNotMatch(legal, LEGACY_FRAMEWORK_PATTERN, 'legal notice contains zero legacy UI framework packages');
  assert.equal(legalBytes.length, 24_942, 'complete legal notice byte size');
  assert.equal(
    sha256(legalBytes),
    'e549bc9be0755020be9ffc9affab1d615984114cd96a37c6641e02313777f535',
    'complete legal notice SHA-256',
  );
  assert.match(html, /<link rel="stylesheet" href="\/assets\/app\.css" \/>[\s\S]*?<script type="module" src="\/assets\/app\.js"><\/script>/);
  assert.doesNotMatch(html, /(?:https?:)?\/\//);
});

test('committed pele.js is the license comment plus the exact file from the installed pele 1.13.0', (context) => {
  if (!hasFrontendTestRuntime()) {
    skipScopedDependencies(context);
    return;
  }
  const packageRoot = path.join(TOOL_ROOT, 'node_modules', 'pele');
  assert.equal(JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8')).version, '1.13.0');
  const expected = Buffer.concat([
    Buffer.from('/*!\npele 1.13.0\n\n'),
    fs.readFileSync(path.join(packageRoot, 'LICENSE')),
    Buffer.from('*/\n'),
    fs.readFileSync(path.join(packageRoot, 'dist', 'pele.js')),
  ]);
  assert.ok(fs.readFileSync(path.join(ASSET_ROOT, 'pele.js')).equals(expected));
});

test('committed viewer.js keeps the license comment of viewer.mjs', () => {
  const source = read('src/extensions/dude/frontend/viewer.mjs');
  const start = source.indexOf('/*!');
  const license = source.slice(start, source.indexOf('*/', start) + 2);
  assert.match(license, /MIT License[\s\S]*Permission is hereby granted/);
  assert.ok(read('src/extensions/dude/ui/assets/viewer.js').includes(license));
});

test('101 viewer arithmetic: first view, fit above the toolbar, a very large drawing, zoom at a point, and limits', async () => {
  const { viewport: { firstView, fitToScreen, zoomBy, pan } } = await import('../../src/extensions/dude/frontend/viewer.mjs');
  const inWindow = (imageWidth, imageHeight) => ({ imageWidth, imageHeight, containerWidth: 1_000, containerHeight: 700 });
  const bottom = ({ containerHeight, imageHeight, scale, offsetY }) => (containerHeight + imageHeight * scale) / 2 + offsetY;
  const near = (actual, expected, what) => assert.ok(Math.abs(actual - expected) < 1e-9, `${what}: ${actual} instead of ${expected}`);

  const small = firstView(inWindow(200, 100));
  assert.deepEqual([small.scale, small.offsetX, small.offsetY], [1, 0, 0], 'a small drawing opens at its own size in the middle');
  near(fitToScreen(small).scale, 5, 'Fit to screen enlarges it to the width');
  // The toolbar covers the lowest 82 pixels.
  const tall = firstView(inWindow(100, 1_000));
  near(tall.scale, 0.618, 'a tall drawing is made smaller');
  near(bottom(tall), 618, 'and ends above the toolbar');
  const large = firstView(inWindow(12_000, 9_000));
  near(large.scale, 618 / 9_000, 'a very large drawing is shown whole, even below 0.2');
  near(zoomBy(large, 0.5).scale, large.scale, 'and gets no smaller');

  const zoomed = zoomBy(small, 1.1, 120, -60);
  near((120 - zoomed.offsetX) / zoomed.scale, 120, 'the point under the pointer stays, across');
  near((-60 - zoomed.offsetY) / zoomed.scale, -60, 'the point under the pointer stays, down');
  near(zoomBy(small, 1_000).scale, 20, 'the largest zoom');
  near(zoomBy(small, 0.001).scale, 0.2, 'the smallest zoom');
  const moved = pan(small, 1e6, -1e6);
  assert.deepEqual([moved.offsetX, moved.offsetY], [400, -300], 'a drawing stops at the edges of the window');
});

test('metafile-derived legal inventory contains every contributing package and complete MIT/ISC terms', async (context) => {
  if (!hasFrontendTestRuntime()) {
    skipScopedDependencies(context);
    return;
  }

  // Arrange
  const legal = fs.readFileSync(path.join(ASSET_ROOT, 'app.js.LEGAL.txt'), 'utf8');
  const metafile = await currentBundleMetafile();

  // Act
  const expected = expectedBundledPackages(metafile);
  const actual = parsePackageLicenseSections(legal);
  const appOutput = Object.entries(metafile.outputs).find(([output]) => (
    path.resolve(ROOT, output) === path.join(ASSET_ROOT, 'app.js')
  ))?.[1];
  assert.ok(appOutput, 'metafile has the published app.js output');

  // Assert
  assert.equal(expected.length, 14, 'metafile identifies the exact bundled npm package count');
  assert.deepEqual(
    actual.map(({ name, rootRelative, version }) => ({ name, rootRelative, version })),
    expected,
    'the legal file represents every and only npm package contributing app.js bytes',
  );
  assert.equal(new Set(actual.map((entry) => entry.rootRelative)).size, actual.length);
  for (const buildOnly of ['esbuild', 'tailwindcss', '@tailwindcss/node', '@tailwindcss/oxide']) {
    assert.equal(actual.some((entry) => entry.name === buildOnly), false, `build-only ${buildOnly} is not claimed`);
  }
  for (const required of ['@base-ui/react', 'clsx', 'lucide-react', 'marked', 'react', 'react-dom', 'tailwind-merge']) {
    assert.ok(actual.some((entry) => entry.name === required), `${required} contributes bytes and has a legal section`);
  }
  assert.equal(
    actual.some((entry) => LEGACY_FRAMEWORK_PATTERN.test(entry.name)),
    false,
    'zero legacy UI framework or runtime CSS-in-JS packages contribute to app.js',
  );

  for (const entry of actual) {
    const packageRoot = path.join(TOOL_ROOT, 'node_modules', ...entry.rootRelative.split('/'));
    const licenseNames = fs.readdirSync(packageRoot)
      .filter((name) => /^(?:licen[cs]e|copying)(?:\.[A-Za-z0-9._-]+)?$/i.test(name));
    assert.equal(licenseNames.length, 1, `${entry.rootRelative} has one unambiguous license source`);
    assert.ok(
      entry.licenseText.includes(fs.readFileSync(path.join(packageRoot, licenseNames[0]), 'utf8')),
      `${entry.rootRelative} includes its complete installed license file`,
    );
    const normalized = entry.licenseText.replace(/\s+/g, ' ').toLowerCase();
    if (entry.license === 'MIT') {
      for (const required of [
        'copyright',
        'permission is hereby granted, free of charge',
        'the above copyright notice and this permission notice shall be included',
        'without warranty of any kind',
        'in no event shall the authors or copyright holders be liable',
      ]) {
        assert.ok(normalized.includes(required), `${entry.rootRelative} retains MIT term: ${required}`);
      }
    } else {
      assert.equal(entry.license, 'ISC', `${entry.rootRelative} uses an audited permissive license`);
      assert.ok(normalized.includes('permission to use, copy, modify, and/or distribute'), `${entry.rootRelative} retains complete ISC text`);
    }
  }
});

test('license collection rejects missing, ambiguous, and unsafe package evidence', async (context) => {
  if (!hasFrontendTestRuntime()) {
    skipScopedDependencies(context);
    return;
  }
  const { collectBundledPackageLicenses } = await import('./build.mjs');
  const cases = [
    {
      name: 'missing package metadata',
      options: { metadata: null, licenseFiles: { LICENSE: COMPLETE_MIT_NOTICE } },
      pattern: /missing or unsafe package metadata/,
    },
    {
      name: 'ambiguous package identity',
      options: {
        metadata: '{"name":"other-package","version":"1.0.0","license":"MIT"}\n',
        licenseFiles: { LICENSE: COMPLETE_MIT_NOTICE },
      },
      pattern: /ambiguous package identity/,
    },
    {
      name: 'missing license file',
      options: {},
      pattern: /missing package license file/,
    },
    {
      name: 'ambiguous license files',
      options: { licenseFiles: { LICENSE: COMPLETE_MIT_NOTICE, 'LICENSE.md': COMPLETE_MIT_NOTICE } },
      pattern: /ambiguous package license files/,
    },
    {
      name: 'incomplete MIT terms',
      options: { licenseFiles: { LICENSE: 'MIT License\nCopyright (c) Fixture Authors\n' } },
      pattern: /missing complete MIT terms/,
    },
  ];
  for (const fixtureCase of cases) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-license-evidence-'));
    try {
      const fixture = packageEvidenceFixture(root, fixtureCase.options);
      assert.throws(
        () => collectBundledPackageLicenses(fixture),
        fixtureCase.pattern,
        fixtureCase.name,
      );
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }

  const symlinkRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-license-symlink-'));
  try {
    const fixture = packageEvidenceFixture(symlinkRoot);
    write(symlinkRoot, 'outside-license.txt', COMPLETE_MIT_NOTICE);
    fs.symlinkSync(
      path.join(symlinkRoot, 'outside-license.txt'),
      path.join(fixture.packageRoot, 'LICENSE'),
      'file',
    );
    assert.throws(
      () => collectBundledPackageLicenses(fixture),
      /unsafe package license file/,
      'symlinked license evidence is rejected',
    );
  } finally {
    fs.rmSync(symlinkRoot, { recursive: true, force: true });
  }

  const escapedRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-license-escape-'));
  try {
    const fixture = packageEvidenceFixture(escapedRoot, {
      licenseFiles: { LICENSE: COMPLETE_MIT_NOTICE },
    });
    const escapedInput = path.join(escapedRoot, 'node_modules', 'escape', 'index.js');
    write(escapedRoot, 'node_modules/escape/index.js', 'export const escape = true;\n');
    fixture.metafile.outputs[fixture.outputFile].inputs = {
      [escapedInput]: { bytesInOutput: 1 },
    };
    assert.throws(
      () => collectBundledPackageLicenses(fixture),
      /escaped scoped node_modules/,
      'dependencies outside the scoped tool root are rejected',
    );
  } finally {
    fs.rmSync(escapedRoot, { recursive: true, force: true });
  }
});

test('shipped runtime combined gzip -9 -n budget and complete legal notice are auditable', () => {
  // Arrange
  const css = fs.readFileSync(path.join(ASSET_ROOT, 'app.css'));
  const application = fs.readFileSync(path.join(ASSET_ROOT, 'app.js'));
  const legal = fs.readFileSync(path.join(ASSET_ROOT, 'app.js.LEGAL.txt'));
  const appGzip = spawnSync('gzip', ['-9', '-n', '-c', path.join(ASSET_ROOT, 'app.js')], {
    encoding: null,
  });
  const repeatedAppGzip = spawnSync('gzip', ['-9', '-n', '-c', path.join(ASSET_ROOT, 'app.js')], {
    encoding: null,
  });
  const cssGzip = spawnSync('gzip', ['-9', '-n', '-c', path.join(ASSET_ROOT, 'app.css')], {
    encoding: null,
  });
  const repeatedCssGzip = spawnSync('gzip', ['-9', '-n', '-c', path.join(ASSET_ROOT, 'app.css')], {
    encoding: null,
  });

  // Act + Assert
  for (const [label, result] of [
    ['app.js', appGzip],
    ['app.js repeat', repeatedAppGzip],
    ['app.css', cssGzip],
    ['app.css repeat', repeatedCssGzip],
  ]) {
    assert.equal(result.error, undefined, `gzip must be available for ${label}`);
    assert.equal(result.status, 0, Buffer.from(result.stderr ?? '').toString('utf8'));
  }
  assertPortableGzipStream(appGzip.stdout, repeatedAppGzip.stdout, application, 'system gzip -9 -n app.js');
  assertPortableGzipStream(cssGzip.stdout, repeatedCssGzip.stdout, css, 'system gzip -9 -n app.css');
  assertCombinedGzipBudget(appGzip.stdout.length, cssGzip.stdout.length, 'system gzip -9 -n');
  const combinedGzipBytes = appGzip.stdout.length + cssGzip.stdout.length;
  // 100: at least 1 KiB stays free, so that a small fix does not have to raise the ceiling.
  assert.ok(
    APP_GZIP_BUDGET_BYTES - combinedGzipBytes >= 1_024,
    `expected at least 1,024 bytes of headroom inside ${APP_GZIP_BUDGET_BYTES}-byte combined gzip budget; got ${APP_GZIP_BUDGET_BYTES - combinedGzipBytes} bytes`,
  );
  const legalText = legal.toString('utf8');
  assert.match(legalText, /Bundled license information/);
  assert.match(legalText, /React/);
  assert.match(legalText, /@base-ui\/react/);
  assert.match(legalText, /lucide-react/);
  assert.match(legalText, /MIT License/i);
  assert.match(legalText, /Third-party package licenses \(metafile-derived\)/);
  assert.doesNotMatch(legalText, LEGACY_FRAMEWORK_PATTERN);
  console.log(JSON.stringify({
    css: {
      rawBytes: css.length,
      rawSha256: sha256(css),
      gzip9nBytes: cssGzip.stdout.length,
      gzip9nSha256: sha256(cssGzip.stdout),
    },
    app: {
      rawBytes: application.length,
      rawSha256: sha256(application),
      gzip9nBytes: appGzip.stdout.length,
      gzip9nSha256: sha256(appGzip.stdout),
    },
    combined: {
      gzip9nBytes: combinedGzipBytes,
      budgetBytes: APP_GZIP_BUDGET_BYTES,
      gzip9nHeadroom: APP_GZIP_BUDGET_BYTES - combinedGzipBytes,
    },
    legal: {
      bytes: legal.length,
      sha256: sha256(legal),
    },
  }));
});

function t011Sources() {
  assert.equal(fs.existsSync(path.join(FRONTEND_ROOT, 'styles.js')), false, 'legacy Griffel styles.js must remain removed');
  return {
    app: read('src/extensions/dude/frontend/app.jsx'),
    hook: read('src/extensions/dude/frontend/use-canvas-data.js'),
    needs: read('src/extensions/dude/frontend/needs-you.jsx'),
    review: read('src/extensions/dude/frontend/review.jsx'),
    styles: read('src/extensions/dude/frontend/styles.css'),
    theme: read('src/extensions/dude/frontend/theme.js'),
    workbench: read('src/extensions/dude/frontend/workbench.jsx'),
    featureView: read('src/extensions/dude/frontend/feature-view.jsx'),
    brainstormQuestions: read('src/extensions/dude/frontend/brainstorm-questions.jsx'),
    teamCatalog: read('src/extensions/dude/frontend/team-catalog.jsx'),
    diagrams: read('src/extensions/dude/frontend/diagrams.jsx'),
    cssBundle: fs.readFileSync(path.join(ASSET_ROOT, 'app.css'), 'utf8'),
    bundle: fs.readFileSync(path.join(ASSET_ROOT, 'app.js'), 'utf8'),
  };
}

function assertT011WorkspaceContract() {
  const { app, hook, needs, review, styles, theme, workbench, featureView, teamCatalog } = t011Sources();
  assert.match(app, /const VIEWS = \['overview', 'context', 'needs', 'new', 'apps', 'specialists', 'skills', 'memory', 'settings'\]/);
  assert.match(app, /const TITLES = \{ overview: 'Workbench', context: 'Work item', needs: 'Inbox', new: 'New work', apps: 'Apps', specialists: 'Specialists',\s*skills: 'Skills', packs: 'Packs', memory: 'Memory', settings: 'Settings' \}/);
  assert.equal((app.match(/<FindWork\b/g) ?? []).length, 1);
  assert.equal((app.match(/data-dude-canvas-root=""/g) ?? []).length, 1);
  assert.match(app, /<TabsList[\s\S]*?activateOnFocus=\{false\}/);
  assert.match(app, /<header className="dude-topbar">[\s\S]*?<Toolbar className="dude-top-right" aria-label="Workspace">[\s\S]*?<FindWork\b[\s\S]*?<\/header>[\s\S]*?<main ref=\{main\} id="dude-main" tabIndex=\{-1\} className="dude-product" aria-label="Workspace">/);
  assert.match(app, /<aside id="dude-context-pane"/);
  assert.match(app, /<ModalDrawer label="Navigation"/);
  assert.match(app, /<ModalDrawer label="Context pane"/);
  assert.match(app, /<footer className=\{cn\('dude-statusbar', reviewActive && 'dude-focused-footer'[^)]*\)\}[\s\S]*?aria-label="Workspace status"/);
  assert.match(app, /<ReviewWorkspace[\s\S]*?active=\{reviewActive && !history\}/);
  assert.doesNotMatch(app, /FeatureChooser|Browse features|Switch work|Dude — Now|FluentProvider/);
  assert.match(workbench, /export function Workbench/);
  assert.match(featureView, /export function FeatureView/);
  assert.match(teamCatalog, /export function TeamCatalog/);
  assert.match(styles, /@import "tailwindcss";/);
  assert.match(styles, /@theme inline \{/);
  assert.doesNotMatch(theme, /webDarkTheme|webLightTheme|@fluentui/);
  assert.match(theme, /clearline: 'Clearline', dude: 'Dude', strata: 'Strata'/);
  assert.match(needs, /<UiNotice\b/);
  assert.match(review, /<Drawer\b/);
  assert.deepEqual(
    [...hook.matchAll(/json\('([^']+)'/g)].map((match) => match[1]).sort(),
    [
      '/api/about',
      '/api/freshness',
      '/api/github-session',
      '/api/github-session',
      '/api/imports/request',
      '/api/imports/request',
      '/api/needs-you',
      // 113: the answer to Dude's next step, and the read after it.
      '/api/needs-you',
      '/api/needs-you/next',
      '/api/needs-you/capture',
      '/api/needs-you/capture-receipt',
      '/api/needs-you/respond',
      '/api/needs-you/review/open',
      '/api/pack-apps',
      '/api/packs',
      '/api/packs/action',
      // Phase B: the one explicit catalog discovery and the one fixed source-write route.
      '/api/packs/sources',
      '/api/packs?discover=1',
      '/api/projection',
      '/api/refresh',
      // 072: this session's update state and its one closed action route.
      '/api/updates',
      '/api/updates/action',
      '/api/work-index',
    ].sort(),
  );
  assert.match(hook, /`\/api\/needs-you\/review\/history\?\$\{query\}`/);
  assert.match(hook, /`\/api\/catalog\/\$\{kind\}`/);
  assert.match(hook, /nwFetch\('\/api\/actions\/lifecycle'/);
  assert.match(hook, /nwFetch\('\/api\/pack-apps\/invoke'/);
  assert.match(hook, /`\/api\/new-work\/issues\$\{/);
  assert.match(hook, /`\/api\/new-work\/files\$\{/);
  assert.match(hook, /nwFetch\('\/api\/new-work\/attachments'/);
  assert.match(hook, /`\/api\/new-work\/attachments\/content\?/);
  assert.match(hook, /nwFetch\('\/api\/new-work\/attachments\/replace'/);
  assert.match(hook, /nwFetch\('\/api\/new-work\/attachments\/remove'/);
  assert.match(hook, /nwFetch\('\/api\/new-work\/submit'/);
}

function assertT011AccessibleTokens() {
  const { styles, theme } = t011Sources();
  // Anti-vibe guard: no gradients or backdrop blur in authored styles.
  assert.doesNotMatch(styles, /(?:linear|radial|conic)-gradient|backdropFilter|backdrop-filter/i);
  assert.match(theme, /const TEXT = 4\.5, BOUNDARY = 3, SPARE = 0\.02;/);
  assert.match(theme, /'--dude-bg-surface':/);
  assert.match(theme, /'--dude-fg-default':/);
  assert.match(theme, /'--dude-border-control':/);
  assert.match(theme, /'--dude-focus-ring':/);
  assert.match(styles, /color:\s*var\(--dude-fg-default/);
  assert.match(styles, /background-color:\s*var\(--dude-bg-surface/);
  assert.match(styles, /color:\s*var\(--dude-fg-muted/);
  assert.match(styles, /@media \(forced-colors: active\)/);
}

function assertT011CompiledBorders() {
  const { styles, cssBundle } = t011Sources();
  for (const name of [
    'dude-topbar', 'dude-rail-foot', 'dude-pane-head', 'dude-statusbar', 'dude-scope', 'dude-status-card',
    'dude-task-detail', 'dude-response', 'dude-reserved', 'dude-drawing-toolbar', 'dude-history-image',
  ]) {
    const rule = cssRule(styles, name);
    assert.match(rule, /\bborder(?:-(?:top|right|bottom|left))?\s*:/, `.${name} defines an explicit border`);
  }
  assert.match(cssBundle, /--dude-border-default/);
  assert.match(cssBundle, /--dude-border-control/);
  assert.match(cssBundle, /--colorNeutralStroke2/);
  assert.doesNotMatch(styles, /(?<![-\w])border(?:-(?:top|right|bottom|left))?:\s*[^;]*(?:#|rgb|hsl)/i);
}

function assertT011TargetGeometry() {
  const { styles } = t011Sources();
  assert.match(cssRule(styles, 'dude-work-row'), /min-height:\s*var\(--d-row-h,\s*36px\)/);
  assert.match(cssRule(styles, 'dude-request-option'), /min-height:\s*48px/);
  assert.match(cssRule(styles, 'dude-tool-button'), /min-width:\s*36px;[\s\S]*min-height:\s*36px/);
  assert.match(cssRule(styles, 'dude-top-button'), /min-height:\s*var\(--d-ctrl-h,\s*32px\);[\s\S]*min-width:\s*var\(--d-ctrl-h,\s*32px\)/);
  assert.match(cssRule(styles, 'dude-app'), /min-width:\s*0/);
  assert.match(cssRule(styles, 'dude-product'), /min-height:\s*0;[\s\S]*min-width:\s*0/);
  assert.match(cssRule(styles, 'dude-detail'), /overflow-y:\s*auto;[\s\S]*scrollbar-gutter:\s*stable/);
}

function assertT011LiteralProse() {
  const { app, needs, featureView, styles } = t011Sources();
  assert.match(cssRule(styles, 'dude-prose'), /white-space:\s*pre-wrap/);
  assert.match(cssRule(styles, 'dude-markdown-code'), /white-space:\s*pre-wrap/);
  assert.match(cssRule(styles, 'dude-code'), /white-space:\s*pre-wrap/);
  assert.match(featureView, /data-task-instruction=\{task\.taskKey\}>\{task\.instruction\.text\}/);
  assert.match(needs, /new TextEncoder\(\)\.encode\(value\)\.length/);
  assert.match(needs, /your text has not been truncated/);
  assert.doesNotMatch(`${app}\n${needs}`, /\.trim\(\)\s*\}\s*\)\s*;\s*void data\.(?:respond|capture)/);
}

function assertT011SingleFinder() {
  const { app, workbench } = t011Sources();
  const finder = app.slice(app.indexOf('function FindWork'), app.indexOf('function Rail'));
  const rows = workbench.slice(workbench.indexOf('export function rowsFor'), workbench.indexOf('function groupsFor'));
  assert.match(finder, /<Popover open=\{open\} modal="trap-focus"/);
  assert.match(finder, /<Input ref=\{inputRef\} type="search" role="combobox"/);
  assert.match(finder, /<Button disabled=\{!selection\} onClick=\{[^}]*onClear\(\);[^}]*\}[^>]*>Clear selection<\/Button>/);
  assert.match(finder, /Returns to all work\. Inbox answers, drafts, and Review markup stay\./);
  assert.match(workbench, /const SCOPES = \[\['open', 'Open'\], \['closed', 'Closed'\], \['all', 'All'\]\]/);
  assert.match(workbench, /const GROUP_BY = \[\['stage', 'Stage'\], \['workstreams', 'Workstreams \(dependencies\)'\], \['domain', 'Domain & Kind'\],\s*\['lane', 'Lane & Authority'\], \['epics', 'Epics'\]\]/);
  assert.match(workbench, /\['list', 'List'\], \['board', 'Board'\], \['map', 'Map'\]/);
  assert.match(workbench, /numbers show capture order only, never priority, dependencies,\s*or execution order/);
  assert.match(rows, /\.sort\(\(a, b\) => \(a\.number \? Number\(a\.number\) : Infinity\) - \(b\.number \? Number\(b\.number\) : Infinity\)[\s\S]*?\|\| a\.ideaPath\.localeCompare\(b\.ideaPath\)\)/);
  assert.match(workbench, /\[row\.number, row\.title, row\.slug, row\.ideaPath\]/);
  assert.doesNotMatch(workbench, /(?:slice|splice)\(/);
  assert.equal((app.match(/<Input\b/g) ?? []).length, 1, 'App owns one Find work search input');
  assert.doesNotMatch(app, /FeatureChooser|Browse features|Switch work/);
}

function assertT011EpochAndFocus() {
  const { app, hook } = t011Sources();
  assert.equal((hook.match(/new EventSource\('\/events'\)/g) ?? []).length, 1);
  assert.match(hook, /events\.addEventListener\('workspace', \(\) => queue\(true\)\)/);
  assert.match(hook, /events\.addEventListener\('needs-you', \(\) => queue\(false, false\)\)/);
  assert.match(hook, /if \(pending\.epoch !== epoch\)/);
  assert.match(hook, /locks\.current\.add\(key\); \/\/ Synchronous guard before fetch/);
  assert.match(hook, /Nothing will be resent/);
  assert.match(app, /focus\(\{ preventScroll: true \}\)/);
  assert.match(app, /scroll\.current/);
  assert.match(hook, /const rootChanged = previous\.index/);
}

function assertT011ComponentComposition() {
  const { app, needs, review, workbench, featureView, teamCatalog, diagrams, bundle } = t011Sources();
  for (const relative of filesBelow(FRONTEND_ROOT)) {
    const content = fs.readFileSync(path.join(FRONTEND_ROOT, ...relative.split('/')), 'utf8');
    assert.doesNotMatch(content, LEGACY_FRAMEWORK_PATTERN, `${relative} contains zero legacy UI framework references`);
    assert.doesNotMatch(content, /\.fui-|data-fui-/, `${relative} contains zero legacy .fui-* selectors or attributes`);
  }
  assert.match(app, /from 'lucide-react'/);
  assert.match(app, /from '\.\/components\/ui\//);
  assert.match(needs, /from '\.\/components\/ui\//);
  assert.match(review, /from '\.\/components\/ui\//);
  assert.match(workbench, /from '\.\/components\/ui\//);
  assert.match(featureView, /from '\.\/components\/ui\//);
  assert.match(teamCatalog, /from '\.\/components\/ui\//);
  assert.doesNotMatch(`${app}\n${needs}\n${review}`, /<svg\b|unicode icon/i);
  for (const visual of [
    'LifecycleTimeline', 'TaskFlowDiagram', 'PrerequisiteGraph',
    'ProcessLoopDiagram', 'TeamCoordinationMap', 'SegmentedProgressBar',
  ]) {
    assert.match(diagrams, new RegExp(`export function ${visual}\\b`), `089 retains approved diagram: ${visual}`);
  }
  const lifecycle = featureView.slice(
    featureView.indexOf('function lifecycleSteps'),
    featureView.indexOf('export function FeatureView'),
  );
  assert.match(
    lifecycle,
    /MOCKUP\[mockup\]\?\.\[4\] \?\? designWord\(design\.status\), 'design'/,
    'LifecycleTimeline says where the mockup stands in the same few words as the status card',
  );
  assert.doesNotMatch(
    featureView,
    /Design review requested in Inbox/,
    'feature-view.jsx does not use the wrapping Design review requested in Inbox subtitle',
  );
  assert.equal(
    bundle.includes('Design review requested in Inbox'),
    false,
    'published app.js does not carry the wrapping Design review requested in Inbox subtitle',
  );
  for (const text of [
    'Workbench', 'Inbox', 'New work', 'Specialists', 'Skills', 'Memory',
    'Current request coverage unavailable', 'Send annotations', 'Progress report', 'Save memory update',
  ]) {
    assert.equal(bundle.includes(text), true, `published app.js retains 089 marker: ${text}`);
  }
}

function assertT011ExactIdentity() {
  const { app, needs, workbench } = t011Sources();
  assert.match(app, /left\.ideaPath === right\.ideaPath && left\.specPath === right\.specPath/);
  assert.match(workbench, /'data-work-path': row\.ideaPath/);
  assert.match(app, /setSelection\(\{ ideaPath: context\.ideaPath, specPath: context\.specPath, title: context\.title \}\)/);
  assert.match(needs, /record\.request\.scope\.ideaPath === context\.ideaPath && record\.request\.scope\.specPath === context\.specPath/);
  assert.match(needs, /Can’t confirm whether a preview request is waiting/);
}

function assertT011StableNavigation() {
  const { app } = t011Sources();
  const rail = app.slice(app.indexOf('function Rail'), app.indexOf('function PaneSplitter'));
  const modalDrawer = app.slice(app.indexOf('function ModalDrawer'), app.indexOf('function App'));
  const appBody = app.slice(app.indexOf('function App'));
  assert.equal((app.match(/const VIEWS =/g) ?? []).length, 1);
  assert.match(rail, /section\('work', 'Work', \[\['overview', 'Workbench', LayoutGrid, counts\.overview\],\s*\['needs', 'Inbox', Inbox, counts\.needs/);
  assert.match(rail, /section\('team', 'Team & knowledge', \[\['specialists', 'Specialists', Users, counts\.specialists\],\s*\['skills', 'Skills', BookOpen, counts\.skills\], \['packs', 'Packs', Puzzle\],\s*\['memory', 'Memory', NotebookText, counts\.memory\]\]\)/);
  assert.match(rail, /<div className="dude-rail-foot">\{list\('Settings', \[\['settings', 'Settings', SettingsIcon\]\]\)\}<\/div>/);
  const tabFn = rail.slice(rail.indexOf('const tab ='), rail.indexOf('const list ='));
  assert.match(tabFn, /<TabsTrigger\b/);
  assert.doesNotMatch(tabFn, /\bdisabled\b/);
  assert.match(rail, /<nav className="dude-rail-scroll" aria-label="Canvas">/);
  assert.match(rail, /aria-expanded=\{open\} aria-controls=\{`dude-nav-\$\{key\}-items`\}/);
  assert.match(modalDrawer, /role="dialog" aria-modal="true" aria-label=\{label\}/);
  assert.match(modalDrawer, /sibling\.inert = true/);
  assert.match(modalDrawer, /if \(event\.key === 'Escape'\)[\s\S]*?onDismiss\(\)/);
  assert.match(modalDrawer, /else if \(event\.key === 'Tab'\)[\s\S]*?event\.shiftKey[\s\S]*?stops\[next\]\.focus/);
  assert.match(appBody, /const railCurrent = reviewActive \|\| history \? 'needs' : tab === 'settings' && settingsSection === 'packs' \? 'packs' : tab/);
  assert.match(app, /setReviewActive\(false\); setTab\(returning\?\.tab \|\| 'needs'\)/);
  assert.match(appBody, /setHistory\(null\); setReviewActive\(false\); setFindOpen\(false\)/);
  assert.match(appBody, /\{review && <ReviewWorkspace[\s\S]*?active=\{reviewActive && !history\}/);
  assert.doesNotMatch(appBody.slice(appBody.indexOf('const navigate'), appBody.indexOf('const openWork')), /setReview\(null\)/);
}

function assertT011CurrentWorkAuthority() {
  const { app, featureView, brainstormQuestions } = t011Sources();
  const orientation = app.slice(app.indexOf('function currentOrientation'), app.indexOf('function inboxStats'));
  assert.match(orientation, /sameContext\(projection\?\.selected, context\)/);
  assert.match(orientation, /candidate\.contentIdentity === source\.contentIdentity/);
  assert.match(orientation, /row\?\.lane === 'tracked'/);
  assert.match(featureView, /Progress report/);
  assert.match(featureView, /Not exposed: tracked work is authoritative \(no Markdown backfill\)/);
  assert.match(featureView, /In progress is recorded state, not proof that an agent is working now\./);
  assert.match(featureView, /Completed claims no verification or release\./);
  assert.match(featureView, /Closed without a definition package\. Activity shows how it ended\./);
  assert.match(featureView, /<BrainstormQuestions\b/);
  assert.match(brainstormQuestions, /Recorded questions and assumptions/);
  assert.match(brainstormQuestions, /Recorded in this ledger, not Inbox requests\./);
  assert.doesNotMatch(brainstormQuestions, /dangerouslySetInnerHTML/);
  assert.match(app, /Its exact identity, <code>\{selection\.ideaPath\}<\/code>, is retained\. No other record has been selected\./);
}

function assertT003TaskInspectionContract() {
  const { app, hook, featureView, styles, bundle } = t011Sources();
  const orientation = app.slice(app.indexOf('function currentOrientation'), app.indexOf('function inboxStats'));
  const tasks = featureView.slice(featureView.indexOf('function Tasks'), featureView.indexOf('function TaskDetail'));
  const taskDetail = featureView.slice(featureView.indexOf('function TaskDetail'), featureView.indexOf('function Doc'));
  const appState = app.slice(app.indexOf('function App()'));

  assert.match(orientation, /row\?\.sources\.some\(source => !projection\.sources\.some\(candidate => candidate\.path === source\.path[\s\S]*?candidate\.contentIdentity === source\.contentIdentity\)\)/);
  assert.match(orientation, /if \(row\?\.taskCounts && projection\.tasks[\s\S]*?row\.taskCounts\[key\] !== projection\.tasks\[key\]\)/,
    'nullable index counts do not become a competing zero, while exposed counts must agree');
  assert.match(featureView, /export const DEFAULT_ITEM_VIEW = \{ tab: 'overview', tv: 'board', tf: 'all', task: null \}/);
  assert.match(appState, /const \[itemViews, setItemViews\] = useState\(\{\}\)/);
  assert.doesNotMatch(appState, /setItemViews\([^)]*\btaskObj\s*:/,
    'inspection state retains a task key and filter, never a cached task object');

  assert.match(tasks, /\['board', 'Board'\], \['checklist', 'Checklist'\], \['flow', 'Flow'\]/);
  assert.match(tasks, /data-task-key=\{item\.taskKey\}/);
  assert.match(taskDetail, /data-task-detail=\{task\.taskKey\}/);
  assert.match(taskDetail, /data-task-instruction=\{task\.taskKey\}>\{task\.instruction\.text\}/);
  assert.match(tasks, /read only; \$\{row\.lane === 'tracked'\s*\? 'Beads' : 'tasks\.md'\} holds task state/);
  assert.match(taskDetail, /Not exposed by this source/);
  assert.match(featureView, /In progress is recorded state, not proof that an agent is working now\./);
  assert.doesNotMatch(`${app}\n${hook}\n${featureView}`, /dangerouslySetInnerHTML|\/api\/tasks?\b|\/api\/work-index\/[^'`"]+/);
  assert.doesNotMatch(taskDetail, />\s*(?:Run|Retry|Mark done|Edit task)\s*</i);

  assert.match(cssRule(styles, 'dude-kanban'), /grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(cssRule(styles, 'dude-markdown-code'), /white-space:\s*pre-wrap/);
  assert.match(cssRule(styles, 'dude-markdown-code'), /overflow-wrap:\s*anywhere/);
  for (const marker of [
    'Canonical unit, read only',
    'Imported description only, read only',
    'Not exposed by this source',
    'In progress is recorded state, not proof that an agent is working now.',
    'Completed claims no verification or release.',
  ]) {
    assert.equal(bundle.includes(marker), true, `published app.js retains T003/089 task marker: ${marker}`);
  }
}

function assertT011CompleteRowSemantics() {
  const { app, workbench, needs } = t011Sources();
  const rows = workbench.slice(workbench.indexOf('export function rowsFor'), workbench.indexOf('function groupsFor'));
  assert.match(app, /function captureNumber\(context\) \{ return context\.ideaPath\?\.match\(\/\^\\\.dude\\\/ideas\\\/\(\\d\{3\}\)-\/\)\?\.\[1\] \|\| ''; \}/);
  assert.match(rows, /data\.index\?\.contexts \|\| data\.projection\?\.contexts/);
  assert.match(rows, /new Map\(data\.index\.items\.map\(item => \[item\.ideaPath, item\]\)\)/);
  assert.match(rows, /item\?\.availability\.state === 'current'/);
  assert.match(rows, /words: item\?\.classificationWords \|\| \[\]/);
  assert.match(rows, /\.sort\(\(a, b\) => \(a\.number \? Number\(a\.number\) : Infinity\) - \(b\.number \? Number\(b\.number\) : Infinity\)/);
  assert.match(workbench, /row\.open === null \|\| wb\.scope === 'all' \|\| row\.open === \(wb\.scope === 'open'\)/);
  assert.match(workbench, /'data-work-path': row\.ideaPath/);
  assert.match(workbench, /with an unavailable stage appear in every scope/);
  assert.match(workbench, /numbers show capture order only, never priority, dependencies/);
  assert.doesNotMatch(rows, /title\.localeCompare/);
  // 067 base capture never asks a classification question in Canvas.
  const capture = needs.slice(needs.indexOf('export function NewIdea'), needs.indexOf('const CLARIFY'));
  assert.match(capture, /data-base-capture/);
  assert.match(capture, />Submit<\/Button>/);
  assert.match(capture, />Save<\/Button>/);
  assert.match(capture, />Cancel<\/Button>/);
  assert.doesNotMatch(capture, /work_intent|work_domain|classification/i);
}

function assertT011ClosedForms() {
  const { hook, needs, review, featureView, teamCatalog } = t011Sources();
  for (const requestClass of ['onboarding', 'fact', 'preview', 'manual_observation', 'permission', 'scope_choice']) {
    assert.match(needs, new RegExp(requestClass));
  }
  assert.match(needs, /if \(!value\.assent\)/);
  assert.match(needs, /targets: fields\.targets, confirmation: fields\.confirmation/);
  assert.doesNotMatch(needs, /Enter the exact confirmation|Required literal confirmation/);
  assert.match(needs, /Save as work item/);
  assert.match(needs, /Defer asks Dude to wait\. It does not save anything as a work item/);
  assert.match(needs, /void data\.capture\(value\.captureText, 'capture_only', record\)/);
  // 089 Inbox email-client controls and reserved response space.
  assert.match(needs, /Mark as unread/);
  assert.match(needs, /Mark all read/);
  assert.match(needs, /No fixed choices were supplied with this request\. Write your answer below\./);
  // 089 direct lifecycle actions: confirmation dialog and collapsed Session prompt.
  assert.match(featureView, /const ACTIONS = \{ define: 'Define', ship: 'Ship', work: 'Start work', flag: 'Flag', reopen: 'Reopen', brainstorm: 'Keep brainstorming',\s*track: 'Track in Beads', mockup: 'Ask for mockup' \}/);
  assert.match(featureView, /<details className="dude-disclosure"><summary>Session prompt<\/summary>/);
  assert.match(teamCatalog, /Save memory update/);
  assert.match(review, /sending\.current \?\?= send\(\)/);
  assert.match(review, /await data\.respond\(entry\.record, sealed\.response\)/);
  assert.match(review, /This report and its images belong to the recorded source revision/);
  assert.match(hook, /body: \{ requestHandle: intended \}/);
  assert.match(hook, /const intended = record\?\.requestHandle \?\? null/);
  assert.match(hook, /locks\.current\.add\('lifecycle'\)/);
}

test('T011 static frontend matches the approved interactive Canvas workspace contract', () => {
  assertT011WorkspaceContract();
});

test('T003 static task inspection stays selected-only, inert, read-only, and freshness-bound', () => {
  // Arrange
  const sourceApp = read('src/extensions/dude/frontend/app.jsx');
  const publishedApp = fs.readFileSync(path.join(ASSET_ROOT, 'app.js'), 'utf8');

  // Act
  assertT003TaskInspectionContract();

  // Assert
  assert.ok(sourceApp.length > 0 && publishedApp.length > 0);
});

test('074 About reads through the shared helper, bound to the hook lifetime and outside refresh', () => {
  // Arrange: the browser cases observe caller cancellation and per-entry
  // reads; the hook-lifetime half of the abort cannot be observed from there.
  const { hook, bundle } = t011Sources();
  const loop = hook.slice(hook.indexOf('const queue = useCallback'), hook.indexOf('const markAttempt'));
  const reader = hook.slice(hook.indexOf('const readAbout = useCallback'), hook.indexOf('return { ...data'));

  // Assert
  assert.doesNotMatch(loop, /about/i, 'the coalesced refresh loop never reads About');
  assert.match(hook, /const linkSig = \(owner, extra\) => \{[\s\S]*?extra \? \[owner\.signal, extra\] : \[owner\.signal\]/,
    'shared abort helper binds both hook lifetime and caller exit');
  assert.match(reader, /const link = linkSig\(lifetime\.current, signal\);/,
    'either the hook lifetime or the caller exit aborts the read');
  assert.match(reader, /return json\('\/api\/about', \{ signal: link\.signal \}\)\.finally\(link\.off\);/);
  assert.match(reader, /\}, \[\]\);/, 'a stable reader cannot rerun an entry read');
  assert.match(hook, /respond, capture, packAction, requestImport, openReview, readHistory, readAbout,\s*readCatalog, lifecycleAction, invokePackApp, readAguiSurface, startAguiRun, readNewWorkIssues, readNewWorkFiles, attachmentContentUrl,\s*uploadNewWorkAttachment, replaceNewWorkAttachment, removeNewWorkAttachment, submitNewWork \};/);
  // 072 replaces the footer's "About · Read only" with the recorded installed version, and the
  // channel row's label with "Update channel"; the rest of About's copy is unchanged. The footer's
  // version is a template literal, so its fixed parts are what the published bundle keeps.
  assert.equal(bundle.includes('About · Read only'), false, 'About has actions, so its footer no longer claims Read only');
  for (const exact of ['About · Reading…', '`Installed ${', 'About · Installation information unavailable', 'Update channel', 'Settings sections',
    'Recorded installation metadata; installed files are not verified.',
    'Recorded installation metadata is unavailable, so no version is shown.', 'https://github.com/E-G-C/dude',
    'Development (main), based on ', '["installedRef","sourceRef","baseRelease"]']) {
    assert.equal(bundle.includes(exact), true, `published app.js retains About copy: ${exact}`);
  }
});

test('073 Add/import: one closed import route with exact bodies, four Packs views with Sources last, and no Browse or mode control', () => {
  // Arrange
  const { hook, bundle } = t011Sources();
  const view = read('src/extensions/dude/frontend/artifact-import.jsx');
  const settings = read('src/extensions/dude/frontend/settings.jsx');
  const requests = [...hook.matchAll(/json\('\/api\/imports\/request', \{\s*body: (\{[^}]*\})/g)].map(match => match[1]);

  // Assert
  assert.deepEqual(requests, ["{ op: 'prepare', importSource: source }",
    "{ op: 'submit', importSource: source, importReceipt: prepared.importReceipt }"],
  'only the closed prepare and submit bodies reach the one import route');
  assert.match(hook, /queue\(false, !\/\^import:\/\.test\(record\.request\.requestRef\)\);/,
    'an import permission acknowledgment never triggers catalog acquisition');
  assert.match(settings, /const SUBS = \[\.\.\.CONTEXTS, \['import', 'Add\/import'\], \['sources', 'Sources'\]\];/, 'Add/import joins Installed and Available, and Phase B appends Sources');
  assert.doesNotMatch(view, /['"]sources['"]|>Sources</i, 'the import panel holds nothing about sources');
  assert.doesNotMatch(view, /type="file"|Browse|<Dropdown|<Checkbox|<Radio|<Switch|<Link\b|<a /,
    'one Source field and one Request import action: no Browse, mode, adaptation, license, or documentation control');
  assert.equal((view.match(/<Input\b/g) ?? []).length, 1);
  assert.match(view, /<FieldLabel htmlFor=\{`\$\{ids\}-source`\}>Source<\/FieldLabel>/);
  for (const exact of ['Import an agent or skill', 'Request import', 'Open Inbox', 'Back to Add/import', 'Show in Installed',
    'Reading Installed...', 'Project agents and skills could not be read', 'Not in Installed now',
    'An artifact import is in progress or needs owner reconciliation. Your draft stays here.',
    'A capture needs owner reconciliation before an import can be requested.',
    'New agents or skills may not be available until you start a new session.']) {
    assert.equal(bundle.includes(exact), true, `published app.js retains Add/import copy: ${exact}`);
  }
});

test('080 Documentation: every library pack.md and member README renders as elements, with web links only and literal HTML', async (context) => {
  if (!hasFrontendTestRuntime()) {
    skipScopedDependencies(context);
    return;
  }
  // Arrange: each document's text after its metadata header, as the reads supply it.
  const header = /^---[ \t]*\r?\n(?:[\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)/;
  // This repository's catalog, at its packs_path.
  const library = path.join(ROOT, 'packs');
  const packs = fs.readdirSync(library).filter((name) => fs.existsSync(path.join(library, name, 'pack.md'))).sort();
  const documents = packs.flatMap((name) => {
    const skills = path.join(library, name, 'skills');
    const readmes = fs.existsSync(skills) ? fs.readdirSync(skills).sort()
      .filter((skill) => fs.existsSync(path.join(skills, skill, 'README.md'))).map((skill) => `${name}/skills/${skill}/README.md`) : [];
    return [`${name}/pack.md`, ...readmes];
  }).map((relative) => [relative, fs.readFileSync(path.join(library, ...relative.split('/')), 'utf8').replace(header, '')]);
  const hostile = [
    '<script>window.markdownExecuted = true</script>',
    '',
    'Inline <img src="https://example.test/x.png" onerror="alert(1)"> and <iframe src="https://example.test/"></iframe>.',
    '',
    '[run](javascript:alert(1)) [relative](docs/a.md) [anchor](#top) [web](https://example.test/a)',
    '',
    '![tracker](https://example.test/pixel.png) <a href="https://example.test/raw">raw anchor</a>',
    '',
  ].join('\n');
  const allowed = new Set(['div', 'h3', 'h4', 'h5', 'h6', 'p', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'table', 'thead',
    'tbody', 'tr', 'th', 'td', 'hr', 'br', 'strong', 'em', 'del', 'a', 'svg', 'path']);
  const { Markdown, dispose } = await loadMarkdownForSsr();

  try {
    // Act
    const rendered = new Map([...documents, ['hostile', hostile]].map(([label, text]) => [label, renderFrontend(Markdown, { text })]));

    // Assert
    assert.ok(packs.includes('clearline') && packs.includes('strata') && packs.length >= 19, `every library pack.md: ${packs}`);
    assert.ok(['clearline/skills/dude-pack-clearline-visual/README.md', 'strata/skills/dude-pack-strata-visual/README.md']
      .every((readme) => rendered.has(readme)), 'both member READMEs');
    let webLinks = 0;
    for (const [label, markup] of rendered) {
      const tags = [...markup.matchAll(/<([a-z][a-z0-9]*)\b/g)].map((match) => match[1]);
      assert.deepEqual(tags.filter((tag) => !allowed.has(tag)), [], `${label} renders only Markdown elements, never raw HTML`);
      assert.equal(tags.includes('img'), false, `${label} renders no image`);
      for (const [anchor] of markup.matchAll(/<a\b[^>]*>/g)) {
        assert.match(anchor, /href="https?:\/\/[^"]+"/, `${label} links only to web addresses: ${anchor}`);
        assert.match(anchor, /target="_blank"/, `${label} opens its links in a new tab`);
        assert.match(anchor, /rel="noopener noreferrer"/, `${label} links carry no opener or referrer`);
        webLinks += 1;
      }
      assert.doesNotMatch(markup, /&amp;(?:lt|gt|amp|quot);/, `${label} escapes each character once`);
      // Outside code, no heading, table, or code-fence syntax remains.
      const prose = markup.replace(/<pre\b[\s\S]*?<\/pre>|<code\b[\s\S]*?<\/code>/g, '').split(/<[^>]+>/);
      assert.deepEqual(prose.filter((text) => /(?:^|\n)[ \t]*#{1,6}[ \t]|```|~~~|\|[ \t]*:?-{3,}/.test(text)), [], `${label} leaves no syntax outside code`);
      if (label.endsWith('/pack.md')) assert.match(markup, /<h3>/, `${label} renders its title as a heading under the reader's h2`);
    }
    assert.ok(webLinks >= 2, 'the real http(s) links in docsy and writing render as links');
    const readme = rendered.get('clearline/skills/dude-pack-clearline-visual/README.md');
    assert.match(readme, /<code[^>]*>&lt;clearline-root&gt;<\/code>/, '<clearline-root> in inline code is escaped once');
    assert.match(readme, /<table>/);
    const unsafe = rendered.get('hostile');
    assert.match(unsafe, /<pre[^>]*><code>&lt;script&gt;window\.markdownExecuted = true&lt;\/script&gt;\s*<\/code><\/pre>/,
      'a raw HTML block is literal text in a code box');
    assert.match(unsafe, /Inline &lt;img src=&quot;https:\/\/example\.test\/x\.png&quot; onerror=&quot;alert\(1\)&quot;&gt; and &lt;iframe/);
    assert.match(unsafe, /run relative anchor <a\b[^>]*href="https:\/\/example\.test\/a"/, 'other schemes, relative links, and anchors are text');
    assert.match(unsafe, /tracker &lt;a href=/, 'an image is its alt text, and a raw anchor is literal');
    assert.equal((unsafe.match(/<a\b/g) ?? []).length, 1);
  } finally {
    dispose();
  }
});

test('T012 comment drawer names local capture without claiming delivery', () => {
  // Arrange
  const { review, bundle } = t011Sources();
  const drawer = review.slice(
    review.indexOf('<Drawer '),
    review.indexOf('</Drawer>') + '</Drawer>'.length,
  );

  // Assert: 100 lists every locked screen here, and the row under the mock says what is saved.
  assert.ok(drawer.startsWith('<Drawer ') && drawer.endsWith('</Drawer>'));
  assert.deepEqual(drawer.match(/[^.>]*\bsent\b[^.<]*\./gi), [' This screen stays in the draft and is not sent.'],
    'the only word about sending is that an unmarked screen is not sent');
  assert.doesNotMatch(drawer, /\b(?:submitted|delivered|approved)\b/i);
  assert.doesNotMatch(drawer, /role="(?:status|alert)"/, 'the list has no announcer of its own');
  for (const exact of [
    'No marks. This screen stays in the draft and is not sent.',
    'Save the whole draft now. This does not send feedback.',
    'Markup is already saved. Your work is kept as you go, so there is nothing waiting to save.',
    'Unsaved changes',
    'Not saved',
  ]) {
    assert.equal(bundle.includes(exact), true, `published app.js retains exact honest copy: ${exact}`);
  }
});

test('T011 accessible workspace colors use CSS-variable token pairings with WCAG enforcement', () => {
  assertT011AccessibleTokens();
});

test('T011 authored workspace borders compile into static CSS from semantic tokens', () => {
  assertT011CompiledBorders();
});

test('T011 responsive workspace owns explicit targets and bounded scroll geometry', () => {
  assertT011TargetGeometry();
});

test('Canvas row typography polish smooths body text and tightens row hierarchy without shrinking heading numbers', () => {
  const { styles, cssBundle, featureView } = t011Sources();
  const settings = read('src/extensions/dude/frontend/settings.jsx');

  const baseLayerMatch = /@layer base\s*\{[\s\S]*?body\s*\{([^}]*)\}/.exec(styles);
  assert.ok(baseLayerMatch, 'missing @layer base body rule');
  assert.match(baseLayerMatch[1], /-webkit-font-smoothing:\s*antialiased;/);
  assert.match(baseLayerMatch[1], /-moz-osx-font-smoothing:\s*grayscale;/);
  assert.match(
    cssBundle,
    /body\{[^{}]*-webkit-font-smoothing:antialiased;[^{}]*-moz-osx-font-smoothing:grayscale[^{}]*\}/,
    'compiled app.css retains body font-smoothing',
  );

  const workRow = cssRule(styles, 'dude-work-row');
  assert.match(workRow, /font:\s*inherit;\s*font-weight:\s*500;/, '.dude-work-row sets font-weight: 500 after font: inherit');
  assert.match(workRow, /min-height:\s*var\(--d-row-h,\s*36px\)/, '.dude-work-row keeps row height token');
  assert.match(
    cssBundle,
    /\.dude-work-row\{[^{}]*font:inherit;[^{}]*font-weight:500[^{}]*\}/,
    'compiled app.css keeps font-weight: 500 after font: inherit on .dude-work-row',
  );

  const currentWorkRowMatch = /^\s*\.dude-work-row\[aria-current="true"\]\s*\{([^}]*)\}/m.exec(styles);
  assert.ok(currentWorkRowMatch, 'missing .dude-work-row[aria-current="true"] rule');
  assert.match(currentWorkRowMatch[1], /font-weight:\s*var\(--dude-font-weight-semibold,\s*600\);/);
  assert.match(
    cssBundle,
    /\.dude-work-row\[aria-current=true\]\{font-weight:var\(--dude-font-weight-semibold,600\)\}/,
    'compiled app.css retains semibold weight on current work row',
  );
  const selectedSharedMatch = /^\s*\.dude-work-row\[aria-current="true"\],\s*\.dude-work-selected\s*\{([^}]*)\}/m.exec(styles);
  assert.ok(selectedSharedMatch, 'missing shared selected background rule');
  assert.doesNotMatch(selectedSharedMatch[1], /font-weight/, '.dude-work-selected leaves pack/source row weights untouched');
  assert.doesNotMatch(
    cssBundle,
    /\.dude-work-selected\{[^{}]*font-weight/,
    'compiled app.css does not apply font-weight to .dude-work-selected',
  );

  const metaRule = cssRule(styles, 'dude-meta');
  assert.match(metaRule, /font-weight:\s*400;/, '.dude-meta stays regular 400 inside weighted work rows');
  assert.match(cssBundle, /\.dude-meta\{[^{}]*font-weight:400[^{}]*\}/);
  const waitFlagRule = cssRule(styles, 'dude-wait-flag');
  assert.match(waitFlagRule, /font-weight:\s*var\(--dude-font-weight-semibold,\s*600\);/);
  assert.match(cssBundle, /\.dude-wait-flag\{[^{}]*font-weight:var\(--dude-font-weight-semibold,600\)[^{}]*\}/);

  const numRule = cssRule(styles, 'dude-num');
  assert.doesNotMatch(numRule, /\bfont-size\s*:/, 'global .dude-num must not override heading font-size');
  const titleRule = cssRule(styles, 'dude-title');
  assert.match(titleRule, /font-size:\s*var\(--dude-text-500,\s*20px\)/);
  assert.match(
    featureView,
    /<h1 className="dude-title"[^>]*><span className="dude-num">/,
    'FeatureView keeps .dude-num inside h1.dude-title where it inherits heading size',
  );
  const scopedNumMatch = /^\s*\.dude-work-row \.dude-num,\s*\.dude-preview-row \.dude-num\s*\{([^}]*)\}/m.exec(styles);
  assert.ok(scopedNumMatch, 'missing row-scoped .dude-num sizing rule');
  assert.match(scopedNumMatch[1], /font-size:\s*var\(--dude-text-200,\s*12px\);/);
  assert.match(scopedNumMatch[1], /line-height:\s*var\(--dude-leading-200,\s*16px\);/);
  assert.match(
    cssBundle,
    /\.dude-work-row \.dude-num,\.dude-preview-row \.dude-num\{font-size:var\(--dude-text-200,12px\);line-height:var\(--dude-leading-200,16px\)\}/,
  );
  assert.match(
    cssBundle,
    /\.dude-num\{(?![^{}]*font-size)[^{}]*font-weight:400[^{}]*\}/,
    'compiled global .dude-num carries no font-size override',
  );

  const previewRow = cssRule(styles, 'dude-preview-row');
  assert.match(previewRow, /font-weight:\s*500;/, '.dude-preview-row title weight mirrors .dude-work-row');
  const previewMeta = cssRule(styles, 'dude-preview-meta');
  assert.match(previewMeta, /font-weight:\s*400;/, '.dude-preview-meta stays regular 400');
  assert.match(settings, /<div className="dude-preview-row"><span className="dude-num">/);
  assert.match(cssBundle, /\.dude-preview-row\{[^{}]*font-weight:500[^{}]*\}/);
  assert.match(cssBundle, /\.dude-preview-meta\{[^{}]*font-weight:400[^{}]*\}/);

  const themeResetMatch = /@theme\s*\{([^}]*)\}/.exec(styles);
  assert.ok(themeResetMatch, 'missing @theme reset block');
  for (const reset of ['--font-sans: initial;', '--font-mono: initial;', '--color-white: initial;', '--font-weight-semibold: initial;']) {
    assert.ok(themeResetMatch[1].includes(reset), `@theme retains ${reset}`);
  }
  for (const leaked of ['--font-sans:', '--font-mono:', '--color-white:', '--font-weight-semibold:']) {
    assert.equal(cssBundle.includes(leaked), false, `compiled app.css must not emit ${leaked}`);
  }
});

test('Inbox request detail heading uses 16px regular tokens with bounded display title, dedicated body, Why disclosure, and Review parity', () => {
  const { needs, review, styles, cssBundle } = t011Sources();

  assert.match(
    needs,
    /import \{ resolveRequestDisplay \} from '\.\.\/lib\/request-display\.mjs';/,
    'needs-you.jsx imports shared resolveRequestDisplay helper',
  );
  assert.match(
    needs,
    /<h1 className="dude-title dude-request-title"><Coded title=\{display\.title\} \/><\/h1>/,
    'Inbox open-request detail heading keeps h1.dude-title and scopes .dude-request-title to display.title',
  );
  assert.match(
    needs,
    /\{display\.body !== null && <p className="dude-prose dude-request-body">\{display\.body\}<\/p>\}/,
    'Inbox open-request detail renders display.body in dedicated .dude-prose.dude-request-body when non-null',
  );
  assert.match(
    needs,
    /className="dude-disclosure dude-request-why"[\s\S]*Why this needs you[\s\S]*request\.whyHuman[\s\S]*request\.unblocks/,
    'Inbox open-request detail renders collapsed Why this needs you disclosure for whyHuman/unblocks',
  );
  assert.match(
    needs,
    /display\.title, item\.request\.prompt/,
    'Inbox search matches both display.title and full request.prompt',
  );
  assert.match(
    review,
    /import \{ resolveRequestDisplay \} from '\.\.\/lib\/request-display\.mjs';/,
    'review.jsx imports shared resolveRequestDisplay helper',
  );
  assert.match(
    review,
    /<h1 className="dude-review-prompt"><Coded title=\{requestDisplay\.title\} \/><\/h1>/,
    'Review header shows concise requestDisplay.title',
  );
  assert.match(
    review,
    /Request description[\s\S]*\{requestDisplay\.body\}/,
    'Review Source popover exposes full requestDisplay.body when non-null',
  );

  const requestTitleRule = cssRule(styles, 'dude-request-title');
  assert.match(requestTitleRule, /font-size:\s*var\(--dude-text-400,\s*16px\);/);
  assert.match(requestTitleRule, /line-height:\s*var\(--dude-leading-400,\s*22px\);/);
  assert.match(requestTitleRule, /font-weight:\s*400;/);
  assert.match(
    cssBundle,
    /\.dude-request-title\{font-size:var\(--dude-text-400,16px\);line-height:var\(--dude-leading-400,22px\);font-weight:400\}/,
    'compiled app.css emits .dude-request-title with 16px/22px/400',
  );

  const proseRule = cssRule(styles, 'dude-prose');
  assert.match(proseRule, /font-size:\s*var\(--dude-text-300,\s*14px\);/);
  assert.match(proseRule, /white-space:\s*pre-wrap;/);
  assert.match(proseRule, /overflow-wrap:\s*anywhere;/);
  const requestBodyRule = cssRule(styles, 'dude-request-body');
  assert.match(requestBodyRule, /max-width:\s*72ch;/);
  assert.match(requestBodyRule, /padding-bottom:\s*12px;/);
  assert.match(requestBodyRule, /border-bottom:\s*1px solid var\(--dude-border-muted\);/);
  assert.match(requestBodyRule, /line-height:\s*1\.55;/);
  assert.match(requestBodyRule, /color:\s*var\(--dude-fg-default\);/);
  assert.match(cssBundle, /\.dude-prose\{[^{}]*white-space:pre-wrap;overflow-wrap:anywhere;font-size:var\(--dude-text-300,14px\)[^{}]*\}/);
  assert.match(cssBundle, /\.dude-request-body\{[^{}]*max-width:72ch;[^{}]*line-height:1\.55[;}]/);
  assert.ok(
    cssBundle.indexOf('.dude-prose{') < cssBundle.indexOf('.dude-request-body{'),
    'compiled .dude-request-body follows .dude-prose so 1.55 line-height overrides .dude-prose',
  );

  const titleRule = cssRule(styles, 'dude-title');
  assert.match(titleRule, /font-size:\s*var\(--dude-text-500,\s*20px\);/);
  assert.match(titleRule, /line-height:\s*var\(--dude-leading-500,\s*28px\);/);
  assert.match(titleRule, /font-weight:\s*var\(--dude-font-weight-semibold,\s*600\);/);
  assert.match(
    cssBundle,
    /\.dude-title\{[^{}]*font-size:var\(--dude-text-500,20px\);line-height:var\(--dude-leading-500,28px\);font-weight:var\(--dude-font-weight-semibold,600\)[^{}]*\}/,
    'compiled app.css keeps global .dude-title at 20px/28px/semibold',
  );
  assert.ok(
    cssBundle.indexOf('.dude-title{') < cssBundle.indexOf('.dude-request-title{'),
    'compiled .dude-request-title follows .dude-title so it overrides size and weight',
  );

  assert.match(cssRule(styles, 'dude-mail-line'), /font-weight:\s*400;/);
  assert.match(cssRule(styles, 'dude-mail-bold'), /font-weight:\s*var\(--dude-font-weight-semibold,\s*600\);/);
});

test('narrow-panel button wrapping stays unlayered and dialog tab traps exclude Base UI disabled buttons', () => {
  const { styles, cssBundle } = t011Sources();
  /** @param {string} source @param {string} layerName */
  const layerBlock = (source, layerName) => {
    const start = source.indexOf(`@layer ${layerName}`);
    assert.notEqual(start, -1, `missing @layer ${layerName}`);
    const brace = source.indexOf('{', start);
    assert.notEqual(brace, -1, `missing opening brace for @layer ${layerName}`);
    let depth = 0;
    for (let index = brace; index < source.length; index += 1) {
      if (source[index] === '{') depth += 1;
      else if (source[index] === '}') {
        depth -= 1;
        if (depth === 0) return { start, end: index, body: source.slice(brace + 1, index) };
      }
    }
    assert.fail(`unterminated @layer ${layerName}`);
  };

  // Authored styles.css: narrow-panel button wrapping sits outside @layer components.
  const authoredComponents = layerBlock(styles, 'components');
  const authoredUnlayered = styles.slice(authoredComponents.end + 1);
  assert.doesNotMatch(
    authoredComponents.body,
    /\.dude-pack-detail-body\s+\[data-slot="button"\]/,
    '.dude-pack-detail-body [data-slot="button"] must not sit inside @layer components',
  );
  assert.doesNotMatch(
    authoredComponents.body,
    /\.dude-import-body\s+\[data-slot="button"\]/,
    '.dude-import-body [data-slot="button"] must not sit inside @layer components',
  );
  const detailBtnRule = /\.dude-pack-detail-body\s+\[data-slot="button"\]\s*\{([^}]*)\}/.exec(authoredUnlayered);
  assert.ok(detailBtnRule, 'unlayered .dude-pack-detail-body [data-slot="button"] rule exists');
  for (const decl of [
    /max-width:\s*100%/,
    /min-width:\s*0/,
    /text-align:\s*start/,
    /white-space:\s*normal/,
    /overflow-wrap:\s*anywhere/,
  ]) {
    assert.match(detailBtnRule[1], decl, `.dude-pack-detail-body [data-slot="button"] matches ${decl}`);
  }
  const importBtnRule = /\.dude-import-body\s+\[data-slot="button"\]\s*\{([^}]*)\}/.exec(authoredUnlayered);
  assert.ok(importBtnRule, 'unlayered .dude-import-body [data-slot="button"] rule exists');
  for (const decl of [
    /max-width:\s*100%/,
    /min-width:\s*0/,
    /white-space:\s*normal/,
    /overflow-wrap:\s*anywhere/,
  ]) {
    assert.match(importBtnRule[1], decl, `.dude-import-body [data-slot="button"] matches ${decl}`);
  }

  // Compiled app.css: both button wrapping rules sit outside @layer components and after @layer utilities.
  const compiledComponents = layerBlock(cssBundle, 'components');
  const compiledUtilities = layerBlock(cssBundle, 'utilities');
  const compiledUnlayered = cssBundle.slice(compiledUtilities.end + 1);
  assert.doesNotMatch(compiledComponents.body, /\.dude-pack-detail-body\s+\[data-slot=button\]/);
  assert.doesNotMatch(compiledComponents.body, /\.dude-import-body\s+\[data-slot=button\]/);
  assert.match(
    compiledUnlayered,
    /\.dude-pack-detail-body \[data-slot=button\]\{[^{}]*white-space:normal[^{}]*\}/,
    'compiled app.css emits unlayered .dude-pack-detail-body [data-slot=button] with white-space:normal',
  );
  assert.match(
    compiledUnlayered,
    /\.dude-import-body \[data-slot=button\]\{[^{}]*white-space:normal[^{}]*\}/,
    'compiled app.css emits unlayered .dude-import-body [data-slot=button] with white-space:normal',
  );

  // All three dialog tab-trap helpers exclude disabled / aria-disabled Base UI buttons and guard empty stops.
  for (const [relative, fnName] of [
    ['src/extensions/dude/frontend/bundle-upgrade.jsx', 'trapTab'],
    ['src/extensions/dude/frontend/settings.jsx', 'trapTab'],
    ['src/extensions/dude/frontend/pack-sources.jsx', 'trapFocus'],
  ]) {
    const source = read(relative);
    const fnMatch = new RegExp(`function ${fnName}\\(event, dialog\\)\\s*\\{([\\s\\S]*?)\\n\\}`).exec(source);
    assert.ok(fnMatch, `${relative} defines ${fnName}(event, dialog)`);
    const body = fnMatch[1];
    assert.match(
      body,
      /\[tabindex="0"\]:not\(:disabled\):not\(\[aria-disabled="true"\]\)/,
      `${relative} ${fnName} excludes :disabled and aria-disabled="true" from [tabindex="0"]`,
    );
    assert.doesNotMatch(
      body,
      /\[tabindex="0"\](?!:not\(:disabled\):not\(\[aria-disabled="true"\]\))/,
      `${relative} ${fnName} does not match bare [tabindex="0"]`,
    );
    assert.match(
      body,
      /\.filter\(node => !node\.disabled && node\.getAttribute\('aria-disabled'\) !== 'true' && node\.getClientRects\(\)\.length\)/,
      `${relative} ${fnName} filters disabled and aria-disabled="true" nodes`,
    );
    assert.match(
      body,
      /if \(!stops\.length\) \{ event\.preventDefault\(\); return; \}/,
      `${relative} ${fnName} guards empty stops`,
    );
    assert.match(
      body,
      /if \(!stops\.includes\(document\.activeElement\)\) \{ event\.preventDefault\(\); \(event\.shiftKey \? last : first\)\.focus\(\); \}/,
      `${relative} ${fnName} wraps cleanly when focus is outside stops`,
    );
  }
});

test('T011 literal intent, instruction, and receipt prose remains wrapping block flow', () => {
  assertT011LiteralProse();
});

test('T011 one work finder replaces the dual chooser without a modal Browse surface', () => {
  assertT011SingleFinder();
});

test('T011 coalesced reads, epochs, synchronous locks, and focus retention stay explicit', () => {
  assertT011EpochAndFocus();
});

test('T011 owned Base UI composition and published bundle retain accessible named controls', () => {
  assertT011ComponentComposition();
});

test('T011 browsing and preview entry require exact idea plus spec identity', () => {
  assertT011ExactIdentity();
});

test('T011 stable workspace navigation preserves rail, drawers, and review return', () => {
  assertT011StableNavigation();
});

test('T011 current task instructions require matching source authority and blockers stay nonrequests', () => {
  assertT011CurrentWorkAuthority();
});

test('T011 work rows preserve complete inventory, closed semantics, and unknown fallback', () => {
  assertT011CompleteRowSemantics();
});

test('T011 six closed forms retain exact permission, capture, Review, and history boundaries', () => {
  assertT011ClosedForms();
});

test('two clean fixture builds remove stale assets and preserve every non-asset byte', (context) => {
  if (!fs.existsSync(path.join(TOOL_ROOT, 'node_modules', 'esbuild'))) {
    skipScopedDependencies(context);
    return;
  }

  // Arrange
  const { sandbox, repo } = buildFixture();
  try {
    const stableBefore = snapshotTree(repo)
      .filter((entry) => !entry.path.startsWith('src/extensions/dude/ui/assets'));
    const reviewBefore = new Map(EXPECTED_REVIEW_STATIC.map((filename) => [
      filename,
      fs.readFileSync(path.join(repo, 'src', 'extensions', 'dude', 'ui', 'review', filename)),
    ]));

    // Act
    const first = runFixtureBuild(repo);
    const firstAssets = new Map(EXPECTED_ASSETS.map((filename) => [
      filename,
      fs.readFileSync(path.join(repo, 'src', 'extensions', 'dude', 'ui', 'assets', filename)),
    ]));
    const second = runFixtureBuild(repo);

    // Assert
    assert.equal(first.status, 0, `${first.stdout}${first.stderr}`);
    assert.equal(second.status, 0, `${second.stdout}${second.stderr}`);
    assert.deepEqual(filesBelow(path.join(repo, 'src', 'extensions', 'dude', 'ui', 'assets')), EXPECTED_ASSETS);
    for (const filename of EXPECTED_ASSETS) {
      const built = fs.readFileSync(path.join(repo, 'src', 'extensions', 'dude', 'ui', 'assets', filename));
      assert.ok(built.equals(firstAssets.get(filename)), `second build changed ${filename}`);
      assert.ok(built.equals(fs.readFileSync(path.join(ASSET_ROOT, filename))), `build drift in ${filename}`);
    }
    assert.deepEqual(
      filesBelow(path.join(repo, 'src', 'extensions', 'dude', 'ui', 'review')),
      EXPECTED_REVIEW_STATIC,
      'clean frontend builds retain exactly the allowlisted Review static files',
    );
    for (const filename of EXPECTED_REVIEW_STATIC) {
      const retained = fs.readFileSync(path.join(repo, 'src', 'extensions', 'dude', 'ui', 'review', filename));
      assert.ok(retained.equals(reviewBefore.get(filename)), `first/second clean build changed review/${filename}`);
      assert.ok(retained.equals(fs.readFileSync(path.join(REVIEW_ROOT, filename))), `review/${filename} drifted from adopted source`);
    }
    assert.deepEqual(
      snapshotTree(repo).filter((entry) => !entry.path.startsWith('src/extensions/dude/ui/assets')),
      stableBefore,
      'the build must leave frontend, UI siblings, and project bytes untouched',
    );
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test('fixture build rejects wrong-type and symlinked asset boundaries before mutation', (context) => {
  if (!fs.existsSync(path.join(TOOL_ROOT, 'node_modules', 'esbuild'))) {
    skipScopedDependencies(context);
    return;
  }
  for (const setup of [
    {
      name: 'wrong-type assets directory',
      apply: (repo, outside) => {
        fs.rmSync(path.join(repo, 'src', 'extensions', 'dude', 'ui', 'assets'), { recursive: true });
        write(repo, 'src/extensions/dude/ui/assets', 'not a directory\n');
        return outside;
      },
    },
    {
      name: 'symlinked UI ancestor',
      apply: (repo, outside) => {
        fs.rmSync(path.join(repo, 'src', 'extensions', 'dude', 'ui'), { recursive: true });
        write(outside, 'sentinel.txt', 'outside bytes\n');
        fs.symlinkSync(outside, path.join(repo, 'src', 'extensions', 'dude', 'ui'), 'dir');
        return outside;
      },
    },
  ]) {
    // Arrange
    const { sandbox, repo } = buildFixture();
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-build-outside-'));
    try {
      setup.apply(repo, outside);
      const beforeRepo = snapshotTree(repo);
      const beforeOutside = snapshotTree(outside);

      // Act
      const result = runFixtureBuild(repo);

      // Assert
      assert.notEqual(result.status, 0, setup.name);
      assert.match(`${result.stdout}${result.stderr}`, /refusing unsafe asset boundary/i);
      assert.deepEqual(snapshotTree(repo), beforeRepo, `${setup.name}: fixture mutated`);
      assert.deepEqual(snapshotTree(outside), beforeOutside, `${setup.name}: outside bytes mutated`);
    } finally {
      fs.rmSync(sandbox, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  }
});

test('browser prerequisites skip an absent default only in optional mode and reject an invalid override', () => {
  // Arrange: make the local default absent on every test machine.
  const repo = acceptanceFixture();
  const missing = path.join(repo, 'absent-browser');
  const relative = 'scripts/dude-canvas-ui/t011-browser.test.mjs';
  const source = fs.readFileSync(path.join(repo, relative), 'utf8');
  const withoutDefault = source.replace(
    "?? '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'",
    `?? ${JSON.stringify(missing)}`,
  );
  assert.notEqual(withoutDefault, source, 'fixture replaces only the local default');
  write(repo, relative, withoutDefault);
  try {
    for (const required of ['0', '1']) {
      // Act
      const absentDefault = runAcceptanceFixture(repo, 't011-browser', {
        env: { DUDE_CANVAS_BROWSER_REQUIRED: required },
      });
      const invalidOverride = runAcceptanceFixture(repo, 't011-browser', {
        env: { DUDE_CANVAS_BROWSER_REQUIRED: required, DUDE_CANVAS_BROWSER: missing },
      });

      // Assert
      assert.equal(absentDefault.error, undefined);
      assert.equal(absentDefault.status, required === '1' ? 1 : 0, absentDefault.stdout + absentDefault.stderr);
      assert.match(absentDefault.stdout, /Browser is not executable.*absent-browser/);
      if (required === '0') assert.match(absentDefault.stdout, /# SKIP/);
      assert.equal(invalidOverride.error, undefined);
      assert.equal(invalidOverride.status, 1, invalidOverride.stdout + invalidOverride.stderr);
      assert.match(invalidOverride.stdout, /Browser is not executable.*absent-browser/);
      assert.doesNotMatch(invalidOverride.stdout, /# SKIP/);
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('browser prerequisite reports actionable Node guidance when global WebSocket is unavailable', () => {
  // Arrange
  const repo = acceptanceFixture();
  try {
    for (const required of ['0', '1']) {
      // Act
      const result = runAcceptanceFixture(repo, 't011-browser', {
        nodeArgs: ['--no-experimental-websocket'],
        env: { DUDE_CANVAS_BROWSER_REQUIRED: required, DUDE_CANVAS_BROWSER: process.execPath },
      });

      // Assert
      assert.equal(result.error, undefined);
      assert.equal(result.status, required === '1' ? 1 : 0, result.stdout + result.stderr);
      assert.match(result.stdout, /Global WebSocket is unavailable; use the supported Node runtime/);
      if (required === '0') assert.match(result.stdout, /# SKIP/);
      else assert.doesNotMatch(result.stdout, /# SKIP/);
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('build parity prerequisite fails required mode without scoped dependencies', () => {
  // Arrange
  const repo = acceptanceFixture();
  try {
    for (const required of ['0', '1']) {
      // Act
      const result = runAcceptanceFixture(repo, 'build', {
        pattern: '^two clean fixture builds',
        env: { DUDE_CANVAS_BROWSER_REQUIRED: required },
      });

      // Assert
      assert.equal(result.error, undefined);
      assert.equal(result.status, required === '1' ? 1 : 0, result.stdout + result.stderr);
      assert.match(result.stdout, /requires installed scoped dependencies; run `npm ci --prefix scripts\/dude-canvas-ui`/);
      if (required === '0') assert.match(result.stdout, /# SKIP requires installed scoped dependencies/);
      else assert.doesNotMatch(result.stdout, /# SKIP requires installed scoped dependencies/);
      assert.equal(fs.existsSync(path.join(repo, 'scripts/dude-canvas-ui/node_modules')), false);
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('browser prerequisite fails required mode without scoped dependencies', (context) => {
  if (typeof globalThis.WebSocket !== 'function') {
    assert.notEqual(process.env.DUDE_CANVAS_BROWSER_REQUIRED, '1', 'Required browser probes need Node 22+ with global WebSocket');
    context.skip('browser dependency probe needs Node 22+ with global WebSocket');
    return;
  }
  // Arrange
  const repo = acceptanceFixture();
  try {
    for (const required of ['0', '1']) {
      // Act
      const result = runAcceptanceFixture(repo, 't011-browser', {
        env: { DUDE_CANVAS_BROWSER_REQUIRED: required, DUDE_CANVAS_BROWSER: process.execPath },
      });

      // Assert
      assert.equal(result.error, undefined);
      assert.equal(result.status, required === '1' ? 1 : 0, result.stdout + result.stderr);
      assert.match(result.stdout, /Existing scoped Canvas UI dependencies are unavailable/);
      if (required === '0') assert.match(result.stdout, /# SKIP/);
      else assert.doesNotMatch(result.stdout, /# SKIP/);
      assert.equal(fs.existsSync(path.join(repo, 'scripts/dude-canvas-ui/node_modules')), false);
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('browser launch failures retain isolated evidence under one parent and default temporary storage', (context) => {
  if (typeof globalThis.WebSocket !== 'function') {
    assert.notEqual(process.env.DUDE_CANVAS_BROWSER_REQUIRED, '1', 'Required browser probes need Node 22+ with global WebSocket');
    context.skip('browser launch probe needs Node 22+ with global WebSocket');
    return;
  }
  if (!installedScopedDependencyPath('@base-ui/react/package.json')) {
    skipScopedDependencies(context);
    return;
  }
  // Arrange: an owned executable exits immediately and cannot launch as Chromium.
  const repo = acceptanceFixture();
  fs.symlinkSync(path.join(TOOL_ROOT, 'node_modules'), path.join(repo, 'scripts/dude-canvas-ui/node_modules'), 'dir');
  const failingBrowser = path.join(repo, 'failing-browser');
  fs.writeFileSync(failingBrowser, '#!/usr/bin/env node\nprocess.exit(2);\n', { mode: 0o755 });
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-evidence-regression-'));
  write(parent, 'existing.txt', 'caller-owned evidence\n');
  const retained = new Map();
  try {
    for (const outputParent of [parent, parent, undefined]) {
      // Act
      const result = runAcceptanceFixture(repo, 't011-browser', {
        pattern: '^T011 browser: published blank',
        env: {
          DUDE_CANVAS_BROWSER_REQUIRED: '1',
          DUDE_CANVAS_BROWSER: failingBrowser,
          DUDE_CANVAS_ARTIFACTS_DIR: outputParent,
        },
      });

      // Assert: a startup failure is not a prerequisite skip or a fallback launch.
      assert.equal(result.error, undefined);
      assert.equal(result.status, 1, result.stdout + result.stderr);
      assert.match(result.stdout, /browser exited before CDP startup/);
      assert.doesNotMatch(result.stdout, /# SKIP/);
      const directory = /# T011 evidence directory: (.+)/.exec(result.stdout)?.[1];
      assert.ok(directory, result.stdout);
      assert.equal(fs.realpathSync(path.dirname(directory)), fs.realpathSync(outputParent ?? os.tmpdir()));
      assert.equal(retained.has(directory), false, 'every run uses a distinct child');
      for (const [previous, bytes] of retained) {
        assert.deepEqual(fs.readFileSync(path.join(previous, 'results.json')), bytes, 'later runs leave earlier evidence untouched');
      }
      const bytes = fs.readFileSync(path.join(directory, 'results.json'));
      const index = JSON.parse(bytes.toString());
      assert.deepEqual(index.results, [], 'partial evidence does not claim rendered execution');
      assert.equal(index.sources['src/extensions/dude/ui/assets/app.js'], sha256(fs.readFileSync(path.join(ASSET_ROOT, 'app.js'))));
      retained.set(directory, bytes);
      context.diagnostic(`Retained launch-failure evidence: ${directory}`);
    }
    assert.equal(fs.readFileSync(path.join(parent, 'existing.txt'), 'utf8'), 'caller-owned evidence\n');
    assert.equal(retained.size, 3);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('098 SC-004: reusable internal A2UI SDK stays surface-agnostic and renders custom component/function registry extensions standalone', async (context) => {
  const catalogSource = read('src/extensions/dude/frontend/a2ui/catalog.jsx');
  const surfaceSource = read('src/extensions/dude/frontend/a2ui/surface.jsx');
  for (const [label, source] of [['catalog.jsx', catalogSource], ['surface.jsx', surfaceSource]]) {
    assert.doesNotMatch(
      source,
      /needs-you|use-canvas-data|\/api\/needs-you|\bapp\.jsx\b/i,
      `${label} must remain free of Inbox transport, receipt, or shell coupling`,
    );
    assert.doesNotMatch(source, /dangerouslySetInnerHTML|<svg\b/i, `${label} must stay safe and icon-driven`);
  }

  if (!fs.existsSync(path.join(TOOL_ROOT, 'node_modules', 'esbuild'))) {
    skipScopedDependencies(context);
    return;
  }

  const esbuild = createRequire(import.meta.url)(path.join(TOOL_ROOT, 'node_modules', 'esbuild'));
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-a2ui-sc004-'));
  try {
    const entry = path.join(sandbox, 'probe.jsx');
    const outFile = path.join(sandbox, 'probe.cjs');
    const catalogImport = JSON.stringify(path.join(FRONTEND_ROOT, 'a2ui', 'catalog.jsx'));
    const surfaceImport = JSON.stringify(path.join(FRONTEND_ROOT, 'a2ui', 'surface.jsx'));
    fs.writeFileSync(entry, `
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createDefaultA2uiRendererRegistry, A2UI_SUPPORTED_COMPONENTS } from ${catalogImport};
import { A2uiSurface } from ${surfaceImport};

function StarRating({ node, getValue, errors, resolve }) {
  const label = resolve(node.label) || 'Rating';
  const score = getValue(node.value) ?? 0;
  return React.createElement(
    'div',
    { 'data-custom-rating': String(score), 'data-rating-label': String(label) },
    label + ':' + String(score) + (errors.length ? '|' + errors[0] : ''),
  );
}

const customRegistry = createDefaultA2uiRendererRegistry({
  components: { StarRating },
  protocolComponents: { StarRating: { kind: 'interactive' } },
  functions: {
    minStars: ({ value, min }) => Number(value) >= Number(min),
    starsTag: ({ value }) => 'Stars=' + String(value),
  },
});

const validSurface = {
  version: '1.0',
  surfaceId: 'standalone-sc004',
  dataModel: { rating: 2 },
  components: [
    { id: 'root', component: 'Column', children: ['tag', 'link-txt', 'rate', 'b', 'bad-modal', 'bad-img', 'bad-url'] },
    { id: 'tag', component: 'Text', variant: 'caption', text: { call: 'starsTag', args: { value: { path: '/rating' } } } },
    { id: 'link-txt', component: 'Text', text: 'Visit [Click](https://example.invalid) or https://example.invalid now.' },
    {
      id: 'rate',
      component: 'StarRating',
      label: 'Internal score',
      value: { path: '/rating' },
      checks: [{ condition: { call: 'minStars', args: { value: { path: '/rating' }, min: 4 } }, message: 'At least 4 stars required.' }],
    },
    { id: 'b', component: 'Button', variant: 'primary', child: 'bt', action: { event: { name: 'submit_primary' } } },
    { id: 'bt', component: 'Text', text: 'Submit' },
    { id: 'bad-modal', component: 'Modal', trigger: 'bad-img', content: 'tag' },
    { id: 'bad-img', component: 'Image', alt: 'Remote banner' },
    { id: 'bad-url', component: 'Button', label: 'External', action: { functionCall: { call: 'openUrl', args: { url: 'https://example.com' } } } },
  ],
};

const dagSurface = {
  version: '1.0',
  surfaceId: 'dag-dos-sc004',
  components: [
    { id: 'root', component: 'Column', children: Array(50).fill('n1') },
    { id: 'n1', component: 'Column', children: Array(50).fill('n2') },
    { id: 'n2', component: 'Column', children: Array(50).fill('n3') },
    { id: 'n3', component: 'Column', children: Array(50).fill('n4') },
    { id: 'n4', component: 'Column', children: Array(50).fill('n5') },
    { id: 'n5', component: 'Column', children: Array(50).fill('n6') },
    { id: 'n6', component: 'Column', children: Array(50).fill('n7') },
    { id: 'n7', component: 'Column', children: Array(50).fill('n8') },
    { id: 'n8', component: 'Divider', axis: 'horizontal' },
  ],
};

const sharedChildSurface = {
  version: '1.0',
  surfaceId: 'shared-divider-sc004',
  components: [
    { id: 'root', component: 'Column', children: ['div-shared', 'list-shared', 'tabs-shared', 'div-shared'] },
    { id: 'div-shared', component: 'Divider', axis: 'horizontal' },
    { id: 'item-shared', component: 'Text', text: 'Shared item' },
    { id: 'list-shared', component: 'List', children: ['item-shared', 'item-shared'] },
    {
      id: 'tabs-shared',
      component: 'Tabs',
      tabItems: [
        { title: 'First', child: 'item-shared' },
        { title: 'Second', child: 'item-shared' },
      ],
    },
  ],
};

export function run() {
  let excludedBlocked = false;
  try {
    createDefaultA2uiRendererRegistry({ components: { Image: () => null } });
  } catch {
    excludedBlocked = true;
  }
  const rendered = renderToStaticMarkup(React.createElement(A2uiSurface, {
    surface: validSurface,
    dataModel: { rating: 2 },
    registry: customRegistry,
    showValidation: true,
    fallback: React.createElement('p', { 'data-fallback': '1' }, 'fallback'),
  }));
  const fallbackHtml = renderToStaticMarkup(React.createElement(A2uiSurface, {
    surface: { version: '2.0', surfaceId: 'bad', components: [] },
    registry: customRegistry,
    fallback: React.createElement('p', { 'data-fallback': '1' }, 'fallback'),
  }));
  const dagStart = performance.now();
  const dagHtml = renderToStaticMarkup(React.createElement(A2uiSurface, {
    surface: dagSurface,
    registry: customRegistry,
    fallback: React.createElement('p', { 'data-fallback': '1' }, 'fallback'),
  }));
  const dagMs = performance.now() - dagStart;

  const consoleErrors = [];
  const origError = console.error;
  console.error = (...args) => {
    consoleErrors.push(args.map((a) => String(a)).join(' '));
  };
  let sharedHtml = '';
  try {
    sharedHtml = renderToStaticMarkup(React.createElement(A2uiSurface, {
      surface: sharedChildSurface,
      registry: customRegistry,
      fallback: React.createElement('p', { 'data-fallback': '1' }, 'fallback'),
    }));
  } finally {
    console.error = origError;
  }
  return {
    supportedCount: A2UI_SUPPORTED_COMPONENTS.length,
    excludedBlocked,
    rendered,
    fallbackHtml,
    dagHtml,
    dagMs,
    sharedHtml,
    consoleErrors,
  };
}
`, 'utf8');

    const built = await esbuild.build({
      entryPoints: [entry],
      outfile: outFile,
      bundle: true,
      format: 'cjs',
      platform: 'node',
      metafile: true,
      nodePaths: [path.join(TOOL_ROOT, 'node_modules')],
    });

    const bundledInputs = Object.keys(built.metafile.inputs);
    assert.equal(
      bundledInputs.some((file) => file.includes('needs-you') || file.includes('use-canvas-data')),
      false,
      `standalone A2uiSurface bundle must not pull in Inbox modules: ${bundledInputs.join(', ')}`,
    );

    const mod = createRequire(import.meta.url)(outFile);
    const result = mod.run();
    assert.equal(result.supportedCount, 15, 'default catalog supports all 15 safe A2UI v1.0 components');
    assert.equal(result.excludedBlocked, true, 'excluded offline-policy components cannot be registered');
    assert.match(result.rendered, /data-custom-rating="2"/);
    assert.match(result.rendered, /Stars=2/);
    assert.match(result.rendered, /At least 4 stars required\./);
    assert.match(result.rendered, /data-a2ui-degraded="true"/);
    assert.match(result.rendered, /Click/, 'markdown link label remains readable when links are disabled');
    assert.match(result.rendered, /https:\/\/example\.invalid/, 'bare URL text remains readable when links are disabled');
    assert.doesNotMatch(result.rendered, /<img\b|<video\b|<audio\b|<a\b/i, 'zero media or anchor elements rendered inside A2UI surface');
    const buttonMatches = [...result.rendered.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/gi)];
    assert.ok(buttonMatches.length >= 1, 'primary Button with Text child renders');
    assert.ok(buttonMatches.some((m) => m[1].includes('Submit')), 'primary Button renders Text child label');
    for (const match of buttonMatches) {
      assert.doesNotMatch(match[1], /<(?:div|p)\b/i, `button content must stay phrasing-only: ${match[0]}`);
    }
    assert.match(result.fallbackHtml, /data-fallback="1"/);
    assert.match(result.dagHtml, /data-fallback="1"/, 'depth-8 repeated-child DAG falls back cleanly');
    assert.ok(result.dagMs < 500, `depth-8 repeated-child DAG must fail fast in < 500ms (took ${result.dagMs.toFixed(2)}ms)`);
    assert.equal((result.sharedHtml.match(/<hr\b/g) ?? []).length, 2, 'shared Divider renders cleanly at both positions');
    assert.deepEqual(result.consoleErrors, [], 'reusing shared children produces zero React duplicate-key warnings');
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});
