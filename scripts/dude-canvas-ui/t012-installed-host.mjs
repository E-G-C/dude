// @ts-check
/**
 * Feature 062 T005 installed-host acceptance, retaining the 057 T012 proof.
 *
 * This is an explicitly invoked acceptance driver, not a recursively discovered
 * unit test. It installs the current release into owned fixtures, starts the
 * installed Copilot CLI over the documented SDK stdio transport, lets that CLI
 * discover and start the shipped Dude extension, and drives the returned Canvas
 * URL with an owned Edge/CDP process. On Windows the runtime process is the
 * installed launcher itself, so the extension host is its single executable,
 * as in the installed app.
 *
 * The loopback model is deterministic and contains no credentials. It chooses
 * only predeclared tools actually offered by the CLI. The selected Dude session
 * projection delegates staging/revision work to the exact installed Spec Lead;
 * those agents use offered skill/create/view/edit/shell tools, and Dude invokes/acknowledges the
 * shipped handoff. A separate disposable pack fixture drives Settings through
 * the pack action dialog: the installed extension's Compose preview, one click,
 * the install, and the automatic reread, with no agent turn, Needs you request,
 * or chat message. The model fixture itself performs no post-seed canonical write. The Git blank install is
 * pre-seeded, before its host starts, as a development install with a recorded
 * base release; its unsent first idea waits through one Settings > About visit
 * that the installed extension serves. The pack fixture keeps the builder's
 * release refs; like every fixture here that seeds a local catalog, it names its
 * own workspace as the bundle upstream, which a checkout's Reload also reads, so
 * no Reload contacts the public repository. This proves installed owner execution and waiter
 * correlation, not unscripted model reasoning or desktop-app rendering.
 *
 * A further disposable workspace drives 073 Add/import. The shipped route hands
 * one local skill file and one local directory (an agent with `.support/`
 * companions, and a skill with its companion) to the installed Dude, whose
 * scripted owner loads dude-bundle-import, previews with the unchanged importer,
 * publishes the literal permission, recognizes consent, rechecks the reviewed
 * basis, applies once, verifies, and acknowledges the separate import_result.
 * The browser only requests and consents, and the test writes nothing after
 * seeding. Show in Installed then follows each Applied result without Reload.
 * Phase B's Settings stay in the same journey: Available is unknown until the
 * one explicit Reload, and no catalog is acquired by anything else.
 *
 * A third disposable workspace drives 073 Phase B, a pack source. The browser
 * adds a local folder of packs (<name>/pack.md) through Settings > Packs >
 * Sources, shows its packs in Available, selects its source-qualified pack, and
 * installs it through the pack action dialog, whose preview names that folder
 * as a third-party source with no commit. The installed extension runs Compose
 * with exactly that saved folder, after one click. The test saves and installs
 * nothing after seeding, and contacts no network source. The recorded source, the installed
 * bytes, the Available rows of both same-named packs, the source facts, and the
 * installed-use removal blocker are then observed where they landed. Every
 * fixture's installed core modules, including the saved-sources parser and the
 * Compose, lint, and upgrade skills, are checked byte for byte against source.
 *
 * Feature 082 T004 runs first, in its own core-only release fixture, whose
 * default catalog is therefore the public GitHub upstream its manifest names at
 * `latest`. Through the installed extension's own pack route, a plain read must
 * acquire nothing, and one explicit Reload must return the complete catalog of
 * the current stable release within the 60-second acquisition window, without a
 * clone. This is the driver's only network case. Its oracle does not use the
 * product: Git's own protocol names the release, and this checkout's Git
 * objects name the packs at its commit. An unreachable network or GitHub, or a
 * spent anonymous GitHub API allowance, reports BLOCKED, never a pass.
 *
 * Feature 072 T003 ends the run with the Canvas bundle update, driven through the real loaded Dude
 * extension of the installed host. One ordinary tagged local upstream (a newer tag with a real change,
 * built from this workspace's bytes, with an added and a removed skill and a version bump) feeds one
 * disposable consumer per case, each on its own host whose model refuses every request. The first case
 * shows the session notice and About status of the real check, the one-dialog preview, a Cancel that
 * changes nothing, and one OK whose Applying then Checking come from the real boundary, with the old
 * extension, still loaded, replacing its own files on disk; the old server then refuses every
 * workspace-changing request, serves no replacement asset, and gives a reload the inert "Start a new
 * session" page; a new host session then reads the installed version as its running one. Three more
 * cases hold the update at its real boundaries: a read-only file the update must replace (Files
 * restored), a browser closed while the update is mid-flight (the update still finishes), and, on
 * Windows, a file another process holds open (Restoration unconfirmed, with its path). No case repeats
 * an update by itself or has an agent turn, and every process a case started is confirmed gone.
 */
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const WINDOWS = process.platform === 'win32';

/**
 * Darwin keeps the recorded CLI/runtime/browser defaults. Elsewhere these
 * artifacts must be named; desktop app SDK selection is independent below.
 * @param {string|undefined} configured @param {string} name @param {string} darwinDefault
 */
function installedArtifact(configured, name, darwinDefault) {
  if (configured !== undefined) return configured;
  if (process.platform === 'darwin') return darwinDefault;
  throw new Error(`${name} must name the installed artifact on ${process.platform}; `
    + 'only the macOS app install has recorded defaults.');
}

const CLI = installedArtifact(process.env.DUDE_COPILOT_CLI, 'DUDE_COPILOT_CLI', '/opt/homebrew/bin/copilot');
if (WINDOWS && /\.(?:bat|cmd)$/i.test(CLI)) {
  // Node spawns batch shims only through cmd.exe quoting; the exact launcher needs none.
  throw new Error(`DUDE_COPILOT_CLI must name the copilot.exe launcher on Windows, not ${CLI}`);
}
const CLI_RUNTIME = process.env.DUDE_COPILOT_RUNTIME
  ?? path.join(
    installedArtifact(
      process.env.COPILOT_CLI_RESOLVED_DIST_DIR,
      'DUDE_COPILOT_RUNTIME or COPILOT_CLI_RESOLVED_DIST_DIR',
      path.join(os.homedir(), 'Library/Caches/copilot/pkg/darwin-arm64/1.0.83-5'),
    ),
    'index.js',
  );
/**
 * The installed app runs its CLI launcher as the runtime process, and that CLI
 * starts extensions with its own executable, a single-executable application
 * rather than Node. Windows sessions run the same way. The launcher's own
 * COPILOT_CLI_DIST_DIR selection loads the CLI_RUNTIME package rather than
 * extracting another copy into each isolated profile, so only the host
 * executable differs from a Node-hosted runtime. macOS keeps its recorded
 * Node-hosted runtime; the launcher host is unverified there.
 */
const SESSION_RUNTIME = WINDOWS ? CLI : CLI_RUNTIME;
const CLI_DIST_DIR = path.dirname(CLI_RUNTIME);
const BROWSER = installedArtifact(
  process.env.DUDE_CANVAS_BROWSER,
  'DUDE_CANVAS_BROWSER',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
);
/** Windows PowerShell 5.1 ships with every supported Windows release. */
const WINDOWS_POWERSHELL = WINDOWS
  ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  : null;
/**
 * The installed CLI offers its platform shell tool: `bash` on POSIX hosts and
 * `powershell` on Windows. Scripted owner commands use that shell's quoting;
 * PowerShell needs its call operator to run a quoted executable path.
 */
const SHELL_TOOL = WINDOWS ? 'powershell' : 'bash';
const SHELL_INVOKE = WINDOWS ? '& ' : '';
/**
 * The installed Windows CLI `create` tool writes new files with CRLF whatever
 * the requested line endings, and `view` returns those bytes. Scripted owner
 * text uses that platform form, so exact-byte checks compare what it writes.
 * @param {string} text
 */
function ownerText(text) {
  return WINDOWS ? text.replace(/\r?\n/g, '\r\n') : text;
}
// The desktop app SDK supplies the real invocation AbortSignal required by
// dude_needs_you. The adjacent CLI SDK is not an interchangeable fallback.
const APP_SDK = process.platform === 'win32'
  ? path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData/Local'),
    'Programs/GitHub Copilot/copilot-sdk')
  : process.platform === 'darwin'
    ? '/Applications/GitHub Copilot.app/Contents/Resources/copilot-sdk'
    : null;
const SDK = process.env.DUDE_COPILOT_SDK ?? APP_SDK;
const RELEASE_DIR = process.env.DUDE_CANVAS_RELEASE_DIR
  ? path.resolve(process.env.DUDE_CANVAS_RELEASE_DIR) : null;
const ARTIFACTS = path.resolve(
  process.env.DUDE_CANVAS_ARTIFACTS_DIR
    ?? path.join(os.tmpdir(), 'dude-canvas-t012-installed-host'),
);
// Recursive mkdir returns the first directory it created (on Windows as a
// \\?\ namespaced path), not ARTIFACTS itself, so only ARTIFACTS is the parent.
fs.mkdirSync(ARTIFACTS, { recursive: true });
// Windows realpath can return a \\?\ path. Use the equivalent file-URL path
// spelling so shipped CLI main-entry guards see the same path as import.meta.
const RUN = fileURLToPath(pathToFileURL(fs.realpathSync(fs.mkdtempSync(path.join(ARTIFACTS, 'installed-host-')))));
/*
 * 085 App theme: an installed Canvas serves `/` with the one Canvas preference.
 * Each installed host here reads it from its own folder in this owned,
 * project-relative root, never the real user's. On Windows each host's HOME is
 * isolated besides, so the unset-variable fallback is owned too. The driver
 * removes the root when it exits.
 */
const PREFERENCE_HOME = fs.mkdtempSync(path.join(ROOT, '.dude-canvas-test-085-'));
process.on('exit', () => fs.rmSync(PREFERENCE_HOME, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }));
const DEADLINE = 30_000;
/** How long a Canvas close may take: its server waits for a browser to drop a connection it never used. */
const CANVAS_CLOSE_DEADLINE = 25_000;
const MAX_MODEL_BODY = 4 * 1024 * 1024;
const REVIEW_SLUG = 'dude-canvas-workspace-integration';
const REVIEW_ID = '062';
const IDEA_PATH = `.dude/ideas/${REVIEW_ID}-${REVIEW_SLUG}.md`;
const SPEC_PATH = `.dude/specs/${REVIEW_ID}-${REVIEW_SLUG}/spec.md`;
const DESIGN_ROOT = `.dude/specs/${REVIEW_ID}-${REVIEW_SLUG}/design`;
const MOCK_PATH = `${DESIGN_ROOT}/mock.html`;
const CSS_PATH = `${DESIGN_ROOT}/mock.css`;
/**
 * Fixed date written into the synthetic control fixture's log. It is fixture
 * content, not the time any source was read; `seedWorkspaceTaskFixtures`
 * records the actual source acquisition window separately.
 */
const SYNTHETIC_FIXTURE_DATE = '2026-09-28T16:17:39Z';
const WORKSPACE_052 = Object.freeze({
  ideaPath: '.dude/ideas/052-dude-canvas-ui.md',
  specPath: '.dude/specs/052-dude-canvas-ui/spec.md',
  tasksPath: '.dude/specs/052-dude-canvas-ui/tasks.md',
  selectedTaskKey: 'T013@052rel13',
  archivedTaskKey: 'T004@052send4',
});
const WORKSPACE_062 = Object.freeze({
  ideaPath: '.dude/ideas/062-dude-canvas-workspace-integration.md',
  specPath: '.dude/specs/062-dude-canvas-workspace-integration/spec.md',
  tasksPath: '.dude/specs/062-dude-canvas-workspace-integration/tasks.md',
  designPath: '.dude/specs/062-dude-canvas-workspace-integration/design/workspace-integration.html',
  taskKeys: Object.freeze([
    'T001@a062c1d4',
    'T002@b062d2e5',
    'T003@c062e3f6',
    'T004@d062f4a7',
    'T005@e062a5b8',
  ]),
  selectedTaskKey: 'T005@e062a5b8',
});
const TASK_CONTROL = Object.freeze({
  ideaPath: '.dude/ideas/063-installed-task-controls.md',
  specPath: '.dude/specs/063-installed-task-controls/spec.md',
  tasksPath: '.dude/specs/063-installed-task-controls/tasks.md',
  readyTaskKey: 'T001@c012c001',
  waitingTaskKey: 'T002@c012c002',
  blockedTaskKey: 'T003@c012c003',
});
const PACK_NAME = 'installed-roundtrip';
const PACK_MANIFEST_PATH = `packs/${PACK_NAME}/pack.md`;
const PACK_SOURCE_PATH =
  `packs/${PACK_NAME}/instructions/dude-pack-${PACK_NAME}-owner.instructions.md`;
const PACK_DESTINATION =
  `.github/instructions/dude-pack-${PACK_NAME}-owner.instructions.md`;
const PACK_WORK_IDEA_PATH = '.dude/ideas/002-installed-pack-host.md';
const PACK_WORK_SPEC_PATH = '.dude/specs/002-installed-pack-host/spec.md';
const PACK_WORK_TASK_KEY = 'T001@c012ab01';
const PROFILE_PATH = '.dude/metadata/profile.md';
/** The project's saved pack sources: the one file the Sources route writes. */
const SOURCES_PATH = '.dude/metadata/pack-sources.md';
/** The second pack of the Phase B folder, which the default library does not have. */
const SOURCE_EXTRA_PACK = 'team-extras';
const BASE_RELEASE_PATH = '.dude/metadata/development-base-release.md';
const INSTALLED_SOURCE_REPO = 'https://github.com/E-G-C/dude';
/** @param {string} version @param {string} channel */
const installedAboutRows = (version, channel) => [
  ['Dude version', version],
  ['Author', 'Enrique Gonzalez'],
  ['Repository', 'https://github.com/E-G-C/dude'],
  ['Update channel', channel],
];
/**
 * The two installed records About is observed with. The release case is the
 * builder's own release metadata, which carries no base record; the pack
 * fixture that observes it names its own workspace as the upstream
 * (`seedLocalUpstream`). The development case is pre-seeded before its host
 * starts, as a confirmed `main` upgrade leaves it. 072 names the channel row
 * "Update channel" and shows the recorded version in the footer, in place of
 * "Read only", so each case carries the footer it must show.
 */
const RELEASE_ABOUT = Object.freeze({
  label: 'release',
  recorded: { installedRef: 'v0.0.0-t012', sourceRef: 'latest', sourceRepo: INSTALLED_SOURCE_REPO, baseRecord: null },
  baseRelease: null,
  rows: installedAboutRows('Recorded ref (v0.0.0-t012)', 'Latest release'),
  footer: 'About · Recorded ref (v0.0.0-t012)',
});
const DEVELOPMENT_ABOUT = Object.freeze({
  label: 'development',
  recorded: {
    installedRef: 'main',
    sourceRef: 'main',
    sourceRepo: INSTALLED_SOURCE_REPO,
    baseRecord: { source_repo: INSTALLED_SOURCE_REPO, base_release: 'v1.3.0' },
  },
  baseRelease: 'v1.3.0',
  rows: installedAboutRows('Development (main), based on v1.3.0', 'Development (main)'),
  footer: 'About · Development (main), based on v1.3.0',
});
const SOURCE_CSS_SHA256 = '82dfa8bace208d3428f36e69d2502cac29b9b62ca22964d6daf7a938b462db05';
const SOURCE_APP_SHA256 = 'a38e48221e7e5e971e03976e9fd3c8a1da65353600a520e68197593fe061e611';
const TASKS_PATH = path.posix.join(path.posix.dirname(SPEC_PATH), 'tasks.md');
const DONE_IDEA_PATH = '.dude/ideas/052-dude-canvas-ui.md';
const DONE_SPEC_PATH = '.dude/specs/052-dude-canvas-ui/spec.md';
const MIXED_IDEA_PATH = '.dude/ideas/061-installed-controlled-tasks.md';
const MIXED_SPEC_PATH = '.dude/specs/061-installed-controlled-tasks/spec.md';
const SOURCE_LEGAL_SHA256 = 'e549bc9be0755020be9ffc9affab1d615984114cd96a37c6641e02313777f535';
const SOURCE_PELE_SHA256 = '3268259381cc8cc8aae50d3b2e73e781210b5c9c020733c4f99c970f1e395aa9';
/**
 * The Review gesture behavior lives in these static modules, not in the bundled
 * frontend, so the frontend hash alone cannot show which engine an installed
 * run used. They are pinned here and re-checked against the bytes the installed
 * Canvas server actually serves.
 */
const SOURCE_REVIEW_MODULES = Object.freeze({
  'ui/review/engine.mjs': '4eed632b7def0e5ab141d318ddbb7ad1e04bd42b97eebc27485f5177bc66deb0',
  'ui/review/geometry.mjs': '47825d1da6b40336538d83c1c345f87f5fc245d0d9bc1d8c69e379c9cb86e5a3',
  'ui/review/styles.css': '0a24004bf80cc152ff9e8babc882a9f655db24aaa0587187bd35b9a4c6f74809',
});
const APPROVED_HASHES = Object.freeze({
  '.dude/specs/052-dude-canvas-ui/design/fluent-desktop-workspace.html':
    'd491b002154088f4cc6cac4773a6745ac2f9a02b5f78b5a593c3c88335169d70',
  [WORKSPACE_062.designPath]:
    '1508fe1efaf6a5228784dee8c140a569927bf27eb1dfc9244679b6ae80ec2962',
  '.dude/specs/057-dude-canvas-needs-you/design/needs-you-workspace.html':
    '6cd15f3e695e9129356f70f6b55e0ad7b7e12023b6a2926da4dec29dced5d5ee',
  '.dude/specs/057-dude-canvas-needs-you/design/needs-you-workspace.jsx':
    '0299120a73a03663935fc7dbe59dfdf1677df2bfea7d66792cec0060e58043a0',
  '.dude/specs/057-dude-canvas-needs-you/design/assets/workspace-snapshots.js':
    'b426d55f2bafe52ade76dd501a72bec075a19decaa08c3848bb9d91c8c0e48ea',
  '.dude/specs/057-dude-canvas-needs-you/design/assets/overview-snapshots.js':
    '967d5283282424263e3c40d4deb864e699f00aa7bd69b21b5d0d81448def71c2',
  '.dude/specs/057-dude-canvas-needs-you/design/assets/needs-you-workspace.js':
    'c4af6948b7b08c29430eea4e9dac4804e1ece432a467fd330f235084e0829bfd',
  '.dude/specs/057-dude-canvas-needs-you/design/assets/needs-you-workspace.js.LEGAL.txt':
    '38a227b01622013560f87b78b61c5ad917bc0408073e9c39d7443bbf5f76cc16',
});

const { buildRelease, listCoreOutputs, parseManifestDocument } =
  await import(pathToFileURL(path.join(ROOT, 'scripts/build-release.mjs')));
const { pickLatestReleaseTag } = await import(pathToFileURL(path.join(
  ROOT,
  'src/skills/dude-engine/lib/release-channel.mjs',
)));
const { parseTasks } = await import(pathToFileURL(path.join(
  ROOT,
  'src/skills/dude-engine/lib/tasks.mjs',
)));
const { parseDevelopmentBaseRelease, renderDevelopmentBaseRelease } = await import(pathToFileURL(path.join(
  ROOT,
  'src/skills/dude-engine/lib/development-base-release.mjs',
)));
let CopilotClient, RuntimeConnection;
const { decodePng } = await import(pathToFileURL(path.join(
  ROOT,
  'src/extensions/dude/lib/review/png.mjs',
)));
const { parseVisibleTasks } = await import(pathToFileURL(path.join(
  ROOT, 'src/skills/dude-engine/lib/tasks.mjs',
)));

/** @param {string|Buffer} value */
function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

/** @param {string|Buffer} value */
function revision(value) {
  return `sha256:${sha256(value)}`;
}

/** @param {unknown} error */
function safeError(error) {
  return String(error instanceof Error ? error.stack ?? error.message : error).slice(0, 8_000);
}

/** @param {string} relative */
function sourceBytes(relative) {
  return fs.readFileSync(path.join(ROOT, ...relative.split('/')));
}

/** Streaming SHA-256 of a file, so a large installed executable is never held in memory. @param {string} file */
function hashFile(file) {
  const hash = createHash('sha256');
  const descriptor = fs.openSync(file, 'r');
  try {
    const buffer = Buffer.allocUnsafe(1024 * 1024);
    for (let read = fs.readSync(descriptor, buffer, 0, buffer.length, null); read > 0;
      read = fs.readSync(descriptor, buffer, 0, buffer.length, null)) {
      hash.update(buffer.subarray(0, read));
    }
  } finally {
    fs.closeSync(descriptor);
  }
  return hash.digest('hex');
}

/** Every regular file below a root, by relative path with its SHA-256. @param {string} root */
function workspaceFiles(root) {
  /** @type {Record<string,string>} */
  const files = {};
  const visit = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(absolute);
      else if (entry.isFile()) files[path.relative(root, absolute).split(path.sep).join('/')] = hashFile(absolute);
    }
  };
  visit(root);
  return files;
}

/** @param {string} root @param {string} relative @param {string|Buffer} value */
function write(root, relative, value) {
  const absolute = path.join(root, ...relative.split('/'));
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, value);
}

const WORKSPACE_SOURCE_PATHS = Object.freeze([
  WORKSPACE_052.ideaPath,
  WORKSPACE_052.specPath,
  WORKSPACE_052.tasksPath,
  WORKSPACE_062.ideaPath,
  WORKSPACE_062.specPath,
  WORKSPACE_062.tasksPath,
  WORKSPACE_062.designPath,
]);

function workspaceSourceHashes() {
  return Object.fromEntries(WORKSPACE_SOURCE_PATHS.map((relative) => [
    relative,
    { bytes: sourceBytes(relative).length, sha256: sha256(sourceBytes(relative)) },
  ]));
}

/**
 * Change only canonical task glyphs in a frozen disposable copy. Parser line
 * offsets identify the exact headers; the board and execution history stay
 * byte-identical and remain non-authoritative input.
 * @param {Buffer} sourceBytesValue
 * @param {string} sourcePath
 */
function plannedTaskSnapshot(sourceBytesValue, sourcePath) {
  const sourceText = sourceBytesValue.toString('utf8');
  const parsed = parseTasks(sourceText, { path: sourcePath });
  assert.equal(parsed.boardIssue, null, `${sourcePath} has a valid generated board`);
  assert.deepEqual(parsed.warnings, [], `${sourcePath} has canonical task syntax`);
  const replacements = parsed.tasks.map((task) => {
    const line = parsed.lineMeta[task.headerLine];
    const text = sourceText.slice(line.startOffset, line.contentEndOffset);
    const token = `[${task.glyph}]`;
    const tokenOffset = text.indexOf(token);
    assert.ok(tokenOffset >= 2, `canonical glyph found for ${task.id}`);
    assert.equal(text.startsWith(`- [${task.glyph}] ${task.id} `), true,
      `canonical header found for ${task.id}`);
    return {
      taskKey: task.id,
      sourceState: task.state,
      offset: line.startOffset + tokenOffset + 1,
    };
  }).sort((a, b) => a.offset - b.offset);
  let cursor = 0;
  const parts = [];
  for (const replacement of replacements) {
    parts.push(sourceText.slice(cursor, replacement.offset), ' ');
    cursor = replacement.offset + 1;
  }
  parts.push(sourceText.slice(cursor));
  const snapshot = Buffer.from(parts.join(''));
  assert.equal(snapshot.length, sourceBytesValue.length,
    'planned-state projection changes one ASCII glyph byte per canonical task');
  const planned = parseTasks(snapshot.toString('utf8'), { path: sourcePath });
  assert.deepEqual(planned.warnings, []);
  assert.deepEqual(planned.tasks.map((task) => task.id), parsed.tasks.map((task) => task.id));
  assert.ok(planned.tasks.every((task) => task.state === 'todo'));
  return {
    snapshot,
    source: parsed,
    planned,
    replacements,
  };
}

/**
 * Return the same full-unit boundary used by the file-backed projection for
 * these canonical fixtures: the task header through the next phase/task or
 * execution history.
 * @param {ReturnType<typeof parseTasks>} parsed
 * @param {string} taskKey
 */
function taskUnit(parsed, taskKey) {
  const task = parsed.byId.get(taskKey);
  assert.ok(task, `fixture contains ${taskKey}`);
  const start = parsed.lineMeta[task.headerLine].startOffset;
  const activeEnd = parsed.history?.startOffset ?? parsed.source.length;
  let end = activeEnd;
  const nextTaskLine = parsed.tasks
    .filter((candidate) => candidate.headerLine > task.headerLine)
    .map((candidate) => candidate.headerLine)
    .sort((a, b) => a - b)[0] ?? Number.POSITIVE_INFINITY;
  for (let line = task.headerLine + 1; line < parsed.lineMeta.length; line += 1) {
    if (line === nextTaskLine || /^#{2,3}\s+/.test(parsed.lines[line])) {
      end = parsed.lineMeta[line].startOffset;
      break;
    }
  }
  return parsed.source.slice(start, end);
}

/**
 * Source-backed snapshots live only in this owned release fixture. 062 keeps
 * its five canonical bodies but projects every canonical glyph to planned;
 * 052 is copied byte-for-byte so its current Done cases and archived exclusion
 * remain real source behavior. The snapshot is read from the current source on
 * every run, so it records when that read started and finished.
 * @param {string} root
 */
function seedWorkspaceTaskFixtures(root) {
  const acquisitionStartedAt = new Date().toISOString();
  const source062Tasks = sourceBytes(WORKSPACE_062.tasksPath);
  const frozen062 = plannedTaskSnapshot(source062Tasks, WORKSPACE_062.tasksPath);
  assert.deepEqual(frozen062.planned.tasks.map((task) => task.id), WORKSPACE_062.taskKeys);
  assert.deepEqual(frozen062.planned.tasks.map((task) => task.state), Array(5).fill('todo'));

  const source052Tasks = sourceBytes(WORKSPACE_052.tasksPath);
  const parsed052 = parseTasks(source052Tasks.toString('utf8'), { path: WORKSPACE_052.tasksPath });
  assert.equal(parsed052.boardIssue, null);
  assert.deepEqual(parsed052.warnings, []);
  assert.equal(parsed052.tasks.length, 13);
  assert.ok(parsed052.tasks.every((task) => task.state === 'done'));
  assert.ok(source052Tasks.includes(Buffer.from(WORKSPACE_052.archivedTaskKey)),
    'the source retains the archived 052 task record');
  assert.equal(parsed052.byId.has(WORKSPACE_052.archivedTaskKey), false,
    'the archived 052 task is not a canonical visible unit');

  for (const relative of [
    WORKSPACE_052.ideaPath,
    WORKSPACE_052.specPath,
    WORKSPACE_052.tasksPath,
    WORKSPACE_062.ideaPath,
    WORKSPACE_062.specPath,
    WORKSPACE_062.designPath,
  ]) {
    // The Review now shares 062's scope. Keep its synthetic spec's exact
    // preview_path binding instead of replacing it with the source preview.
    if (relative !== SPEC_PATH) write(root, relative, sourceBytes(relative));
  }
  write(root, WORKSPACE_062.tasksPath, frozen062.snapshot);

  const controlTasks = [
    '# Tasks',
    '',
    '## Phase 1: Controlled installed distinctions',
    `- [ ] ${TASK_CONTROL.readyTaskKey} Controlled ready task`,
    '',
    'Source-backed control: recorded dependencies are satisfied.',
    '',
    'Acceptance: readiness remains recorded data and grants no execution authority.',
    '',
    `- [ ] ${TASK_CONTROL.waitingTaskKey} Controlled dependency-waiting task`,
    `    deps: ${TASK_CONTROL.readyTaskKey}`,
    '',
    'Source-backed control: this task waits on its recorded dependency.',
    '',
    'Acceptance: dependency waiting stays distinct from an explicit blocker.',
    '',
    `- [!] ${TASK_CONTROL.blockedTaskKey} Controlled explicitly blocked task`,
    `    blocked-by: external-dependency: controlled installed blocker`,
    '',
    'Source-backed control: the explicit blocker is literal fixture data.',
    '',
    'Acceptance: the blocker reason is shown without a live-agent claim.',
    '',
  ].join('\n');
  write(root, TASK_CONTROL.ideaPath, [
    '---',
    'title: Installed task coverage controls',
    'slug: installed-task-controls',
    'status: defined',
    `spec_path: ${TASK_CONTROL.specPath}`,
    '---',
    '',
    '## Idea',
    '',
    'Controlled source-backed distinctions for installed read-only acceptance.',
    '',
    '## Coordinator Log',
    '',
    `- ${SYNTHETIC_FIXTURE_DATE} - Synthetic installed task-coverage fixture created.`,
    '',
  ].join('\n'));
  write(root, TASK_CONTROL.specPath, [
    '---',
    'title: Installed task coverage controls',
    '---',
    '',
    '# Installed Task Coverage Controls',
    '',
    'This frozen fixture is controlled test data, not live project work.',
    '',
  ].join('\n'));
  write(root, TASK_CONTROL.tasksPath, controlTasks);
  const parsedControl = parseTasks(controlTasks, { path: TASK_CONTROL.tasksPath });
  assert.deepEqual(parsedControl.warnings, []);
  const approvedDesignRevision = revision(sourceBytes(WORKSPACE_062.designPath));
  const sourceAcquisition = {
    startedAt: acquisitionStartedAt,
    completedAt: new Date().toISOString(),
  };

  return {
    kind: 'frozen-disposable-source-snapshot',
    sourceAcquisition,
    syntheticFixtureDate: SYNTHETIC_FIXTURE_DATE,
    sourceRoot: ROOT,
    fixtureRoot: root,
    records: {
      '062': {
        ideaPath: WORKSPACE_062.ideaPath,
        specPath: WORKSPACE_062.specPath,
        tasksPath: WORKSPACE_062.tasksPath,
        designPath: WORKSPACE_062.designPath,
        sourceTasksRevision: revision(source062Tasks),
        fixtureTasksRevision: revision(frozen062.snapshot),
        approvedDesignRevision,
        canonicalTaskKeys: frozen062.planned.tasks.map((task) => task.id),
        sourceStates: frozen062.replacements.map(({ taskKey, sourceState }) => ({ taskKey, sourceState })),
        fixtureStates: frozen062.planned.tasks.map((task) => ({ taskKey: task.id, state: task.state })),
        changedOffsets: frozen062.replacements.map(({ taskKey, offset }) => ({ taskKey, offset })),
        selectedTaskInstruction: taskUnit(frozen062.planned, WORKSPACE_062.selectedTaskKey),
      },
      '052': {
        ideaPath: WORKSPACE_052.ideaPath,
        specPath: WORKSPACE_052.specPath,
        tasksPath: WORKSPACE_052.tasksPath,
        sourceTasksRevision: revision(source052Tasks),
        fixtureTasksRevision: revision(source052Tasks),
        canonicalTaskKeys: parsed052.tasks.map((task) => task.id),
        fixtureStates: parsed052.tasks.map((task) => ({ taskKey: task.id, state: task.state })),
        archivedTask: {
          taskKey: WORKSPACE_052.archivedTaskKey,
          retainedInSource: true,
          canonical: false,
        },
        selectedTaskInstruction: taskUnit(parsed052, WORKSPACE_052.selectedTaskKey),
      },
      controlled: {
        ideaPath: TASK_CONTROL.ideaPath,
        specPath: TASK_CONTROL.specPath,
        tasksPath: TASK_CONTROL.tasksPath,
        fixtureTasksRevision: revision(controlTasks),
        canonicalTaskKeys: parsedControl.tasks.map((task) => task.id),
        fixtureStates: parsedControl.tasks.map((task) => ({ taskKey: task.id, state: task.state })),
        instructions: Object.fromEntries(parsedControl.tasks.map((task) => [
          task.id,
          taskUnit(parsedControl, task.id),
        ])),
      },
    },
  };
}

/**
 * @param {string} executable
 * @param {string[]} args
 * @param {import('node:child_process').SpawnSyncOptionsWithStringEncoding} [options]
 */
function command(executable, args, options = {}) {
  const result = spawnSync(executable, args, {
    encoding: 'utf8',
    timeout: 30_000,
    maxBuffer: 2 * 1024 * 1024,
    ...options,
  });
  return {
    exitCode: result.status,
    signal: result.signal,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    error: result.error ? safeError(result.error) : null,
  };
}

/** @param {string} script @param {NodeJS.ProcessEnv} [env] */
function windowsPowerShell(script, env = process.env) {
  assert.ok(WINDOWS_POWERSHELL, 'Windows PowerShell probes run only on Windows');
  return command(WINDOWS_POWERSHELL, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], {
    env,
    windowsHide: true,
  });
}

/** Bounded native queries only; no profile, inherited script, or GUI attachment.
 * @param {string} script
 */
function windowsQuery(script) {
  assert.ok(WINDOWS_POWERSHELL, 'Windows queries run only on Windows');
  return command(WINDOWS_POWERSHELL, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', `$ErrorActionPreference='Stop'; ${script}`], {
    timeout: 10_000,
    windowsHide: true,
  });
}

/** @param {number} pid */
function processRow(pid) {
  assert.ok(Number.isSafeInteger(pid) && pid > 0, 'process evidence requires an exact PID');
  if (WINDOWS) {
    const result = windowsQuery(
      `$p=Get-CimInstance Win32_Process -Filter 'ProcessId = ${pid}'; `
      + 'if ($p) { [ordered]@{pid=[int]$p.ProcessId;ppid=[int]$p.ParentProcessId;'
      + "executable=$p.ExecutablePath;started=$p.CreationDate.ToUniversalTime().ToString('o')} "
      + '| ConvertTo-Json -Compress }',
    );
    assert.ok(result.exitCode === 0 && !result.error, `Windows process evidence unavailable: ${result.error ?? result.stderr}`);
    return result.stdout.trim() ? JSON.parse(result.stdout) : null;
  }
  const result = command('/bin/ps', ['-p', String(pid), '-o', 'pid=,ppid=,comm=']);
  assert.ok(result.exitCode === 0 || result.exitCode === 1,
    `process evidence unavailable: ${result.error ?? result.stderr}`);
  const match = result.stdout.trim().match(/^(\d+)\s+(\d+)\s+(.+)$/);
  return match ? { pid: Number(match[1]), ppid: Number(match[2]), executable: match[3] } : null;
}

/** @param {string} file */
async function fileIdentity(file) {
  const hash = createHash('sha256');
  for await (const bytes of fs.createReadStream(file)) hash.update(bytes);
  return { path: fs.realpathSync(file), bytes: fs.statSync(file).size, sha256: hash.digest('hex') };
}

/** @template T @param {string} label @param {()=>Promise<T>|T} operation @param {number} [ms] */
async function bounded(label, operation, ms = DEADLINE) {
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(operation),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label}: timeout after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** @template T @param {()=>Promise<T>|T} probe @param {string} label @param {number} [ms] */
async function until(probe, label, ms = DEADLINE) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try {
      const value = await probe();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    await delay(50);
  }
  throw new Error(`${label}: timeout after ${ms}ms${last ? ` (${safeError(last)})` : ''}`);
}

/** @param {string} label @param {Record<string,unknown>} details */
function note(label, details = {}) {
  const row = { at: new Date().toISOString(), label, ...details };
  fs.appendFileSync(path.join(RUN, 'events.jsonl'), `${JSON.stringify(row)}\n`);
  process.stdout.write(`${JSON.stringify(row)}\n`);
}

/** @param {unknown} content */
function contentText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((part) => {
    if (typeof part === 'string') return part;
    if (!part || typeof part !== 'object') return '';
    if (typeof part.text === 'string') return part.text;
    if (typeof part.content === 'string') return part.content;
    return '';
  }).filter(Boolean).join('\n');
}

/** @param {any} body @param {string} toolCallId */
function toolMessage(body, toolCallId) {
  const message = [...(body.messages ?? [])].reverse().find(
    (entry) => entry?.role === 'tool' && entry.tool_call_id === toolCallId,
  );
  assert.ok(message, `missing tool result for ${toolCallId}`);
  return message;
}

/** @param {any} body @param {string} toolCallId */
function toolMessageText(body, toolCallId) {
  return contentText(toolMessage(body, toolCallId).content);
}

/**
 * Separate a shell tool result's command output from the installed CLI's
 * closing status line, such as `<shellId: 1 completed with exit code 0>`.
 * @param {string} text
 */
function shellToolOutput(text) {
  const status = /\r?\n<[^<>\r\n]* exit code (-?\d+)>\s*$/.exec(text);
  return {
    stdout: status ? text.slice(0, status.index) : text,
    exitCode: status ? Number(status[1]) : null,
  };
}

/** @param {any} body @param {string} toolCallId */
function toolDetails(body, toolCallId) {
  const message = toolMessage(body, toolCallId);
  const candidates = [];
  if (typeof message.content === 'string') candidates.push(message.content);
  else if (Array.isArray(message.content)) {
    for (const part of message.content) {
      if (typeof part === 'string') candidates.push(part);
      else if (typeof part?.text === 'string') candidates.push(part.text);
      else if (typeof part?.content === 'string') candidates.push(part.content);
    }
  }
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      // Non-JSON model content is not the typed tool result.
    }
  }
  throw new Error(`tool result ${toolCallId} has no JSON text payload`);
}

/** @param {any} body */
function isSpecLeadTurn(body) {
  return (body.messages ?? []).some((message) => (
    message?.role === 'system' && /You are (?:\*\*)?the Spec Lead\b/i.test(contentText(message.content))
  ));
}

/**
 * @param {any} body
 * @param {string} name
 * @param {string[]} required
 */
function requireToolSchema(body, name, required) {
  const tool = (body.tools ?? []).find((entry) => entry?.function?.name === name);
  assert.ok(tool, `actual CLI tool ${name} is not offered`);
  assert.deepEqual(
    [...(tool.function.parameters?.required ?? [])].sort(),
    [...required].sort(),
    `${name} required argument schema drift`,
  );
  return tool.function.name;
}

/** One literal word in the installed CLI's platform shell. @param {string} value */
function shellArg(value) {
  return WINDOWS
    ? `'${value.replaceAll("'", "''")}'`
    : `'${value.replaceAll("'", "'\\''")}'`;
}

/** @param {string[]} words literal or already quoted words, executable first */
function shellCommand(words) {
  return `${SHELL_INVOKE}${words.join(' ')}`;
}

/** @param {ReturnType<typeof captureFixture>} fixture @param {string} root */
function publisherCommand(fixture, root) {
  return shellCommand([
    shellArg(process.execPath), shellArg(fixture.publisher),
    '--root', shellArg(root), '--slug', shellArg(fixture.slug),
    '--stage', shellArg(fixture.stagePath),
  ]);
}

/** @param {unknown} value @param {Set<unknown>} [seen] @returns {Buffer[]} */
function pngsInModelRequest(value, seen = new Set()) {
  if (typeof value === 'string') {
    const match = /^data:image\/png;base64,([A-Za-z0-9+/=\r\n]+)$/.exec(value);
    return match ? [Buffer.from(match[1].replace(/\s/g, ''), 'base64')] : [];
  }
  if (!value || typeof value !== 'object' || seen.has(value)) return [];
  seen.add(value);
  const result = [];
  for (const child of Array.isArray(value) ? value : Object.values(value)) {
    result.push(...pngsInModelRequest(child, seen));
  }
  return result;
}

/** @param {ReturnType<typeof decodePng>} decoded @param {number} x @param {number} y */
function rgbaAt(decoded, x, y) {
  const px = Math.max(0, Math.min(decoded.width - 1, Math.round(x)));
  const py = Math.max(0, Math.min(decoded.height - 1, Math.round(y)));
  return [...decoded.pixels.subarray((py * decoded.width + px) * 4, (py * decoded.width + px) * 4 + 4)];
}

/**
 * @param {ReturnType<typeof decodePng>} decoded
 * @param {number} x
 * @param {number} y
 * @param {number[]} expected
 * @param {number} [radius]
 * @param {number} [tolerance]
 */
function hasColorNear(decoded, x, y, expected, radius = 8, tolerance = 45) {
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const actual = rgbaAt(decoded, x + dx, y + dy);
      if (actual.slice(0, 3).every(
        (channel, index) => Math.abs(channel - expected[index]) <= tolerance,
      )) return true;
    }
  }
  return false;
}

/** @param {any} body */
function offeredDudeTool(body) {
  const names = (body.tools ?? []).map((entry) => entry?.function?.name).filter(Boolean);
  const name = names.find((entry) => entry === 'dude_needs_you' || entry.endsWith('-dude_needs_you'));
  assert.ok(name, `installed dude_needs_you was not offered (${names.join(', ')})`);
  return { name, offered: names };
}

/** @param {string} label @param {any} body */
function recordToolSchemas(label, body) {
  const target = path.join(RUN, `${label}-tool-schemas.json`);
  if (fs.existsSync(target)) return;
  fs.writeFileSync(target, `${JSON.stringify((body.tools ?? []).map((entry) => ({
    name: entry?.function?.name ?? null,
    description: entry?.function?.description ?? null,
    parameters: entry?.function?.parameters ?? null,
  })), null, 2)}\n`);
}

/** @param {string} id @param {string} name @param {unknown} args */
function toolCall(id, name, args) {
  return {
    role: 'assistant',
    content: null,
    tool_calls: [{
      id,
      type: 'function',
      function: { name, arguments: JSON.stringify(args) },
    }],
  };
}

/** @param {http.ServerResponse} res @param {any} body @param {any} message @param {string} finishReason */
function answerModel(res, body, message, finishReason) {
  const base = {
    id: `chatcmpl-t012-${randomUUID()}`,
    created: 1788868800,
    model: body.model,
  };
  if (body.stream) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const delta = { ...message };
    if (delta.tool_calls) {
      delta.tool_calls = delta.tool_calls.map((entry, index) => ({ index, ...entry }));
    }
    for (const chunk of [
      {
        ...base,
        object: 'chat.completion.chunk',
        choices: [{ index: 0, delta, finish_reason: null }],
      },
      {
        ...base,
        object: 'chat.completion.chunk',
        choices: [{ index: 0, delta: {}, finish_reason: finishReason }],
        usage: { prompt_tokens: 200, completion_tokens: 50, total_tokens: 250 },
      },
    ]) {
      res.write(`data: ${JSON.stringify(chunk)}\n\n`);
    }
    res.end('data: [DONE]\n\n');
    return;
  }
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({
    ...base,
    object: 'chat.completion',
    choices: [{ index: 0, message, finish_reason: finishReason }],
    usage: { prompt_tokens: 200, completion_tokens: 50, total_tokens: 250 },
  }));
}

/** @param {'A'|'B'|'C'} version */
function renderMock(version) {
  const label = `Revision ${version} review target.`;
  const html = [
    '<!doctype html><html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width">',
    `<title>T012 installed revision ${version}</title>`,
    '<link rel="stylesheet" href="mock.css"></head><body>',
    `<header id="sticky">Installed canonical mock ${version}</header>`,
    '<main>',
    `<h1>Successive installed Review revision ${version}</h1>`,
    `<section id="target"><strong>${label}</strong>`,
    '<p>Annotate this exact source through the shipped Canvas.</p></section>',
    '<div class="spacer" aria-hidden="true"></div>',
    '<p id="lower">Scrolled source evidence remains bound to this revision.</p>',
    '</main></body></html>',
  ].join('');
  return Buffer.from(html);
}

/**
 * Fixture setup only. Post-seed owner changes must use offered CLI tools.
 * @param {string} root
 * @param {'A'|'B'|'C'} version
 */
function seedMock(root, version) {
  const bytes = renderMock(version);
  write(root, MOCK_PATH, bytes);
  return bytes;
}

/** @param {string} root */
function preview(root) {
  return {
    artifact: {
      path: MOCK_PATH,
      revision: revision(fs.readFileSync(path.join(root, ...MOCK_PATH.split('/')))),
    },
    assets: [{
      path: CSS_PATH,
      revision: revision(fs.readFileSync(path.join(root, ...CSS_PATH.split('/')))),
    }],
  };
}

/** @param {string} root */
function source(root) {
  return {
    kind: 'file',
    path: SPEC_PATH,
    revision: revision(fs.readFileSync(path.join(root, ...SPEC_PATH.split('/')))),
  };
}

/** @param {string} root */
function createReviewOwner(root) {
  write(root, IDEA_PATH, [
    '---',
    'title: Dude Canvas Workspace Integration (installed fixture)',
    `slug: ${REVIEW_SLUG}`,
    'status: defined',
    `spec_path: ${SPEC_PATH}`,
    '---',
    '',
    '## Idea',
    '',
    'Exercise two installed report/image revision loops and explicit current approval.',
    '',
    '## Coordinator Log',
    '',
    '- 2026-09-08 12:00:00 UTC - Synthetic installed-host fixture owner created.',
    '',
  ].join('\n'));
  write(root, SPEC_PATH, [
    '---',
    'title: T012 installed review fixture',
    `preview_path: ${MOCK_PATH}`,
    '---',
    '',
    '# Installed Review Fixture',
    '',
    'Canonical synthetic target for isolated host acceptance.',
    '',
  ].join('\n'));
  write(root, path.posix.join(path.posix.dirname(SPEC_PATH), 'tasks.md'), [
    `<!-- audit log: ${IDEA_PATH}#coordinator-log -->`,
    '# Tasks',
    '',
    '- [x] T001@t012host Exact fixture is ready for installed Review.',
    '',
  ].join('\n'));
  write(root, CSS_PATH, [
    'html,body{margin:0;background:#f7fbff;color:#102a43;font:16px/1.5 system-ui,sans-serif}',
    'body{min-height:1400px}',
    '#sticky{position:sticky;top:0;z-index:2;padding:18px 28px;background:#163a5f;color:#fff}',
    'main{min-height:100vh;padding:32px;box-sizing:border-box}',
    '#target{width:min(520px,70%);padding:24px;border:3px solid #0f6cbd;border-radius:12px;background:#fff}',
    '.spacer{height:560px}',
    '#lower{padding:18px;background:#d9eaf7}',
    '@media(prefers-color-scheme:dark){html,body{background:#081b2b;color:#f5f9fc}#target{background:#173f5f;border-color:#77b7e5}#lower{background:#102a43}}',
    '',
  ].join('\n'));
  return seedMock(root, 'A');
}

/**
 * Expected raw units use the canonical parser's membership/visibility offsets,
 * never a second task-header parser. This oracle compares actual HTTP and DOM
 * output with the complete fixture bytes, including paragraphs after blanks.
 * @param {Buffer} bytes
 */
function fixtureTaskUnits(bytes) {
  const scan = parseVisibleTasks(bytes, { state: 'installed acceptance fixture' });
  assert.deepEqual(scan.parsed.warnings, []);
  const starts = new Set(scan.parsed.tasks.map((task) => scan.lines[task.headerLine].start));
  const headings = scan.lines.filter((line, index) => (
    /^#{2,3}\s+\S/.test(line.text)
    && !(scan.parsed.board && index >= scan.parsed.board.startLine && index <= scan.parsed.board.endLine)
  ));
  const boundaries = [...starts, ...headings.map((line) => line.start), scan.activeEnd];
  if (scan.parsed.board) boundaries.push(scan.lines[scan.parsed.board.startLine].start);
  boundaries.sort((a, b) => a - b);
  return scan.parsed.tasks.map((task) => {
    const start = scan.lines[task.headerLine].start;
    const end = boundaries.find((offset) => offset > start);
    return {
      taskKey: task.id, state: task.state, deps: task.deps, blockedBy: task.blockedBy,
      phase: headings.filter((line) => line.start < start).at(-1)?.text.replace(/^#{2,3}\s+/, '') ?? null,
      text: bytes.subarray(start, end).toString('utf8'),
    };
  });
}

/** Extend the shared source snapshot before the installed session starts, in RUN.
 * @param {string} root @param {ReturnType<typeof seedWorkspaceTaskFixtures>} workspaceFixture
 */
function seedTaskWalkthrough(root, workspaceFixture) {
  const original = sourceBytes(TASKS_PATH);
  const planned = fs.readFileSync(path.join(root, TASKS_PATH));
  assert.equal(revision(planned), workspaceFixture.records['062'].fixtureTasksRevision);

  const doneTasksPath = path.posix.join(path.posix.dirname(DONE_SPEC_PATH), 'tasks.md');
  const done = fs.readFileSync(path.join(root, doneTasksPath));
  assert.equal(revision(done), workspaceFixture.records['052'].fixtureTasksRevision);
  const doneUnits = fixtureTaskUnits(done);
  assert.equal(doneUnits.length, 13);
  assert.ok(doneUnits.every((task) => task.state === 'done'));
  assert.ok(doneUnits.some((task) => task.taskKey === 'T010@052now10'));
  assert.ok(!doneUnits.some((task) => task.taskKey === 'T004@052send4'), 'archived 052 unit stays excluded');
  const seedOwner = (ideaPath, specPath, title, intent) => {
    const slug = path.posix.basename(ideaPath, '.md').slice(4);
    write(root, ideaPath, [
      '---', `title: ${title}`, `slug: ${slug}`, `status: ${specPath ? 'defined' : 'draft'}`,
      `spec_path: ${specPath ?? ''}`, '---', '', '## Idea', '', intent, '',
    ].join('\n'));
    if (specPath) write(root, specPath, `# ${title}\n\n${intent}\n`);
  };
  const plannedUnits = fixtureTaskUnits(planned);
  assert.equal(plannedUnits.length, 5);
  assert.ok(plannedUnits.every((task) => task.state === 'todo'));
  const inertText = [
    'Installed controlled fixture only; no live agent or real task state is represented.',
    '',
    '<script>globalThis.__t005TaskExecuted = true</script>',
    '',
    '```html',
    '<button onclick="globalThis.__t005TaskExecuted = true">Do not execute this source</button>',
    '- [ ] T999@fenced99 This fenced example is not a task.',
    '```',
    '',
    'Full-unit continuation after blank lines: café — 東京.',
    '',
  ].join('\n');
  const states = ['x', '~', '!', ' ', ' '];
  const mixed = Buffer.from('# Controlled 062-derived task fixture, not live work\n\n'
    + plannedUnits.map((task, index) => {
      let text = task.text.slice(0, 3) + states[index] + task.text.slice(4);
      if (index === 2) text = text.replace('    deps: T002@b062d2e5',
        '    deps: T002@b062d2e5\n    blocked-by: external-dependency: isolated acceptance fixture');
      if (index === 3) text = text.replace('    deps: T003@c062e3f6', '    deps: T001@a062c1d4');
      if (index === 4) text = text.replace('    deps: T004@d062f4a7', '    deps: T003@c062e3f6');
      return `## ${task.phase}\n\n${text}${index === 1 ? inertText : ''}`;
    }).join('\n'));
  seedOwner(MIXED_IDEA_PATH, MIXED_SPEC_PATH, 'Controlled task states (062-derived, not live)',
    'Only this owned fixture has active/blocked examples. The copied 062 planned and 052 Done sources remain distinct.');
  const mixedTasksPath = path.posix.join(path.posix.dirname(MIXED_SPEC_PATH), 'tasks.md');
  write(root, mixedTasksPath, mixed);

  // The separate 063 dependency/blocker control replaces one synthetic
  // supporting package, keeping the same accepted 62-record/50-package scale.
  for (let number = 1; number <= 60; number += 1) {
    if (number === 47 || number === 52) continue;
    const id = String(number).padStart(3, '0');
    const slug = `installed-support-${id}`;
    const ideaPath = `.dude/ideas/${id}-${slug}.md`;
    const specPath = number <= 47 ? `.dude/specs/${id}-${slug}/spec.md` : null;
    seedOwner(ideaPath, specPath, `Supporting fixture ${id}`, 'Synthetic inventory-scale record; not repository work.');
    if (specPath) write(root, path.posix.join(path.posix.dirname(specPath), 'tasks.md'),
      `# Supporting task\n\n- [ ] T001@${id}aaaaa Inspect this explicitly synthetic supporting record.\n`);
  }
  assert.equal(fs.readdirSync(path.join(root, '.dude/ideas')).length, 62);
  assert.equal(fs.readdirSync(path.join(root, '.dude/specs')).length, 50);
  const records = [
    { name: 'planned062', ideaPath: IDEA_PATH, specPath: SPEC_PATH, tasksPath: TASKS_PATH,
      units: plannedUnits, originalSha256: sha256(original), fixtureSha256: sha256(planned),
      adjustment: 'Owned copy only: canonical glyphs reset to todo; generated board and terminal history preserved and non-authoritative.' },
    { name: 'done052', ideaPath: DONE_IDEA_PATH, specPath: DONE_SPEC_PATH, tasksPath: doneTasksPath,
      units: doneUnits, originalSha256: sha256(done), fixtureSha256: sha256(done),
      adjustment: 'None: complete original tasks.md bytes, including ignored derived and archived content.' },
    { name: 'controlled061', ideaPath: MIXED_IDEA_PATH, specPath: MIXED_SPEC_PATH, tasksPath: mixedTasksPath,
      units: fixtureTaskUnits(mixed), originalSha256: sha256(original), fixtureSha256: sha256(mixed),
      adjustment: 'Explicit 062-derived fixture: done/active/blocked/ready/waiting plus inert source examples.' },
  ];
  const preserved = [
    ...records.flatMap((record) => [record.ideaPath, record.specPath, record.tasksPath]),
    TASK_CONTROL.ideaPath, TASK_CONTROL.specPath, TASK_CONTROL.tasksPath,
  ]
    .map((relative) => ({ path: relative, sha256: sha256(fs.readFileSync(path.join(root, relative))) }));
  const ideaFiles = fs.readdirSync(path.join(root, '.dude/ideas')).sort();
  return { records, preserved, ideaFiles, inventory: { ideas: 62, packages: 50 } };
}

/** @param {'blank-non-git'|'blank-git'} kind */
function blankIntent(kind) {
  return kind === 'blank-git'
    ? '  Fix broken checkout total rounding defect in src/cart.js\n\nPreserve *literal* wording and supplied onboarding facts.  '
    : '  Installed non-Git\u00a0vague thing to revisit later\n\nPreserve *literal* wording and supplied onboarding facts.  ';
}

/** @param {'blank-non-git'|'blank-git'} kind */
function blankSlug(kind) {
  return kind === 'blank-git' ? 'installed-git-idea' : 'installed-non-git-idea';
}

/** @param {{root:string,intent:string,slug:string,evidence:string,classified?:boolean}} options */
function captureFixture(options) {
  const title = options.slug.split('-').map((part) => part[0].toUpperCase() + part.slice(1)).join(' ');
  // ownerText preserves the installed create tool's CRLF bytes; the Canvas
  // receipt still retains the original LF input. SC-008: clear defect captured
  // with Brainstorm with Dude records internal work_intent/work_domain quietly;
  // vague description captured with Save for later records no classification.
  const bytes = Buffer.from(ownerText([
    '---',
    `title: ${title}`,
    `slug: ${options.slug}`,
    'status: draft',
    'spec_path:',
    ...(options.classified ? ['work_intent: fix', 'work_domain: code'] : []),
    '---',
    '',
    '## Idea',
    '',
    options.intent,
    '',
    '## Coordinator Log',
    '',
    '- 2026-09-08 12:00:00 UTC - Captured through the isolated installed Canvas acceptance.',
    '',
  ].join('\n')));
  return {
    slug: options.slug,
    stagePath: path.join(options.evidence, 'spec-lead-staged-idea.md'),
    canonicalPath: path.join(options.root, '.dude/ideas', `001-${options.slug}.md`),
    ideaPath: `.dude/ideas/001-${options.slug}.md`,
    bytes,
    revision: revision(bytes),
    publisher: path.join(
      options.root,
      '.github/skills/dude-feature-definition/publish-first-capture.mjs',
    ),
  };
}

/** @param {string} root */
function packFixture(root) {
  const manifest = Buffer.from([
    '---',
    `name: ${PACK_NAME}`,
    'description: "Deterministic installed-host pack round trip."',
    'use-cases: [testing]',
    'requires:',
    '  tools: [node]',
    '---',
    `# ${PACK_NAME}`,
    '',
  ].join('\n'));
  const instruction = Buffer.from([
    '---',
    'applyTo: "**"',
    'description: "Disposable installed-host pack acceptance artifact."',
    '---',
    '',
    '# Installed host pack acceptance',
    '',
    'This inert fixture proves the actual installed Compose projection.',
    '',
  ].join('\n'));
  const library = path.join(root, 'packs');
  const profile = path.join(root, ...PROFILE_PATH.split('/'));
  const destination = path.join(root, ...PACK_DESTINATION.split('/'));
  const source = {
    type: 'local',
    location: path.resolve(library),
  };
  return { root, manifest, instruction, library, profile, destination, source, files: [PACK_DESTINATION] };
}

/**
 * A checkout's Reload, and the one read after a source save, also reads the
 * upstream its bundle manifest names (084). The builder's release metadata names
 * the public GitHub repository, which only the 082 T004 case may contact, so a
 * fixture that seeds a local catalog names its own workspace as that upstream
 * instead: an owned stand-in whose catalog is the local library itself, read in
 * place, so it lists the same packs and Available gains no row from it. Only
 * `source_repo` changes; the refs and the prose stay the builder's.
 * @param {string} root
 * @returns {string} the upstream the manifest now names
 */
function seedLocalUpstream(root) {
  const manifestPath = path.join(root, '.dude', 'metadata', 'bundle-manifest.md');
  const release = fs.readFileSync(manifestPath, 'utf8');
  const data = parseManifestDocument(Buffer.from(release), 'release fixture bundle manifest').data;
  assert.equal(data.source_repo, INSTALLED_SOURCE_REPO, 'the builder names the public upstream');
  const seeded = release.replace(/```json\r?\n[\s\S]*?\r?\n```/,
    `\`\`\`json\n${JSON.stringify({ ...data, source_repo: root }, null, 2)}\n\`\`\``);
  assert.notEqual(seeded, release);
  write(root, '.dude/metadata/bundle-manifest.md', seeded);
  return root;
}

/** @param {string} root */
function seedPackFixture(root) {
  const fixture = packFixture(root);
  write(root, PACK_MANIFEST_PATH, fixture.manifest);
  write(root, PACK_SOURCE_PATH, fixture.instruction);
  const upstream = seedLocalUpstream(root);
  write(root, PACK_WORK_IDEA_PATH, [
    '---',
    'title: Installed pack host continuity',
    'slug: installed-pack-host',
    'status: defined',
    `spec_path: ${PACK_WORK_SPEC_PATH}`,
    '---',
    '',
    '## Idea',
    '',
    'Keep one selected work record while the installed host visits About.',
    '',
    '## Coordinator Log',
    '',
    '- 2026-09-26T06:44:58Z - Synthetic installed-host current-work fixture created.',
    '',
  ].join('\n'));
  write(root, PACK_WORK_SPEC_PATH, '# Installed Pack Host Continuity\n');
  write(root, path.posix.join(path.posix.dirname(PACK_WORK_SPEC_PATH), 'tasks.md'), [
    `<!-- audit log: ${PACK_WORK_IDEA_PATH}#coordinator-log -->`,
    '# Tasks',
    '',
    `- [~] ${PACK_WORK_TASK_KEY} [P] [Shared] Installed pack host task remains selected through About.`,
    '',
  ].join('\n'));
  assert.equal(fs.realpathSync(fixture.library), fixture.source.location);
  assert.equal(fs.existsSync(fixture.destination), false);
  return {
    ...fixture,
    // The release About case, recorded with the stand-in upstream in place of the builder's.
    about: { ...RELEASE_ABOUT, recorded: { ...RELEASE_ABOUT.recorded, sourceRepo: upstream } },
    work: {
      ideaPath: PACK_WORK_IDEA_PATH,
      specPath: PACK_WORK_SPEC_PATH,
      taskKey: PACK_WORK_TASK_KEY,
    },
  };
}

/**
 * The Add/import case: two local sources the installed owner imports, and the
 * bytes the unchanged importer must leave. Sources live outside the workspace,
 * and every expectation is authored here, never read back from the importer.
 * The hand-made fills sort before both imports, so each imported artifact lands
 * on Installed's second 25-row page.
 * @param {string} root
 */
function importFixture(root) {
  const sources = path.join(RUN, 'import-sources');
  const rows = (...lines) => `${lines.join('\n')}\n`;
  const coordinator = '**Coordinator-only artifacts:** do not edit `## Coordinator Log`, task-state glyphs in '
    + '`tasks.md`, fenced regions (`<!-- dude:managed:* -->`, `<!-- dude:board:* -->`), or `status:` / '
    + '`spec_path:` frontmatter. Report changes back to `@dude` instead.';
  const skillSource = rows(
    '---', 'name: dude-local-status-review', 'description: "Summarize project status from local notes."',
    'license: MIT', '---', '', '# Status review', '',
    'Read the notes the user names and summarize their status in five lines.',
  );
  const agentSource = rows(
    '---', 'name: "Release Notes"', 'description: "Drafts release notes from a changelog."', '---', '',
    '# Release notes', '', '## Scope', '', 'Draft release notes from the changelog the user names.', '', coordinator,
  );
  const changelog = rows('# Changelog template', '', '- Added', '- Changed', '- Fixed');
  const entry = rows('# Entry example', '', '- Added: one line per change.');
  const triageSource = rows(
    '---', 'name: log-triage', 'description: "Triage a log excerpt the user pastes."', '---', '',
    '# Log triage', '', 'Read the excerpt and group the lines by severity. See references/severity.md.',
  );
  const severity = rows('# Severity', '', 'Error, warning, info.');
  const fileDestination = '.github/skills/dude-local-status-review';
  const agentDestination = '.github/agents/dude-local-release-notes';
  const triageDestination = '.github/skills/dude-local-log-triage';
  // Only the license line and, in the skill the directory renames, the name differ from the sources.
  const file = {
    source: path.join(sources, 'file', 'SKILL.md'),
    bytes: Buffer.from(skillSource),
    files: new Map([['file/SKILL.md', skillSource]]),
    operation: 'import:file',
    // How the owner recognizes the permission reply. Neither word is an import result.
    permissionAck: 'accepted',
    confirmation: 'IMPORT SKILL dude-local-status-review',
    written: [`${fileDestination}/SKILL.md`, `${fileDestination}/LICENSE`],
    expected: new Map([
      [`${fileDestination}/SKILL.md`, Buffer.from(skillSource.replace('license: MIT\n', ''))],
      [`${fileDestination}/LICENSE`, Buffer.from('MIT\n')],
    ]),
    targets: [
      { target: `${fileDestination}/SKILL.md\nAnalyzed state: missing\nDecision: create`, revision: 'missing' },
      {
        target: `${fileDestination}/LICENSE\nAnalyzed state: missing\nDecision: create the reviewed MIT license sibling`,
        revision: 'missing',
      },
    ],
  };
  const directory = {
    source: path.join(sources, 'kit'),
    files: new Map([
      ['kit/release-notes/release-notes.agent.md', agentSource],
      ['kit/release-notes/templates/changelog.md', changelog],
      ['kit/release-notes/examples/entry.md', entry],
      ['kit/log-triage/SKILL.md', triageSource],
      ['kit/log-triage/references/severity.md', severity],
    ]),
    operation: 'import:directory',
    permissionAck: 'applied',
    confirmation: 'IMPORT DIRECTORY 2 ARTIFACTS',
    // Raw destination order, which is also the importer's written_paths order.
    written: [
      `${agentDestination}.agent.md`,
      `${agentDestination}.support/examples/entry.md`,
      `${agentDestination}.support/templates/changelog.md`,
      `${triageDestination}/SKILL.md`,
      `${triageDestination}/references/severity.md`,
    ],
    expected: new Map([
      [`${agentDestination}.agent.md`, Buffer.from(agentSource)],
      [`${agentDestination}.support/examples/entry.md`, Buffer.from(entry)],
      [`${agentDestination}.support/templates/changelog.md`, Buffer.from(changelog)],
      [`${triageDestination}/SKILL.md`, Buffer.from(triageSource.replace('name: log-triage', 'name: dude-local-log-triage'))],
      [`${triageDestination}/references/severity.md`, Buffer.from(severity)],
    ]),
    // Plan order: groups sort by entrypoint, so the skill group precedes the agent group.
    targets: [
      `skill dude-local-log-triage\nDestination: ${triageDestination}/\n2 files: 2 new, 0 replaced`,
      `agent dude-local-release-notes\nDestination: ${agentDestination}.agent.md\n  and ${agentDestination}.support/\n3 files: 3 new, 0 replaced`,
    ],
  };
  return {
    root,
    sources,
    evidence: path.join(RUN, 'import-evidence'),
    fillNames: Array.from({ length: 30 }, (_, index) => `dude-local-fill-${String(index + 1).padStart(2, '0')}`),
    file,
    directory,
  };
}

/**
 * Seed the Add/import workspace, before its host starts. One local catalog
 * record keeps the pack read local, so no remote catalog is contacted and
 * Available has a pack for the shared-exclusion check. The hand-made fills are
 * ordinary project skills. Nothing here writes an import destination.
 * @param {string} root
 */
function seedImportFixture(root) {
  const fixture = importFixture(root);
  const pack = packFixture(root);
  write(root, PACK_MANIFEST_PATH, pack.manifest);
  write(root, PACK_SOURCE_PATH, pack.instruction);
  seedLocalUpstream(root);
  for (const name of fixture.fillNames) {
    write(root, `.github/skills/${name}/SKILL.md`,
      `---\nname: ${name}\ndescription: "Hand-made ${name}."\n---\n# ${name}\n`);
  }
  for (const imported of [fixture.file, fixture.directory]) {
    for (const [relative, text] of imported.files) write(fixture.sources, relative, text);
  }
  fs.mkdirSync(fixture.evidence, { recursive: true });
  for (const destination of [...fixture.file.written, ...fixture.directory.written]) {
    assert.equal(fs.existsSync(path.join(root, ...destination.split('/'))), false,
      `no import destination exists before the owner acts: ${destination}`);
  }
  return fixture;
}

/**
 * The import skill and its importer exactly as installed: byte-identical to the
 * authored source, so the owner runs the unchanged importer.
 * @param {string} root
 */
function importerParity(root) {
  const pairs = {};
  for (const relative of [
    'SKILL.md', 'import.mjs', 'lib/directory-import.mjs', 'lib/directory-risk.mjs',
    'lib/directory-source.mjs', 'lib/import-frontmatter.mjs',
  ]) {
    const installed = fs.readFileSync(path.join(root, '.github/skills/dude-bundle-import', ...relative.split('/')));
    assert.equal(installed.equals(sourceBytes(`src/skills/dude-bundle-import/${relative}`)), true,
      `installed importer drift: ${relative}`);
    pairs[relative] = sha256(installed);
  }
  return pairs;
}

/**
 * The 073 Phase B case: a folder the project adds as a pack source, outside the workspace. It offers the
 * default library's own pack by name with different bytes, so installing it can only have come from the
 * folder, and one pack only it has, so the name exclusion after an install leaves a real row behind. Every
 * expectation is authored here, never read back from Compose or the provider. The default library is the
 * installed-host pack fixture's.
 * @param {string} root
 */
function sourceFixture(root) {
  const defaults = packFixture(root);
  const team = path.join(RUN, 'team-packs');
  const lines = (...rows) => Buffer.from(`${rows.join('\n')}\n`);
  const manifest = lines(
    '---', `name: ${PACK_NAME}`, 'description: "Added-source variant of the installed-host pack round trip."',
    'use-cases: [testing]', 'requires:', '  tools: [node]', '---', `# ${PACK_NAME}`,
  );
  const instruction = lines(
    '---', 'applyTo: "**"', 'description: "Disposable installed-host added-source pack acceptance artifact."', '---', '',
    '# Installed host added-source pack acceptance', '',
    'This inert fixture proves the pack came from the folder the project added, not from the default library.',
  );
  const extraManifest = lines(
    '---', `name: ${SOURCE_EXTRA_PACK}`, 'description: "A second pack only the added source offers."',
    'use-cases: [testing]', '---', `# ${SOURCE_EXTRA_PACK}`,
  );
  const extraInstruction = lines(
    '---', 'applyTo: "**"', 'description: "Disposable second pack of the added source."', '---', '', '# Second pack',
  );
  // A folder of packs, which the saved source reads as given.
  const files = new Map([
    [`${PACK_NAME}/pack.md`, manifest],
    [`${PACK_NAME}/instructions/dude-pack-${PACK_NAME}-owner.instructions.md`, instruction],
    [`${SOURCE_EXTRA_PACK}/pack.md`, extraManifest],
    [`${SOURCE_EXTRA_PACK}/instructions/dude-pack-${SOURCE_EXTRA_PACK}-notes.instructions.md`, extraInstruction],
  ]);
  assert.equal(instruction.equals(defaults.instruction), false, 'the added source offers different bytes than the default library');
  return {
    root,
    team,
    label: 'team-packs',
    files,
    manifest,
    instruction,
    defaults,
    destination: path.join(root, ...PACK_DESTINATION.split('/')),
    sourcesFile: path.join(root, ...SOURCES_PATH.split('/')),
    written: [PACK_DESTINATION],
  };
}

/**
 * Seed the Phase B workspace before its host starts: the default library's one pack, and the folder the
 * project will add through Settings. Nothing here saves the source, installs a pack, or writes the sources
 * file; the browser adds the source and installs the pack through the pack action dialog.
 * @param {string} root
 */
function seedSourceFixture(root) {
  const fixture = sourceFixture(root);
  write(root, PACK_MANIFEST_PATH, fixture.defaults.manifest);
  write(root, PACK_SOURCE_PATH, fixture.defaults.instruction);
  const upstream = seedLocalUpstream(root);
  for (const [relative, bytes] of fixture.files) write(fixture.team, relative, bytes);
  assert.equal(fs.existsSync(fixture.sourcesFile), false, 'no saved sources before the browser adds one');
  assert.equal(fs.existsSync(fixture.destination), false, 'no pack destination before the dialog installs it');
  return { ...fixture, upstream, realTeam: fs.realpathSync(fixture.team) };
}

/**
 * Pre-seed a disposable release fixture, before its host starts, as the
 * development install a confirmed `main` upgrade leaves: the manifest's fenced
 * refs become `main` with its prose and source unchanged, and the base record
 * is the producers' own rendering for that exact source. One local catalog
 * record keeps the Settings entry read local, so opening About contacts no
 * remote catalog. Nothing writes these files after the host starts.
 * @param {string} root
 */
function seedDevelopmentInstall(root) {
  const manifestPath = path.join(root, '.dude', 'metadata', 'bundle-manifest.md');
  const release = fs.readFileSync(manifestPath, 'utf8');
  assert.deepEqual(parseManifestDocument(Buffer.from(release), 'release fixture bundle manifest').data, {
    source_repo: INSTALLED_SOURCE_REPO, source_ref: 'latest', installed_ref: 'v0.0.0-t012', packs_path: 'packs',
  });
  assert.equal(fs.existsSync(path.join(root, ...BASE_RELEASE_PATH.split('/'))), false,
    'release metadata carries no development base record');
  const development = release.replace(/```json\r?\n[\s\S]*?\r?\n```/, `\`\`\`json\n${JSON.stringify({
    source_repo: INSTALLED_SOURCE_REPO, source_ref: 'main', installed_ref: 'main', packs_path: 'packs',
  }, null, 2)}\n\`\`\``);
  assert.notEqual(development, release);
  write(root, '.dude/metadata/bundle-manifest.md', development);
  const record = renderDevelopmentBaseRelease(DEVELOPMENT_ABOUT.recorded.baseRecord);
  write(root, BASE_RELEASE_PATH, record);
  write(root, PACK_MANIFEST_PATH, packFixture(root).manifest);
  return {
    manifest: parseManifestDocument(fs.readFileSync(manifestPath), 'development fixture bundle manifest').data,
    baseRecord: { path: BASE_RELEASE_PATH, sha256: sha256(record) },
    catalog: PACK_MANIFEST_PATH,
    seededBeforeHost: true,
  };
}

/** @param {string} root */
function installedProfile(root) {
  const bytes = fs.readFileSync(path.join(root, ...PROFILE_PATH.split('/')));
  const match = /```json\s*\r?\n([\s\S]*?)\r?\n```/.exec(bytes.toString('utf8'));
  assert.ok(match, 'installed profile has one fenced JSON object');
  const value = JSON.parse(match[1]);
  assert.ok(value && typeof value === 'object' && value.installed
    && typeof value.installed === 'object' && !Array.isArray(value.installed));
  return { bytes, value };
}

/**
 * A gate holds the scripted owner's next model response until the browser has
 * observed the state that exists between two owner steps. A gate nobody
 * releases opens after a minute, so a failed run cannot hang the host.
 */
function createGate() {
  /** @type {()=>void} */
  let release = () => {};
  const open = new Promise((resolve) => { release = resolve; });
  return { reached: false, open, release: () => release(), wait: () => Promise.race([open, delay(60_000)]) };
}

/**
 * @param {{
 *   root:string,
 *   kind:'blank-non-git'|'blank-git',
 *   intent:string,
 *   slug:string,
 *   evidence:string,
 * }} options
 */
function createBlankModel(options) {
  const ownerFixture = captureFixture(options);
  assert.equal(fs.existsSync(ownerFixture.stagePath), false);
  assert.equal(fs.existsSync(ownerFixture.canonicalPath), false);
  const state = {
    kind: options.kind,
    phase: 'bootstrap',
    requests: 0,
    toolName: null,
    offeredTools: [],
    capture: null,
    ownerExecution: {
      selectedProfile: 'Dude',
      delegatedProfile: 'Spec Lead',
      delegationCallId: `call_${options.kind}_delegate_capture`,
      specLeadToolCalls: [],
      publisherCallId: `call_${options.kind}_publish_capture`,
      canonicalReadCallId: `call_${options.kind}_read_canonical`,
    },
    modelError: null,
  };
  const server = http.createServer(async (req, res) => {
    try {
      assert.equal(req.socket.remoteAddress, '127.0.0.1');
      assert.equal(req.method, 'POST');
      assert.equal(req.url, '/v1/chat/completions');
      assert.ok(req.headers.authorization === undefined || req.headers.authorization === 'Bearer');
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        assert.ok(Buffer.byteLength(raw) <= MAX_MODEL_BODY);
      }
      const body = JSON.parse(raw);
      if (!Array.isArray(body.tools) || body.tools.length === 0) {
        answerModel(res, body, { role: 'assistant', content: 'T012 side-channel' }, 'stop');
        return;
      }
      state.requests += 1;
      assert.ok(state.requests <= 16, 'blank model request bound exceeded');
      const specLead = isSpecLeadTurn(body);
      recordToolSchemas(`${specLead ? 'spec-lead' : 'selected-dude'}-${options.kind}`, body);
      const lastUser = [...(body.messages ?? [])].reverse().find((message) => message?.role === 'user');
      const prompt = contentText(lastUser?.content);
      const lastTool = [...(body.messages ?? [])].reverse().find((message) => message?.role === 'tool');

      if (specLead) {
        if (state.phase === 'capture-delegating') {
          const view = requireToolSchema(body, 'view', ['path']);
          const callId = `call_${options.kind}_spec_read_definition_skill`;
          state.ownerExecution.specLeadToolCalls.push({
            callId,
            tool: view,
            path: path.join(
              options.root,
              '.github/skills/dude-feature-definition/SKILL.md',
            ),
          });
          state.phase = 'capture-spec-skill';
          answerModel(res, body, toolCall(callId, view, {
            path: path.join(
              options.root,
              '.github/skills/dude-feature-definition/SKILL.md',
            ),
            view_range: [1, 80],
          }), 'tool_calls');
          return;
        }
        if (state.phase === 'capture-spec-skill') {
          assert.equal(lastTool?.tool_call_id, `call_${options.kind}_spec_read_definition_skill`);
          assert.ok(toolMessageText(body, lastTool.tool_call_id).includes('## Brainstorm'));
          const create = requireToolSchema(body, 'create', ['path', 'file_text']);
          const callId = `call_${options.kind}_spec_create_stage`;
          state.ownerExecution.specLeadToolCalls.push({
            callId,
            tool: create,
            path: ownerFixture.stagePath,
          });
          state.phase = 'capture-spec-create';
          answerModel(res, body, toolCall(callId, create, {
            path: ownerFixture.stagePath,
            file_text: ownerFixture.bytes.toString('utf8'),
          }), 'tool_calls');
          return;
        }
        if (state.phase === 'capture-spec-create') {
          assert.equal(lastTool?.tool_call_id, `call_${options.kind}_spec_create_stage`);
          const createResult = toolMessageText(body, lastTool.tool_call_id);
          assert.doesNotMatch(createResult, /\b(?:error|denied|failed)\b/i);
          const view = requireToolSchema(body, 'view', ['path']);
          const callId = `call_${options.kind}_spec_read_stage`;
          state.ownerExecution.specLeadToolCalls.push({
            callId,
            tool: view,
            path: ownerFixture.stagePath,
          });
          state.phase = 'capture-spec-read';
          answerModel(res, body, toolCall(callId, view, {
            path: ownerFixture.stagePath,
          }), 'tool_calls');
          return;
        }
        assert.equal(state.phase, 'capture-spec-read');
        assert.equal(lastTool?.tool_call_id, `call_${options.kind}_spec_read_stage`);
        const stagedRead = toolMessageText(body, lastTool.tool_call_id);
        assert.ok(stagedRead.includes(ownerText(options.intent)));
        assert.ok(stagedRead.includes(`slug: ${options.slug}`));
        assert.equal(stagedRead, ownerFixture.bytes.toString('utf8'));
        state.phase = 'capture-await-parent-task';
        answerModel(res, body, {
          role: 'assistant',
          content: JSON.stringify({
            status: 'staged',
            path: ownerFixture.stagePath,
            revision: ownerFixture.revision,
            writer: 'Spec Lead',
          }),
        }, 'stop');
        return;
      }

      const offered = offeredDudeTool(body);
      state.toolName = offered.name;
      state.offeredTools = offered.offered;
      if (lastTool?.tool_call_id === `call_${options.kind}_capture_ack`) {
        const details = toolDetails(body, lastTool.tool_call_id);
        assert.equal(details.status, 'applied');
        assert.equal(details.saved, true);
        state.phase = 'complete';
        answerModel(res, body, {
          role: 'assistant',
          content: 'T012_CAPTURE_OWNER_CONFIRMED',
        }, 'stop');
        return;
      }
      if (state.phase === 'idle'
        && prompt.includes('Dude Canvas rich New Work intake (describe_work) in this joined workspace/session.')) {
        const jsonLine = prompt.split(/\r?\n/).reverse().find((line) => line.trim().startsWith('{'));
        assert.ok(jsonLine, 'capture prompt omitted its typed receipt');
        const capture = JSON.parse(jsonLine);
        const continuation = options.continuation ?? 'capture_only';
        assert.deepEqual([capture.kind, capture.mode, capture.action],
          ['dude_canvas_new_work', 'describe_work', continuation === 'brainstorm' ? 'brainstorm' : 'save']);
        assert.equal(capture.text, options.intent);
        assert.equal(capture.continuation, continuation);
        assert.equal(capture.scope.kind, 'session');
        assert.deepEqual(capture.attachments, { manifestPath: null, uploads: [], repoPaths: [] });
        state.capture = {
          receiptId: capture.receiptId,
          requestRef: capture.requestRef,
          previousRevision: capture.previousRevision,
          ideaPath: ownerFixture.ideaPath,
          revision: ownerFixture.revision,
          bytes: ownerFixture.bytes.length,
          publisherExitCode: null,
        };
        const skill = requireToolSchema(body, 'skill', ['skill']);
        state.ownerExecution.parentSkillCallId = `call_${options.kind}_dude_definition_skill`;
        state.phase = 'capture-parent-skill';
        answerModel(res, body, toolCall(
          state.ownerExecution.parentSkillCallId,
          skill,
          { skill: 'dude-feature-definition' },
        ), 'tool_calls');
        return;
      }
      if (state.phase === 'capture-parent-skill') {
        assert.equal(lastTool?.tool_call_id, state.ownerExecution.parentSkillCallId);
        const task = requireToolSchema(
          body,
          'task',
          ['name', 'prompt', 'agent_type', 'description'],
        );
        state.phase = 'capture-delegating';
        answerModel(res, body, toolCall(
          state.ownerExecution.delegationCallId,
          task,
          {
            name: `${options.kind}-capture-owner`,
            description: 'Stage exact idea capture',
            agent_type: 'Spec Lead',
            mode: 'sync',
            model: 'gpt-4.1',
            prompt: [
              'Read the installed dude-feature-definition SKILL.md, then use your actual create/view tools.',
              `Create exactly this missing staged ledger outside the workspace: ${ownerFixture.stagePath}`,
              'Do not write any workspace file, package, task, or metadata directly.',
              'The coordinator will invoke the shipped publisher after your staged-file reread.',
              'Exact staged bytes follow:',
              ownerFixture.bytes.toString('utf8'),
            ].join('\n'),
          },
        ), 'tool_calls');
        return;
      }
      if (state.phase === 'capture-await-parent-task') {
        assert.equal(lastTool?.tool_call_id, state.ownerExecution.delegationCallId);
        // Parsing the JSON result preserves Windows backslashes and checks
        // the complete staged-file binding, not only a substring.
        const taskResult = toolDetails(body, lastTool.tool_call_id);
        assert.deepEqual(taskResult, {
          status: 'staged',
          path: ownerFixture.stagePath,
          revision: ownerFixture.revision,
          writer: 'Spec Lead',
        });
        const shell = requireToolSchema(body, SHELL_TOOL, ['command', 'description']);
        const exactCommand = publisherCommand(ownerFixture, options.root);
        state.ownerExecution.publisherTool = shell;
        state.ownerExecution.publisherCommand = exactCommand;
        state.phase = 'capture-publish';
        answerModel(res, body, toolCall(
          state.ownerExecution.publisherCallId,
          shell,
          {
            command: exactCommand,
            description: 'Publish staged idea with shipped helper',
            mode: 'sync',
            initial_wait: 30,
          },
        ), 'tool_calls');
        return;
      }
      if (state.phase === 'capture-publish') {
        assert.equal(lastTool?.tool_call_id, state.ownerExecution.publisherCallId);
        const publisherResult = toolMessageText(body, lastTool.tool_call_id);
        assert.ok(publisherResult.includes(ownerFixture.ideaPath));
        assert.doesNotMatch(publisherResult, /\b(?:error|denied|failed)\b/i);
        state.capture.publisherExitCode = 0;
        state.ownerExecution.publisherResult = publisherResult;
        const view = requireToolSchema(body, 'view', ['path']);
        state.phase = 'capture-canonical-read';
        answerModel(res, body, toolCall(
          state.ownerExecution.canonicalReadCallId,
          view,
          { path: ownerFixture.canonicalPath },
        ), 'tool_calls');
        return;
      }
      if (state.phase === 'capture-canonical-read') {
        assert.equal(lastTool?.tool_call_id, state.ownerExecution.canonicalReadCallId);
        const canonicalRead = toolMessageText(body, lastTool.tool_call_id);
        assert.ok(canonicalRead.includes(ownerText(options.intent)));
        assert.ok(canonicalRead.includes(`slug: ${options.slug}`));
        assert.equal(canonicalRead, ownerFixture.bytes.toString('utf8'));
        requireToolSchema(body, offered.name, ['op']);
        state.ownerExecution.canonicalReadRevision = ownerFixture.revision;
        state.phase = 'acknowledging';
        answerModel(res, body, toolCall(
          `call_${options.kind}_capture_ack`,
          offered.name,
          {
            op: 'acknowledge',
            acknowledgment: {
              receiptId: state.capture.receiptId,
              owner: 'dude',
              requestRef: state.capture.requestRef,
              scope: { kind: 'session' },
              previousRevision: state.capture.previousRevision,
              recognizes: 'capture',
              outcome: 'applied',
              note: 'Installed Dude delegated staging, ran the shipped publisher, and reread the exact draft.',
              source: {
                kind: 'file',
                path: ownerFixture.ideaPath,
                revision: ownerFixture.revision,
              },
            },
          },
        ), 'tool_calls');
        return;
      }
      assert.equal(state.phase, 'bootstrap');
      state.phase = 'idle';
      answerModel(res, body, {
        role: 'assistant',
        content: 'T012_BLANK_HOST_IDLE',
      }, 'stop');
    } catch (error) {
      state.modelError ??= safeError(error);
      note('blank-model-refusal', { kind: options.kind, error: state.modelError });
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Bounded T012 blank fixture refused request' } }));
    }
  });
  server.requestTimeout = 10_000;
  server.headersTimeout = 10_000;
  return { server, state };
}

/**
 * Deterministic selected-Dude model for one installed Settings install.
 * Every read and mutation is made through an actually offered owner tool.
 * @param {string} root
 */
/**
 * The pack and source hosts' model. It answers the bootstrap turn with `reply`
 * and refuses anything after it: a pack action runs Compose in the installed
 * extension with no agent turn, so a second request would mean Canvas asked the
 * session for something.
 * @param {string} label
 * @param {string} reply
 */
function createIdleModel(label, reply) {
  const state = { requests: 0, offeredTools: [], modelError: null };
  const server = http.createServer(async (req, res) => {
    try {
      assert.equal(req.socket.remoteAddress, '127.0.0.1');
      assert.equal(req.method, 'POST');
      assert.equal(req.url, '/v1/chat/completions');
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        assert.ok(Buffer.byteLength(raw) <= MAX_MODEL_BODY);
      }
      const body = JSON.parse(raw);
      state.requests += 1;
      assert.equal(state.requests, 1, `the ${label} host's session receives its bootstrap turn and nothing else`);
      recordToolSchemas(`selected-dude-${label}`, body);
      // The import and capture paths keep the Needs you tool, so the selected Dude is still offered it.
      state.offeredTools = offeredDudeTool(body).offered;
      answerModel(res, body, { role: 'assistant', content: reply }, 'stop');
    } catch (error) {
      state.modelError = safeError(error);
      note(`${label}-model-refusal`, { error: state.modelError });
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: `Bounded T012 ${label} fixture refused request` } }));
    }
  });
  server.requestTimeout = 10_000;
  server.headersTimeout = 10_000;
  return { server, state };
}

/**
 * An importer command, run from the joined workspace root as its procedure
 * requires: the directory commands read the workspace from the working directory.
 * @param {string} root
 * @param {string[]} args literal or already quoted words after the script
 */
function importerCommand(root, args) {
  const importer = path.join(root, '.github/skills/dude-bundle-import/import.mjs');
  const run = shellCommand([shellArg(process.execPath), shellArg(importer), ...args]);
  return WINDOWS ? `Set-Location -LiteralPath ${shellArg(root)}; ${run}` : `cd ${shellArg(root)} && ${run}`;
}

/** The shipped lint over the whole workspace. @param {string} root */
function lintCommand(root) {
  return shellCommand([
    shellArg(process.execPath),
    shellArg(path.join(root, '.github/skills/dude-lint/lint.mjs')),
    shellArg(root),
  ]);
}

/**
 * One line per path: a regular file, and no link. The provider repeats this
 * check once, when it records the result.
 * @param {string} root
 * @param {string[]} paths
 */
function regularFilesCommand(root, paths) {
  return WINDOWS
    ? `Set-Location -LiteralPath ${shellArg(root)}; foreach ($p in @(${paths.map(shellArg).join(', ')})) { `
      + "$i = Get-Item -LiteralPath $p -Force; '{0} file={1} link={2}' -f $p, (-not $i.PSIsContainer), [bool]$i.LinkType }"
    : `cd ${shellArg(root)} && for p in ${paths.map(shellArg).join(' ')}; do `
      + 'if [ -f "$p" ] && [ ! -L "$p" ]; then echo "$p file=True link=False"; else echo "$p file=False link=True"; fi; done';
}

/**
 * The permission targets Dude derives from a reviewed directory plan: one for
 * each group, in plan order, each naming its artifact, destination, and counts.
 * @param {any} plan
 */
function directoryTargets(plan) {
  return plan.groups.map((group) => {
    const entry = plan.outputs.find((output) => output.source_path === group.entrypoint);
    assert.ok(entry, `the plan has an output for ${group.entrypoint}`);
    const agent = group.kind === 'agent';
    const base = agent ? entry.destination_path.replace(/\.agent\.md$/, '') : path.posix.dirname(entry.destination_path);
    const owned = plan.outputs.filter((output) => (agent
      ? output.destination_path === entry.destination_path || output.destination_path.startsWith(`${base}.support/`)
      : output.destination_path.startsWith(`${base}/`)));
    assert.ok(owned.every((output) => output.destination_state.type === 'missing'), 'this fixture replaces nothing');
    const destination = agent
      ? `${entry.destination_path}${owned.length > 1 ? `\n  and ${base}.support/` : ''}` : `${base}/`;
    return {
      target: `${group.kind} ${path.posix.basename(base)}\nDestination: ${destination}\n${owned.length} files: ${owned.length} new, 0 replaced`,
      revision: `sha256:${plan.plan_sha256}`,
    };
  });
}

/**
 * Deterministic selected-Dude model for the Add/import case. It scripts what the
 * installed owner does for each handoff, one tool call at a time, through the
 * tools the CLI actually offers: load dude-bundle-import, preview with the
 * unchanged importer, publish the literal permission, recognize consent,
 * recheck freshness, apply with the importer, verify, and acknowledge the
 * separate import_result. The model writes nothing in the workspace; the
 * importer does. The only files it creates are its own analysis, review, and
 * plan artifacts, outside the workspace. Each owner script is a generator that
 * yields its next tool call and receives that tool's actual result.
 * @param {ReturnType<typeof importFixture>} fixture
 * @param {{validateDirectoryImportResult:(value:unknown)=>unknown}} importer the installed module's own validator
 */
function createImportModel(fixture, importer) {
  const { root } = fixture;
  const state = {
    phase: 'bootstrap',
    requests: 0,
    toolName: null,
    offeredTools: [],
    /** @type {any[]} */
    imports: [],
    /** @type {any[]} */
    ownerToolCalls: [],
    modelError: null,
  };
  /** The calls the owner made, by id. The host approves exactly these, as made. @type {Map<string, any>} */
  const calls = new Map();
  /** @type {{generator:Generator<any, string, any>, callId:string|null}|null} */
  let active = null;
  /** Armed gates by name: the owner's call that names one waits for the browser to release it. @type {Map<string, ReturnType<typeof createGate>>} */
  const gates = new Map();
  const hold = (name) => {
    const gate = createGate();
    gates.set(name, gate);
    return gate;
  };
  const required = {
    skill: ['skill'], view: ['path'], create: ['path', 'file_text'], shell: ['command', 'description'], needs: ['op'],
  };
  const skill = (id, name) => ({ tool: 'skill', id, args: { skill: name } });
  const view = (id, file) => ({ tool: 'view', id, args: { path: file } });
  const create = (id, file, text) => ({
    tool: 'create', id, args: { path: file, file_text: text }, writes: 'owner artifact outside the workspace',
  });
  const shell = (id, command, description, writes = null) => ({
    tool: 'shell', id, args: { command, description, mode: 'sync', initial_wait: 30 }, writes,
  });
  const needs = (id, args) => ({ tool: 'needs', id, args });
  /** A shell result's stdout, which must have exited zero. */
  const stdoutOf = (text, label) => {
    const output = shellToolOutput(text);
    assert.ok(output.exitCode === null || output.exitCode === 0,
      `${label} exited ${output.exitCode}: ${text.slice(0, 2_000)}`);
    return output.stdout.trim();
  };
  const destinationExists = (relative) => fs.existsSync(path.join(root, ...relative.split('/')));
  /** The skill tool answers only that it loaded; the skill's own text reaches the model in the context it adds. */
  const assertProcedure = (loaded) => {
    assert.ok(loaded.text.includes('loaded successfully'), `dude-bundle-import did not load: ${loaded.text.slice(0, 600)}`);
    assert.ok((loaded.body.messages ?? []).some((message) => contentText(message?.content)
      .includes('Canvas Import Requests And Results')), 'the installed skill context carries the Canvas import procedure');
  };
  /** The procedure's fit check: a permission that does not fit is never published. */
  const assertFits = (fields) => {
    assert.ok(fields.targets.length >= 1 && fields.targets.length <= 12, 'one to twelve targets');
    for (const { target } of fields.targets) assert.ok(Buffer.byteLength(target) <= 2_048, 'target text fits');
    for (const key of ['consequences', 'eligibility', 'confirmation']) {
      assert.ok(Buffer.byteLength(fields[key]) <= 4_096, `${key} fits`);
    }
  };
  const permissionRequest = (binding, prompt, fields) => ({
    owner: 'dude',
    requestRef: `import:${binding.receiptId}`,
    scope: { kind: 'session' },
    source: { kind: 'session', revision: binding.providerGeneration },
    revision: `t012-import-permission-${sha256(JSON.stringify(fields)).slice(0, 16)}`,
    class: 'permission',
    prompt,
    whyHuman: 'Importing writes project files. Dude needs your literal permission for these exact targets.',
    unblocks: 'Dude can apply this reviewed import and report the verified result in Settings > Packs > Add/import.',
    blocking: true,
    fields,
  });

  /** Publish the literal permission, wait for the human's consent, and recognize it as the permission response. */
  function* consent(id, record, imported, request) {
    assertFits(request.fields);
    record.permission = { request, response: null, acknowledgment: null };
    record.stage = 'permission-waiting';
    const answered = yield needs(id('permission'), { op: 'request', request });
    const details = toolDetails(answered.body, answered.callId);
    assert.equal(details.status, 'awaiting_acknowledgment');
    assert.equal(details.acceptedAnswer, false);
    assert.deepEqual(
      [details.response.class, details.response.action, details.response.operation, details.response.confirmation],
      ['permission', 'consent', request.fields.operation, request.fields.confirmation],
    );
    assert.deepEqual(details.response.targets, request.fields.targets);
    assert.deepEqual(imported.written.filter(destinationExists), [], 'accepted permission alone writes nothing');
    record.permission.response = details;
    record.stage = 'permission-consented';
    const receipt = details.receipt;
    const recognized = yield needs(id('permission-ack'), {
      op: 'acknowledge',
      acknowledgment: {
        receiptId: receipt.receiptId,
        owner: receipt.owner,
        requestRef: receipt.requestRef,
        scope: receipt.scope,
        previousRevision: receipt.previousRevision,
        recognizes: receipt.recognizes,
        outcome: imported.permissionAck,
        note: 'The owner recognized the exact installed-host import permission response.',
        source: receipt.source,
      },
    });
    const acknowledged = toolDetails(recognized.body, recognized.callId);
    assert.equal(acknowledged.status, imported.permissionAck);
    record.permission.acknowledgment = acknowledged;
  }

  /** Ordinary verification before the result: lint, then every reported path a regular, unlinked file. */
  function* verify(id, record, written) {
    const linted = yield shell(id('lint'), lintCommand(root), 'Verify the imported files with the shipped lint');
    assert.match(linted.text, /\b0 failure\(s\)/, 'post-import installed lint reports zero failures');
    const checked = yield shell(id('paths'), regularFilesCommand(root, written),
      'Check that every imported path is a regular, unlinked file');
    const lines = stdoutOf(checked.text, 'regular-file check').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    assert.deepEqual(lines, written.map((relative) => `${relative} file=True link=False`));
    record.verification = { lint: linted.text, regularFiles: lines };
  }

  /** The separate import_result, with the exact verified paths. */
  function* acknowledgeResult(id, record, binding, written, note) {
    record.stage = 'result-ready';
    const accepted = yield {
      ...needs(id('result'), {
        op: 'acknowledge',
        acknowledgment: {
          recognizes: 'import_result', ...binding, outcome: 'applied', mutation: 'applied', written, uncertain: [], note,
        },
      }),
      gate: `${record.kind}-before-result`,
    };
    record.stage = 'result-acknowledged';
    const details = toolDetails(accepted.body, accepted.callId);
    assert.equal(details.phase, 'applied', `the provider refused the import result: ${JSON.stringify(details)}`);
    assert.equal(details.applied, true);
    assert.equal(details.receipt.current, true);
    assert.deepEqual(details.receipt.acknowledgment.written, written);
    record.result = details;
    record.stage = 'complete';
  }

  /** The bytes the importer left, compared with the bytes authored in the fixture. */
  const observeDestinations = (record, imported) => {
    const observed = {};
    for (const [relative, expected] of imported.expected) {
      const actual = fs.readFileSync(path.join(root, ...relative.split('/')));
      assert.equal(actual.equals(expected), true, `the importer left the exact reviewed bytes at ${relative}`);
      observed[relative] = { bytes: actual.length, sha256: sha256(actual) };
    }
    record.destinations = observed;
  };

  function* fileImport(binding, record) {
    const imported = fixture.file;
    const id = (name) => `call_t012_import_file_${name}`;
    const analyzeCommand = importerCommand(root, ['analyze', shellArg(imported.source), '--json']);
    const procedure = yield skill(id('skill'), 'dude-bundle-import');
    assertProcedure(procedure);
    record.procedureSha256 = sha256(procedure.text);
    const previewed = yield shell(id('analyze'), analyzeCommand, 'Preview the local file import (read only)');
    const analysis = JSON.parse(stdoutOf(previewed.text, 'focused analyze'));
    assert.deepEqual({
      source: analysis.source, sourceIdentity: analysis.sourceIdentity, sourceSha256: analysis.sourceSha256,
      kind: analysis.kind, destRel: analysis.destRel, destinationState: analysis.destinationState,
      licenseSiblingStates: analysis.licenseSiblingStates, license: analysis.frontmatter.license,
      strip: analysis.frontmatter.strip, stripTools: analysis.strip_tools,
    }, {
      source: imported.source, sourceIdentity: imported.source, sourceSha256: sha256(imported.bytes),
      kind: 'skill', destRel: imported.written[0], destinationState: { type: 'missing' },
      licenseSiblingStates: { LICENSE: { type: 'missing' }, NOTICE: { type: 'missing' } },
      license: 'MIT', strip: [], stripTools: false,
    });
    assert.deepEqual(imported.written.filter(destinationExists), [], 'owner preview writes nothing');
    record.analysis = analysis;
    const read = yield view(id('source'), imported.source);
    assert.ok(read.text.includes('Read the notes the user names'), 'the owner read the exact source');
    const folder = path.posix.dirname(analysis.destRel);
    const targets = [
      { target: `${analysis.destRel}\nAnalyzed state: missing\nDecision: create`, revision: 'missing' },
      {
        target: `${folder}/LICENSE\nAnalyzed state: missing\nDecision: create the reviewed ${analysis.frontmatter.license} license sibling`,
        revision: 'missing',
      },
    ];
    assert.deepEqual(targets, imported.targets);
    yield* consent(id, record, imported, permissionRequest(
      binding,
      'Import the skill dude-local-status-review and its LICENSE from a local file?',
      {
        operation: imported.operation,
        targets,
        consequences: [
          'Creates 2 new files with the default adaptations only: the license line leaves the SKILL.md frontmatter and is preserved in the new LICENSE file (license: MIT). The source has no compatibility, model, or tools metadata to strip.',
          'No existing file is replaced.',
          'Unresolved sibling or dependency references: none.',
          'Focused import is not transactional. If the second write fails, the first file stays written.',
          'New agents or skills may not be available until you start a new session.',
        ].join('\n'),
        eligibility: `Source: ${imported.source}\nSource identity: ${analysis.sourceIdentity}\nLocal file that parses as a Dude skill named ${analysis.frontmatter.name}.`,
        confirmation: imported.confirmation,
      },
    ));
    // Freshness: any difference from the reviewed basis is changed impact.
    const basis = (value) => ({
      sourceIdentity: value.sourceIdentity, sourceSha256: value.sourceSha256,
      destinationState: value.destinationState, licenseSiblingStates: value.licenseSiblingStates,
    });
    const rechecked = yield shell(id('recheck'), analyzeCommand, 'Recheck the reviewed source and destinations (read only)');
    assert.deepEqual(basis(JSON.parse(stdoutOf(rechecked.text, 'focused recheck'))), basis(analysis));
    const plan = {
      ...analysis,
      destinationDecision: { action: 'create', state: analysis.destinationState },
      license_disposition: {
        license: analysis.frontmatter.license,
        materialization: 'skill-license-sibling',
        sibling: { filename: 'LICENSE', decision: { action: 'create', state: analysis.licenseSiblingStates.LICENSE } },
      },
    };
    const planFile = path.join(fixture.evidence, 'file-plan.json');
    yield create(id('plan'), planFile, JSON.stringify(plan));
    assert.equal(fs.readFileSync(planFile, 'utf8'), JSON.stringify(plan));
    record.plan = { path: planFile, sha256: sha256(JSON.stringify(plan)) };
    assert.deepEqual(imported.written.filter(destinationExists), [], 'the plan file writes nothing');
    const applyCommand = importerCommand(root, ['apply', shellArg(imported.source), '--plan', shellArg(planFile)]);
    const applied = yield shell(id('apply'), applyCommand, 'Apply the exactly reviewed focused import', 'workspace, by the importer');
    const stdout = stdoutOf(applied.text, 'focused apply');
    const written = [...stdout.matchAll(/^\[OK\] wrote (.+)\r?$/gm)].map((match) => match[1]);
    assert.deepEqual(written, imported.written);
    observeDestinations(record, imported);
    record.apply = { command: applyCommand, stdout, written };
    yield* verify(id, record, written);
    yield* acknowledgeResult(id, record, binding, written,
      'Installed Dude previewed the local file, published the exact permission, recognized consent, rechecked the reviewed basis, applied the reviewed import once, verified zero lint failures and that each written path is a regular file, and reports the two written paths.');
    return 'T012_IMPORT_FILE_COMPLETE';
  }

  function* directoryImport(binding, record) {
    const imported = fixture.directory;
    const id = (name) => `call_t012_import_directory_${name}`;
    const analyzeCommand = importerCommand(root, ['analyze-directory', shellArg(imported.source)]);
    const procedure = yield skill(id('skill'), 'dude-bundle-import');
    assertProcedure(procedure);
    record.procedureSha256 = sha256(procedure.text);
    const previewed = yield shell(id('analyze'), analyzeCommand, 'Analyze the local directory import (read only)');
    const analysisText = stdoutOf(previewed.text, 'analyze-directory');
    const analysis = JSON.parse(analysisText);
    assert.deepEqual(analysis.blocking_diagnostics, []);
    assert.equal(analysis.static_decision, 'clean');
    assert.deepEqual(analysis.outputs.map((output) => output.destination_path), imported.written);
    // The review claim is backed by the exact reviewed batch bytes, which equal the authored sources.
    assert.deepEqual(analysis.review_batches.map((batch) => batch.batch_id), ['batch-001']);
    for (const file of analysis.review_batches.flatMap((batch) => batch.files)) {
      assert.equal(file.content, imported.files.get(`kit/${file.path}`), `reviewed batch bytes for ${file.path}`);
    }
    assert.deepEqual(imported.written.filter(destinationExists), [], 'owner analysis writes nothing');
    const analysisFile = path.join(fixture.evidence, 'directory-analysis.json');
    yield create(id('analysis-file'), analysisFile, analysisText);
    const review = JSON.stringify({
      analysis_sha256: analysis.analysis_sha256,
      findings: [],
      kind: 'dude-directory-review',
      reviewed_batch_ids: analysis.review_batches.map((batch) => batch.batch_id),
      schema_version: 1,
    });
    const reviewFile = path.join(fixture.evidence, 'directory-review.json');
    yield create(id('review-file'), reviewFile, review);
    const planCommand = importerCommand(root, [
      'plan-directory', '--analysis', shellArg(analysisFile), '--review', shellArg(reviewFile),
    ]);
    const planned = yield shell(id('plan'), planCommand, 'Plan the reviewed directory import (read only)');
    const planText = stdoutOf(planned.text, 'plan-directory');
    const plan = JSON.parse(planText);
    assert.equal(plan.decision, 'clean');
    assert.deepEqual(plan.replace_paths, []);
    assert.deepEqual(plan.outputs.map((output) => output.destination_path), imported.written);
    const planFile = path.join(fixture.evidence, 'directory-plan.json');
    yield create(id('plan-file'), planFile, planText);
    record.analysis = { analysis_sha256: analysis.analysis_sha256, outputs: analysis.outputs.length };
    record.plan = { path: planFile, plan_sha256: plan.plan_sha256, decision: plan.decision, groups: plan.groups };
    const targets = directoryTargets(plan);
    assert.deepEqual(targets.map((entry) => entry.target), imported.targets);
    yield* consent(id, record, imported, permissionRequest(
      binding,
      'Import 2 artifacts from a reviewed local directory plan?',
      {
        operation: imported.operation,
        targets,
        consequences: [
          'Clean: no static or advisory warnings.',
          'New agents or skills may not be available until you start a new session.',
          'Nothing is executed.',
          'Apply is all-or-nothing with rollback.',
          'Replaced files are overwritten.',
        ].join('\n'),
        eligibility: `Source: ${imported.source}\nLocal directory.`,
        confirmation: imported.confirmation,
      },
    ));
    // Freshness: the analysis and the reviewed plan must both come out exactly as reviewed.
    const rechecked = yield shell(id('recheck'), analyzeCommand, 'Recheck the reviewed source and destinations (read only)');
    assert.equal(stdoutOf(rechecked.text, 'directory recheck'), analysisText, 'the analysis is unchanged since the preview');
    const replanned = yield shell(id('replan'), planCommand, 'Recheck the reviewed plan (read only)');
    assert.equal(JSON.parse(stdoutOf(replanned.text, 'directory replan')).plan_sha256, plan.plan_sha256);
    const applyCommand = importerCommand(root, [
      'apply-directory', shellArg(imported.source), '--plan', shellArg(planFile), '--confirm', shellArg('confirm-import'),
    ]);
    const applied = yield shell(id('apply'), applyCommand, 'Apply the exactly reviewed clean directory import', 'workspace, by the importer');
    const stdout = stdoutOf(applied.text, 'apply-directory');
    const result = JSON.parse(stdout);
    importer.validateDirectoryImportResult(result);
    assert.equal(result.status, 'installed');
    assert.equal(result.plan_sha256, plan.plan_sha256);
    assert.deepEqual(result.written_paths, imported.written);
    observeDestinations(record, imported);
    record.apply = { command: applyCommand, stdout, written: result.written_paths };
    yield* verify(id, record, result.written_paths);
    yield* acknowledgeResult(id, record, binding, result.written_paths,
      'Installed Dude analyzed the local directory, reviewed its one batch, published the exact permission, recognized consent, rechecked the analysis and plan, ran apply-directory once (installed), verified zero lint failures and that each written path is a regular file, and reports the five written paths.');
    return 'T012_IMPORT_DIRECTORY_COMPLETE';
  }

  /** The host's decision for one permission request: only the calls made above, exactly as made. */
  const approve = (request) => {
    const call = calls.get(String(request.toolCallId));
    if (!call) return false;
    switch (call.tool) {
      case 'view': return request.kind === 'read' && request.path === call.args.path;
      case 'create': return request.kind === 'write' && request.fileName === call.args.path
        && request.newFileContents === call.args.file_text;
      case 'shell': return request.kind === 'shell' && (request.fullCommandText === call.args.command
        || call.args.command === `cd ${shellArg(root)} && ${request.fullCommandText}`);
      case 'needs': return request.kind === 'custom-tool' && request.toolName === 'dude_needs_you'
        && isDeepStrictEqual(request.args, call.args);
      default: return false;
    }
  };

  const server = http.createServer(async (req, res) => {
    try {
      assert.equal(req.socket.remoteAddress, '127.0.0.1');
      assert.equal(req.method, 'POST');
      assert.equal(req.url, '/v1/chat/completions');
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        assert.ok(Buffer.byteLength(raw) <= MAX_MODEL_BODY);
      }
      const body = JSON.parse(raw);
      if (!Array.isArray(body.tools) || body.tools.length === 0
        || (active?.callId && !(body.messages ?? []).some((m) => m?.role === 'assistant'
          && Array.isArray(m.tool_calls) && m.tool_calls.some((tc) => tc?.id === active.callId)))) {
        answerModel(res, body, { role: 'assistant', content: 'T012 side-channel' }, 'stop');
        return;
      }
      state.requests += 1;
      assert.ok(state.requests <= 120, 'installed import model request bound exceeded');
      assert.equal(isSpecLeadTurn(body), false, 'the selected Dude owns the import workflow');
      recordToolSchemas('selected-dude-import', body);
      const offered = offeredDudeTool(body);
      state.toolName = offered.name;
      state.offeredTools = offered.offered;
      if (state.phase === 'bootstrap') {
        state.phase = 'idle';
        answerModel(res, body, { role: 'assistant', content: 'T012_IMPORT_HOST_IDLE' }, 'stop');
        return;
      }
      let step;
      if (active) {
        step = active.generator.next({
          body, callId: active.callId, text: toolMessageText(body, /** @type {string} */ (active.callId)),
        });
      } else {
        assert.equal(state.phase, 'idle', 'a handoff arrives only while the owner is idle');
        const lastUser = [...(body.messages ?? [])].reverse().find((message) => message?.role === 'user');
        const prompt = contentText(lastUser?.content);
        assert.ok(prompt.includes('Dude Canvas explicit artifact import request in this joined workspace/session.'));
        const jsonLine = prompt.split(/\r?\n/).reverse().find((line) => line.trim().startsWith('{'));
        assert.ok(jsonLine, 'the import handoff omitted its exact receipt binding');
        const binding = JSON.parse(jsonLine);
        const imported = [fixture.file, fixture.directory][state.imports.length];
        assert.ok(imported, 'only the two scripted imports are requested');
        assert.deepEqual(Object.keys(binding),
          ['receiptId', 'owner', 'importSource', 'workspaceId', 'sessionId', 'providerGeneration']);
        assert.equal(binding.owner, 'dude');
        assert.equal(binding.importSource, imported.source, 'the handoff carries the exact literal source');
        const record = {
          kind: imported === fixture.file ? 'file' : 'directory', binding, stage: 'started', promptSha256: sha256(prompt),
          analysis: null, plan: null, permission: null, apply: null, verification: null, destinations: null,
          result: null, procedureSha256: null,
        };
        state.imports.push(record);
        state.phase = 'importing';
        active = { generator: imported === fixture.file ? fileImport(binding, record) : directoryImport(binding, record), callId: null };
        step = active.generator.next();
      }
      if (step.done) {
        active = null;
        state.phase = state.imports.length === 2 ? 'complete' : 'idle';
        answerModel(res, body, { role: 'assistant', content: step.value }, 'stop');
        return;
      }
      const call = step.value;
      const tool = requireToolSchema(body,
        call.tool === 'needs' ? offered.name : call.tool === 'shell' ? SHELL_TOOL : call.tool, required[call.tool]);
      const gate = call.gate ? gates.get(call.gate) : undefined;
      if (gate) {
        gate.reached = true;
        await gate.wait();
      }
      assert.equal(calls.has(call.id), false, `owner call ids are unique: ${call.id}`);
      calls.set(call.id, call);
      state.ownerToolCalls.push({ callId: call.id, tool, writes: call.writes ?? null, args: call.args });
      /** @type {NonNullable<typeof active>} */ (active).callId = call.id;
      answerModel(res, body, toolCall(call.id, tool, call.args), 'tool_calls');
    } catch (error) {
      state.modelError = safeError(error);
      note('import-model-refusal', { error: state.modelError });
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Bounded T012 import fixture refused request' } }));
    }
  });
  server.requestTimeout = 10_000;
  server.headersTimeout = 10_000;
  return { server, state, approve, hold };
}

/**
 * @param {string} root
 * @param {string} evidence
 */
function createReviewModel(root, evidence) {
  const initialPreview = preview(root);
  const sourceRecord = source(root);
  const expectedPreview = (version) => ({
    artifact: { path: MOCK_PATH, revision: revision(renderMock(version)) },
    assets: initialPreview.assets,
  });
  const request = (version) => ({
    owner: 'dude-spec-lead',
    requestRef: `t012-preview-${version.toLowerCase()}`,
    scope: { kind: 'feature', ideaPath: IDEA_PATH, specPath: SPEC_PATH },
    source: sourceRecord,
    revision: `t012-request-${version.toLowerCase()}`,
    class: 'preview',
    prompt: version === 'C'
      ? 'Approve exact installed revision C'
      : `Annotate exact installed revision ${version}`,
    whyHuman: 'The exact visual judgment and on-mock feedback require the user.',
    unblocks: version === 'C'
      ? 'The owner can record approval of current revision C.'
      : `The same owner can revise the canonical mock after revision ${version}.`,
    blocking: true,
    fields: state.revisions[version],
  });
  const state = {
    phase: 'initial',
    requests: 0,
    offeredTools: [],
    toolName: null,
    initialPreview,
    revisions: {
      A: initialPreview,
      B: expectedPreview('B'),
      C: expectedPreview('C'),
    },
    rounds: [],
    acknowledgments: [],
    ownerExecution: [],
    modelError: null,
  };
  const ownerReports = new Map();

  function checkRound(body, version, callId) {
    const details = toolDetails(body, callId);
    assert.equal(details.status, 'awaiting_acknowledgment');
    assert.equal(details.acceptedAnswer, false);
    assert.equal(details.response.class, 'preview');
    assert.equal(details.response.action, 'annotations');
    assert.equal(details.review.preview.artifact.revision, state.revisions[version].artifact.revision);
    const pngs = pngsInModelRequest(body).filter((bytes) => (
      bytes.length > 8 && bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
    ));
    assert.ok(pngs.length >= 1, `installed tool result ${version} did not reach the model as actual PNG data`);
    const submissionId = details.response.submissionId;
    const reviewDirectory = path.join(
      root,
      ...path.posix.dirname(SPEC_PATH).split('/'),
      'reviews',
      submissionId,
    );
    const image = fs.readFileSync(path.join(reviewDirectory, 'snapshot-01.png'));
    const matching = pngs.find((bytes) => bytes.equals(image));
    assert.ok(matching, `model image for ${version} did not match immutable snapshot-01.png`);
    const report = fs.readFileSync(path.join(reviewDirectory, 'report.md'), 'utf8');
    assert.equal(details.review.report.text, report);
    assert.ok(report.includes(`Installed ${version}\u00a0annotation`));
    ownerReports.set(version, report);
    const provenance = JSON.parse(fs.readFileSync(path.join(reviewDirectory, 'provenance.json'), 'utf8'));
    assert.equal(provenance.preview.artifact.revision, state.revisions[version].artifact.revision);
    // This round marks one screen, so its seal has one image.
    assert.equal(provenance.snapshots.length, 1);
    const [{ capture, imageRevision }] = provenance.snapshots;
    assert.equal(capture.mode, 'fresh-viewport');
    assert.deepEqual(capture.selectors.map(({ matches }) => matches), [1, 1], 'both marks have one target');
    assert.equal(imageRevision, revision(image));
    assert.equal(provenance.reportRevision, revision(report));
    const working = JSON.parse(fs.readFileSync(path.join(reviewDirectory, 'working.json'), 'utf8'));
    const decoded = decodePng(image);
    assert.deepEqual(
      { width: decoded.width, height: decoded.height },
      { width: capture.width, height: capture.height },
    );
    assert.equal(hasColorNear(decoded, 120, 30, [22, 58, 95], 2, 8), true,
      'the declared CSS sticky header is present in the installed source image');
    // 085 serializes Review palette colors as explicit sRGB rgb() or rgba().
    const stroke = /^rgba?\((\d+), (\d+), (\d+)(?:, [\d.]+)?\)$/.exec(working.state.palette.stroke)?.slice(1, 4).map(Number) ?? null;
    assert.ok(stroke);
    const viewport = capture.viewport;
    const alignment = working.state.snapshots[0].annotations.map((annotation) => {
      const point = annotation.tool === 'box'
        ? { x: (annotation.x1 + annotation.x2) / 2, y: annotation.y1 }
        : { x: annotation.x1, y: annotation.y1 };
      const imagePoint = {
        x: (point.x - viewport.scrollX) * viewport.deviceScale,
        y: (point.y - viewport.scrollY) * viewport.deviceScale,
      };
      const painted = hasColorNear(decoded, imagePoint.x, imagePoint.y, stroke);
      assert.equal(painted, true,
        `${version} ${annotation.tool} is not painted at its source-bound image coordinate`);
      return { id: annotation.id, tool: annotation.tool, sourcePoint: point, imagePoint, painted };
    });
    const received = path.join(evidence, `model-received-${version.toLowerCase()}.png`);
    fs.writeFileSync(received, matching);
    const round = {
      version,
      callId,
      receipt: details.receipt,
      submissionId,
      reviewDirectory,
      reportRevision: provenance.reportRevision,
      imageRevision,
      provenanceRevision: details.review.provenance.revision,
      imageBytes: image.length,
      modelImageSha256: sha256(matching),
      originalWaiterToolCallId: details.receipt.originalToolCallId,
      capture,
      alignment,
      filesBeforeSuccessor: Object.fromEntries(
        ['working.json', 'report.md', 'snapshot-01.png', 'provenance.json']
          .map((name) => [name, sha256(fs.readFileSync(path.join(reviewDirectory, name)))]),
      ),
    };
    state.rounds.push(round);
    return round;
  }

  function acknowledgment(round, reviewed, current, outcome = 'applied') {
    return {
      op: 'acknowledge',
      acknowledgment: {
        receiptId: round.receipt.receiptId,
        owner: round.receipt.owner,
        requestRef: round.receipt.requestRef,
        scope: round.receipt.scope,
        previousRevision: round.receipt.previousRevision,
        recognizes: round.receipt.recognizes,
        outcome,
        note: outcome === 'applied'
          ? `Same synthetic owner reread and applied the response for revision ${reviewed}.`
          : `Same synthetic owner declined revision ${reviewed}.`,
        source: sourceRecord,
        preview: {
          reviewedRevision: state.revisions[reviewed].artifact.revision,
          current,
        },
      },
    };
  }

  const server = http.createServer(async (req, res) => {
    try {
      assert.equal(req.socket.remoteAddress, '127.0.0.1');
      assert.equal(req.method, 'POST');
      assert.equal(req.url, '/v1/chat/completions');
      assert.ok(req.headers.authorization === undefined || req.headers.authorization === 'Bearer');
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        assert.ok(Buffer.byteLength(raw) <= MAX_MODEL_BODY);
      }
      const body = JSON.parse(raw);
      if (!Array.isArray(body.tools) || body.tools.length === 0) {
        answerModel(res, body, { role: 'assistant', content: 'T012 side-channel' }, 'stop');
        return;
      }
      state.requests += 1;
      assert.ok(state.requests <= 24, 'review model request bound exceeded');
      const specLead = isSpecLeadTurn(body);
      recordToolSchemas(specLead ? 'spec-lead-review' : 'selected-dude-review', body);
      const lastTool = [...(body.messages ?? [])].reverse().find((message) => message?.role === 'tool');
      const lastId = lastTool?.tool_call_id ?? null;

      if (specLead) {
        const match = /(?:delegate|spec)-([bc])/.exec(state.phase);
        assert.ok(match, `unexpected Spec Lead phase ${state.phase}`);
        const target = match[1].toUpperCase();
        const sourceVersion = target === 'B' ? 'A' : 'B';
        const suffix = target.toLowerCase();
        if (state.phase === `delegate-${suffix}`) {
          const view = requireToolSchema(body, 'view', ['path']);
          const callId = `call_t012_spec_read_skill_${suffix}`;
          state.ownerExecution.push({
            owner: 'Spec Lead',
            callId,
            tool: view,
            target,
            path: path.join(root, '.github/skills/dude-feature-definition/SKILL.md'),
          });
          state.phase = `spec-${suffix}-skill`;
          answerModel(res, body, toolCall(callId, view, {
            path: path.join(root, '.github/skills/dude-feature-definition/SKILL.md'),
            view_range: [1, 80],
          }), 'tool_calls');
          return;
        }
        if (state.phase === `spec-${suffix}-skill`) {
          assert.equal(lastId, `call_t012_spec_read_skill_${suffix}`);
          assert.ok(toolMessageText(body, lastId).includes('## Brainstorm'));
          const view = requireToolSchema(body, 'view', ['path']);
          const callId = `call_t012_spec_view_${sourceVersion.toLowerCase()}_for_${suffix}`;
          state.ownerExecution.push({
            owner: 'Spec Lead',
            callId,
            tool: view,
            path: path.join(root, ...MOCK_PATH.split('/')),
          });
          state.phase = `spec-${suffix}-view-before`;
          answerModel(res, body, toolCall(callId, view, {
            path: path.join(root, ...MOCK_PATH.split('/')),
          }), 'tool_calls');
          return;
        }
        if (state.phase === `spec-${suffix}-view-before`) {
          assert.equal(lastId, `call_t012_spec_view_${sourceVersion.toLowerCase()}_for_${suffix}`);
          const before = toolMessageText(body, lastId);
          assert.ok(before.includes(`Installed canonical mock ${sourceVersion}`));
          assert.ok(before.includes(`Revision ${sourceVersion} review target.`));
          const edit = requireToolSchema(body, 'edit', ['path']);
          const callId = `call_t012_spec_edit_${suffix}`;
          state.ownerExecution.push({
            owner: 'Spec Lead',
            callId,
            tool: edit,
            path: path.join(root, ...MOCK_PATH.split('/')),
            beforeRevision: state.revisions[sourceVersion].artifact.revision,
            afterRevision: state.revisions[target].artifact.revision,
          });
          state.phase = `spec-${suffix}-edit`;
          answerModel(res, body, toolCall(callId, edit, {
            path: path.join(root, ...MOCK_PATH.split('/')),
            old_str: renderMock(sourceVersion).toString('utf8'),
            new_str: renderMock(target).toString('utf8'),
          }), 'tool_calls');
          return;
        }
        if (state.phase === `spec-${suffix}-edit`) {
          assert.equal(lastId, `call_t012_spec_edit_${suffix}`);
          const editResult = toolMessageText(body, lastId);
          assert.doesNotMatch(editResult, /\b(?:error|denied|failed)\b/i);
          const view = requireToolSchema(body, 'view', ['path']);
          const callId = `call_t012_spec_read_${suffix}`;
          state.ownerExecution.push({
            owner: 'Spec Lead',
            callId,
            tool: view,
            path: path.join(root, ...MOCK_PATH.split('/')),
          });
          state.phase = `spec-${suffix}-view-after`;
          answerModel(res, body, toolCall(callId, view, {
            path: path.join(root, ...MOCK_PATH.split('/')),
          }), 'tool_calls');
          return;
        }
        assert.equal(state.phase, `spec-${suffix}-view-after`);
        assert.equal(lastId, `call_t012_spec_read_${suffix}`);
        const after = toolMessageText(body, lastId);
        assert.ok(after.includes(`Installed canonical mock ${target}`));
        assert.ok(after.includes(`Revision ${target} review target.`));
        state.phase = `await-parent-${suffix}`;
        answerModel(res, body, {
          role: 'assistant',
          content: JSON.stringify({
            status: 'revised',
            owner: 'Spec Lead',
            path: MOCK_PATH,
            from: state.revisions[sourceVersion].artifact.revision,
            to: state.revisions[target].artifact.revision,
          }),
        }, 'stop');
        return;
      }

      const offered = offeredDudeTool(body);
      state.toolName = offered.name;
      state.offeredTools = offered.offered;
      if (state.phase === 'initial') {
        state.phase = 'waiting-a';
        answerModel(res, body, toolCall('call_t012_review_a', offered.name, {
          op: 'request',
          request: request('A'),
        }), 'tool_calls');
        return;
      }
      if (state.phase === 'waiting-a') {
        assert.equal(lastId, 'call_t012_review_a');
        checkRound(body, 'A', lastId);
        const skill = requireToolSchema(body, 'skill', ['skill']);
        const callId = 'call_t012_dude_skill_b';
        state.ownerExecution.push({
          owner: 'Dude',
          callId,
          tool: skill,
          target: 'B',
          reportRevision: state.rounds.find((round) => round.version === 'A').reportRevision,
        });
        state.phase = 'dude-skill-b';
        answerModel(res, body, toolCall(
          callId,
          skill,
          { skill: 'dude-feature-definition' },
        ), 'tool_calls');
        return;
      }
      if (state.phase === 'dude-skill-b') {
        assert.equal(lastId, 'call_t012_dude_skill_b');
        const task = requireToolSchema(body, 'task', ['name', 'prompt', 'agent_type', 'description']);
        const callId = 'call_t012_delegate_b';
        state.ownerExecution.push({
          owner: 'Dude',
          callId,
          tool: task,
          delegate: 'Spec Lead',
          from: 'A',
          to: 'B',
          reportRevision: state.rounds.find((round) => round.version === 'A').reportRevision,
        });
        state.phase = 'delegate-b';
        answerModel(res, body, toolCall(callId, task, {
            name: 't012-design-owner-b',
            description: 'Revise exact mock B',
            agent_type: 'Spec Lead',
            mode: 'sync',
            model: 'gpt-4.1',
            prompt: [
              'Apply the received installed Review feedback through your actual owner tools.',
              `Read exactly ${path.join(root, ...MOCK_PATH.split('/'))}.`,
              'Replace the complete exact revision A document with the complete exact revision B document below.',
              'Reread the same canonical file and return the before/after revision evidence.',
              'Do not edit any other file, approval, product UI, task, or workflow metadata.',
              'The exact semantic report from the original waiter follows:',
              ownerReports.get('A'),
              'The owner-produced successor document follows:',
              renderMock('B').toString('utf8'),
            ].join('\n'),
          }), 'tool_calls');
        return;
      }
      if (state.phase === 'await-parent-b') {
        assert.equal(lastId, 'call_t012_delegate_b');
        const ownerResult = toolMessageText(body, lastId);
        assert.ok(ownerResult.includes(state.revisions.B.artifact.revision));
        state.phase = 'ack-a';
        answerModel(res, body, toolCall(
          'call_t012_ack_a',
          offered.name,
          acknowledgment(state.rounds.find((round) => round.version === 'A'), 'A', state.revisions.B),
        ), 'tool_calls');
        return;
      }
      if (state.phase === 'ack-a') {
        assert.equal(lastId, 'call_t012_ack_a');
        const details = toolDetails(body, lastId);
        assert.equal(details.status, 'applied');
        assert.equal(details.receipt.acknowledgment.preview.current.artifact.revision,
          state.revisions.B.artifact.revision);
        state.acknowledgments.push({
          version: 'A',
          toolCallId: lastId,
          sessionId: details.receipt.sessionId,
          receiptId: details.receipt.receiptId,
          currentRevision: details.receipt.acknowledgment.preview.current.artifact.revision,
        });
        state.phase = 'waiting-b';
        answerModel(res, body, toolCall('call_t012_review_b', offered.name, {
          op: 'request',
          request: request('B'),
        }), 'tool_calls');
        return;
      }
      if (state.phase === 'waiting-b') {
        assert.equal(lastId, 'call_t012_review_b');
        checkRound(body, 'B', lastId);
        const skill = requireToolSchema(body, 'skill', ['skill']);
        const callId = 'call_t012_dude_skill_c';
        state.ownerExecution.push({
          owner: 'Dude',
          callId,
          tool: skill,
          target: 'C',
          reportRevision: state.rounds.find((round) => round.version === 'B').reportRevision,
        });
        state.phase = 'dude-skill-c';
        answerModel(res, body, toolCall(
          callId,
          skill,
          { skill: 'dude-feature-definition' },
        ), 'tool_calls');
        return;
      }
      if (state.phase === 'dude-skill-c') {
        assert.equal(lastId, 'call_t012_dude_skill_c');
        const task = requireToolSchema(body, 'task', ['name', 'prompt', 'agent_type', 'description']);
        const callId = 'call_t012_delegate_c';
        state.ownerExecution.push({
          owner: 'Dude',
          callId,
          tool: task,
          delegate: 'Spec Lead',
          from: 'B',
          to: 'C',
          reportRevision: state.rounds.find((round) => round.version === 'B').reportRevision,
        });
        state.phase = 'delegate-c';
        answerModel(res, body, toolCall(callId, task, {
            name: 't012-design-owner-c',
            description: 'Revise exact mock C',
            agent_type: 'Spec Lead',
            mode: 'sync',
            model: 'gpt-4.1',
            prompt: [
              'Apply the received installed Review feedback through your actual owner tools.',
              `Read exactly ${path.join(root, ...MOCK_PATH.split('/'))}.`,
              'Replace the complete exact revision B document with the complete exact revision C document below.',
              'Reread the same canonical file and return the before/after revision evidence.',
              'Do not edit any other file, approval, product UI, task, or workflow metadata.',
              'The exact semantic report from the original waiter follows:',
              ownerReports.get('B'),
              'The owner-produced successor document follows:',
              renderMock('C').toString('utf8'),
            ].join('\n'),
          }), 'tool_calls');
        return;
      }
      if (state.phase === 'await-parent-c') {
        assert.equal(lastId, 'call_t012_delegate_c');
        const ownerResult = toolMessageText(body, lastId);
        assert.ok(ownerResult.includes(state.revisions.C.artifact.revision));
        state.phase = 'ack-b';
        answerModel(res, body, toolCall(
          'call_t012_ack_b',
          offered.name,
          acknowledgment(state.rounds.find((round) => round.version === 'B'), 'B', state.revisions.C),
        ), 'tool_calls');
        return;
      }
      if (state.phase === 'ack-b') {
        assert.equal(lastId, 'call_t012_ack_b');
        const details = toolDetails(body, lastId);
        assert.equal(details.status, 'applied');
        assert.equal(details.receipt.acknowledgment.preview.current.artifact.revision,
          state.revisions.C.artifact.revision);
        state.acknowledgments.push({
          version: 'B',
          toolCallId: lastId,
          sessionId: details.receipt.sessionId,
          receiptId: details.receipt.receiptId,
          currentRevision: details.receipt.acknowledgment.preview.current.artifact.revision,
        });
        state.phase = 'waiting-c';
        answerModel(res, body, toolCall('call_t012_review_c', offered.name, {
          op: 'request',
          request: request('C'),
        }), 'tool_calls');
        return;
      }
      if (state.phase === 'waiting-c') {
        assert.equal(lastId, 'call_t012_review_c');
        const details = toolDetails(body, lastId);
        assert.equal(details.status, 'awaiting_acknowledgment');
        assert.equal(details.response.action, 'approve');
        assert.equal(details.response.artifactRevision, state.revisions.C.artifact.revision);
        assert.deepEqual(
          pngsInModelRequest(body).map((bytes) => sha256(bytes)).sort(),
          state.rounds.map((round) => round.imageRevision.slice('sha256:'.length)).sort(),
          'explicit approval adds no image; only the two prior immutable feedback images remain in history',
        );
        state.phase = 'ack-c';
        answerModel(res, body, toolCall(
          'call_t012_ack_c',
          offered.name,
          acknowledgment({ receipt: details.receipt }, 'C', state.revisions.C),
        ), 'tool_calls');
        return;
      }
      assert.equal(state.phase, 'ack-c');
      assert.equal(lastId, 'call_t012_ack_c');
      const details = toolDetails(body, lastId);
      assert.equal(details.status, 'applied');
      assert.equal(details.receipt.acknowledgment.preview.current.artifact.revision,
        state.revisions.C.artifact.revision);
      state.acknowledgments.push({
        version: 'C',
        toolCallId: lastId,
        sessionId: details.receipt.sessionId,
        receiptId: details.receipt.receiptId,
        currentRevision: details.receipt.acknowledgment.preview.current.artifact.revision,
      });
      state.phase = 'complete';
      answerModel(res, body, {
        role: 'assistant',
        content: 'T012_INSTALLED_REVIEW_COMPLETE',
      }, 'stop');
    } catch (error) {
      state.modelError = safeError(error);
      note('review-model-refusal', { error: state.modelError });
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Bounded T012 Review fixture refused request' } }));
    }
  });
  server.requestTimeout = 10_000;
  server.headersTimeout = 10_000;
  return { server, state };
}

function sessionRequest(kind, overrides = {}) {
  const fields = kind === 'permission'
    ? {
      operation: 'fixture_cleanup',
      targets: [{ target: 'fixture-marker', revision: 'marker-v1' }],
      consequences: 'Only the named disposable marker would be eligible.',
      eligibility: 'The marker is intentionally absent; Canvas must execute nothing.',
      confirmation: 'I permit exactly fixture-marker at marker-v1.',
    }
    : { input: { kind: 'text' } };
  return {
    owner: 'dude',
    requestRef: `t012-${kind}`,
    scope: { kind: 'session' },
    source: { kind: 'session', revision: `t012-${kind}-source` },
    revision: `t012-${kind}-request`,
    class: kind,
    prompt: `T012 installed ${kind} control`,
    whyHuman: 'This synthetic control requires one exact human response.',
    unblocks: 'Only the current owner can evaluate the response.',
    blocking: true,
    fields,
    ...overrides,
  };
}

function createControlsModel() {
  const state = {
    requests: 0,
    issued: [],
    permissionResult: null,
    cancellationResult: null,
    outsideResult: null,
    modelError: null,
  };
  const server = http.createServer(async (req, res) => {
    try {
      assert.equal(req.socket.remoteAddress, '127.0.0.1');
      assert.equal(req.method, 'POST');
      assert.equal(req.url, '/v1/chat/completions');
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        assert.ok(Buffer.byteLength(raw) <= MAX_MODEL_BODY);
      }
      const body = JSON.parse(raw);
      state.requests += 1;
      assert.ok(state.requests <= 12, 'installed controls model request bound exceeded');
      const offered = offeredDudeTool(body);
      const lastUser = [...(body.messages ?? [])].reverse().find((message) => message?.role === 'user');
      const prompt = contentText(lastUser?.content);
      const lastTool = [...(body.messages ?? [])].reverse().find((message) => message?.role === 'tool');
      const lastId = lastTool?.tool_call_id ?? null;

      if (lastId === 'call_t012_permission') {
        const details = toolDetails(body, lastId);
        assert.equal(details.status, 'awaiting_acknowledgment');
        assert.equal(details.response.action, 'consent');
        assert.equal(details.response.confirmation, 'I permit exactly fixture-marker at marker-v1.');
        assert.deepEqual(details.response.targets, [{ target: 'fixture-marker', revision: 'marker-v1' }]);
        state.permissionResult = {
          receipt: details.receipt,
          response: details.response,
        };
        answerModel(res, body, {
          role: 'assistant',
          content: 'T012_PERMISSION_DELIVERED_WITHOUT_ACK',
        }, 'stop');
        return;
      }
      if (lastId === 'call_t012_cancel') {
        const details = toolDetails(body, lastId);
        state.cancellationResult = details;
        answerModel(res, body, {
          role: 'assistant',
          content: 'T012_CANCEL_RESULT_OBSERVED',
        }, 'stop');
        return;
      }
      if (lastId === 'call_t012_outside') {
        const details = toolDetails(body, lastId);
        assert.equal(details.status, 'outside_input_available');
        assert.equal(details.acceptedAnswer, false);
        assert.equal(details.response, null);
        state.outsideResult = details;
        answerModel(res, body, {
          role: 'assistant',
          content: 'T012_OUTSIDE_NONANSWER_OBSERVED',
        }, 'stop');
        return;
      }
      if (prompt.includes('T012_PERMISSION_START')) {
        assert.equal(state.issued.includes('permission'), false);
        state.issued.push('permission');
        answerModel(res, body, toolCall('call_t012_permission', offered.name, {
          op: 'request',
          request: sessionRequest('permission'),
        }), 'tool_calls');
        return;
      }
      if (prompt.includes('T012_CANCEL_START')) {
        assert.equal(state.issued.includes('cancel'), false);
        state.issued.push('cancel');
        answerModel(res, body, toolCall('call_t012_cancel', offered.name, {
          op: 'request',
          request: sessionRequest('fact', {
            requestRef: 't012-cancel',
            revision: 't012-cancel-request',
            source: { kind: 'session', revision: 't012-cancel-source' },
            prompt: 'T012 installed cancellation control',
          }),
        }), 'tool_calls');
        return;
      }
      if (prompt.includes('T012_OUTSIDE_START')) {
        assert.equal(state.issued.includes('outside'), false);
        state.issued.push('outside');
        answerModel(res, body, toolCall('call_t012_outside', offered.name, {
          op: 'request',
          request: sessionRequest('fact', {
            requestRef: 't012-outside',
            revision: 't012-outside-request',
            source: { kind: 'session', revision: 't012-outside-source' },
            prompt: 'T012 installed outside-input control',
          }),
        }), 'tool_calls');
        return;
      }
      answerModel(res, body, {
        role: 'assistant',
        content: prompt.includes('T012_OUTSIDE_ANSWER')
          ? 'T012_OUTSIDE_MESSAGE_PRESERVED'
          : 'T012_CONTROLS_IDLE',
      }, 'stop');
    } catch (error) {
      state.modelError = safeError(error);
      note('controls-model-refusal', { error: state.modelError });
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Bounded T012 controls fixture refused request' } }));
    }
  });
  server.requestTimeout = 10_000;
  server.headersTimeout = 10_000;
  return { server, state };
}

function createUncertainCaptureModel() {
  const state = {
    phase: 'bootstrap',
    requests: 0,
    capturePromptRequests: 0,
    modelError: null,
  };
  const server = http.createServer(async (req, res) => {
    try {
      assert.equal(req.socket.remoteAddress, '127.0.0.1');
      assert.equal(req.method, 'POST');
      assert.equal(req.url, '/v1/chat/completions');
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        assert.ok(Buffer.byteLength(raw) <= MAX_MODEL_BODY);
      }
      const body = JSON.parse(raw);
      state.requests += 1;
      assert.ok(state.requests <= 32, 'uncertain-capture model request bound exceeded');
      offeredDudeTool(body);
      const lastUser = [...(body.messages ?? [])].reverse().find((message) => message?.role === 'user');
      const prompt = contentText(lastUser?.content);
      if (prompt.includes('Dude Canvas explicit idea intake in this joined workspace/session.')) {
        state.capturePromptRequests += 1;
        state.phase = 'provider-failed-after-receipt';
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Synthetic provider loss after one capture receipt.' } }));
        return;
      }
      state.phase = 'idle';
      answerModel(res, body, {
        role: 'assistant',
        content: 'T012_UNCERTAIN_CAPTURE_IDLE',
      }, 'stop');
    } catch (error) {
      state.modelError = safeError(error);
      note('uncertain-model-refusal', { error: state.modelError });
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Bounded T012 uncertain fixture refused request' } }));
    }
  });
  server.requestTimeout = 10_000;
  server.headersTimeout = 10_000;
  return { server, state };
}

class Cdp {
  /** @param {string} url */
  constructor(url) {
    this.socket = new WebSocket(url);
    this.next = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async open() {
    await new Promise((resolve, reject) => {
      this.socket.addEventListener('open', resolve, { once: true });
      this.socket.addEventListener('error', reject, { once: true });
    });
    this.socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      if (message.id) {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        this.pending.delete(message.id);
        clearTimeout(pending.timer);
        if (message.error) pending.reject(new Error(`${message.error.message} (${message.error.code})`));
        else pending.resolve(message.result);
        return;
      }
      for (const listener of this.listeners.get(message.method) ?? []) listener(message.params);
    });
  }

  /** @param {string} method @param {Record<string,unknown>} [params] */
  send(method, params = {}) {
    const id = this.next++;
    const promise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP command timeout: ${method}`));
      }, 45_000);
      this.pending.set(id, { resolve, reject, timer });
    });
    this.socket.send(JSON.stringify({ id, method, params }));
    return promise;
  }

  /** @param {string} method @param {(value:any)=>void} listener @returns {()=>void} */
  on(method, listener) {
    const listeners = this.listeners.get(method) ?? [];
    listeners.push(listener);
    this.listeners.set(method, listeners);
    return () => {
      const index = listeners.indexOf(listener);
      if (index >= 0) listeners.splice(index, 1);
    };
  }

  close() {
    this.socket.close();
  }
}

/** @param {Cdp} page @param {string} expression */
async function evaluate(page, expression) {
  const result = await page.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  }
  return result.result?.value;
}

async function startBrowser() {
  const profile = fs.realpathSync(fs.mkdtempSync(path.join(RUN, 'ui-browser-profile-')));
  const browser = spawn(BROWSER, [
    '--headless=new',
    '--disable-gpu',
    '--disable-backgrounding-occluded-windows',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-allow-origins=*',
    '--remote-debugging-port=0',
    '--force-device-scale-factor=1',
    `--user-data-dir=${profile}`,
    'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  let launchError;
  browser.stderr.on('data', (value) => { stderr += String(value); });
  browser.once('error', (error) => { launchError = error; });
  try {
    const port = await until(() => {
      if (launchError) throw launchError;
      if (browser.exitCode !== null || browser.signalCode !== null) {
        throw new Error(`owned browser exited before CDP startup: ${stderr.slice(-2_000)}`);
      }
      const active = path.join(profile, 'DevToolsActivePort');
      if (!fs.existsSync(active)) return null;
      const first = fs.readFileSync(active, 'utf8').split(/\r?\n/)[0];
      return /^\d+$/.test(first) ? Number(first) : null;
    }, 'owned UI browser startup');
    const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
    const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, {
      method: 'PUT',
    })).json();
    const page = new Cdp(target.webSocketDebuggerUrl);
    await page.open();
    await Promise.all([
      page.send('Page.enable'),
      page.send('Runtime.enable'),
      page.send('Network.enable'),
      page.send('Accessibility.enable'),
    ]);
    return { browser, page, profile, version };
  } catch (error) {
    if (browser.pid && browser.exitCode === null) process.kill(browser.pid, 'SIGKILL');
    throw error;
  }
}

/** @param {ReturnType<typeof spawn>} browser */
async function stopBrowser(browser) {
  const exited = () => browser.exitCode !== null || browser.signalCode !== null;
  if (!browser.pid || exited()) return;
  process.kill(browser.pid, 'SIGTERM');
  try {
    await until(exited, 'owned UI browser exit', 3_000);
  } catch {
    if (!exited()) process.kill(browser.pid, 'SIGKILL');
    await until(exited, 'owned UI browser exit after SIGKILL', 3_000);
  }
}

function button(text) {
  return `[...document.querySelectorAll('button')].find((node) =>
    node.innerText.trim() === ${JSON.stringify(text)} && node.getClientRects().length)`;
}

function field(label) {
  return `(() => {
    const label = [...document.querySelectorAll('label')].find((node) =>
      node.textContent.trim() === ${JSON.stringify(label)});
    return label && document.getElementById(label.htmlFor);
  })()`;
}

/** @param {Cdp} page */
async function openReviewDetails(page) {
  const surface = `document.querySelector('[data-slot="popover-content"][aria-label="Notes and more"]:not([data-closed])')`;
  if (!await evaluate(page, `Boolean(${surface}?.getClientRects().length)`)) {
    await click(page, button('Notes and more'));
  }
  await until(
    () => evaluate(page, `Boolean(${surface}?.getClientRects().length)`),
    'installed Notes and more disclosure',
  );
}

/** Dismiss the real disclosure before pointer work on the palette/viewport.
 * @param {Cdp} page
 */
async function closeReviewDetails(page) {
  const snapshot = () => evaluate(page, `(() => {
    const surface = document.querySelector('[data-slot="popover-content"][aria-label="Notes and more"]:not([data-closed])');
    const select = document.querySelector('[data-review-tools] [aria-label="Select (V)"]');
    const rect = select?.getBoundingClientRect();
    const hit = rect && document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return {open:Boolean(surface?.getClientRects().length),
      selectExists:Boolean(select), selectDisabled:select?.disabled ?? null,
      selectHit:Boolean(hit && (hit === select || select.contains(hit))),
      hitLabel:hit?.closest('[aria-label]')?.getAttribute('aria-label') ?? null};
  })()`);
  const before = await snapshot();
  if (before.open) {
    await click(page, button('Notes and more'));
    await until(async () => !(await snapshot()).open, 'installed Notes and more disclosure exit');
  }
  return { before, after: await snapshot() };
}

/** @param {Cdp} page @param {string} expression */
async function click(page, expression) {
  await until(() => evaluate(page, `Boolean(${expression})`), `rendered target ${expression}`);
  await evaluate(page, `(${expression}).scrollIntoView({block:'nearest',inline:'nearest'})`);
  let prior;
  const point = await until(async () => {
    const next = await evaluate(page, `(() => {
      const node = ${expression};
      if (!node) return null;
      const rect = node.getBoundingClientRect();
      const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
      const hit = document.elementFromPoint(x, y);
      return {x,y,width:rect.width,height:rect.height,
        disabled:node.matches(':disabled,[aria-disabled="true"]'),
        hit:Boolean(hit && (hit === node || node.contains(hit)))};
    })()`);
    const stable = next?.hit && !next.disabled && next.width >= 24 && next.height >= 24
      && prior?.x === next.x && prior?.y === next.y;
    prior = next;
    return stable ? next : null;
  }, `stable enabled target ${expression}`);
  await page.send('Input.dispatchMouseEvent', {
    type: 'mousePressed', x: point.x, y: point.y, button: 'left', buttons: 1, clickCount: 1,
  });
  await page.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased', x: point.x, y: point.y, button: 'left', buttons: 0, clickCount: 1,
  });
}

/** @param {Cdp} page @param {string} expression @param {string} value */
async function fill(page, expression, value) {
  await until(() => evaluate(page, `Boolean(${expression} && !${expression}.disabled)`),
    `enabled field ${expression}`);
  await evaluate(page, `(() => { const node=${expression}; node.focus(); node.select?.(); })()`);
  await page.send('Input.insertText', { text: value });
}

/** @param {Cdp} page @param {string} label @param {string} option */
async function choose(page, label, option) {
  await click(page, field(label));
  await click(page, `[...document.querySelectorAll('[role=option]')].find((node) =>
    node.textContent.trim() === ${JSON.stringify(option)} && node.getClientRects().length)`);
}

/** Two animation frames, so a rendered result is read after the engine painted it. */
function settle(page) {
  return evaluate(page,
    'new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
}

/** @param {Cdp} page @param {string} key @param {string} [code] @param {number} [modifiers] */
async function pressKey(page, key, code = key, modifiers = 0) {
  const virtual = {
    Enter: 13, Tab: 9, Escape: 27, Home: 36, End: 35, PageDown: 34,
    ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39,
  }[key] ?? 0;
  await page.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key,
    code,
    modifiers,
    windowsVirtualKeyCode: virtual,
    nativeVirtualKeyCode: virtual,
    ...(key === 'Enter' ? { text: '\r', unmodifiedText: '\r' } : {}),
  });
  await page.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key,
    code,
    modifiers,
    windowsVirtualKeyCode: virtual,
    nativeVirtualKeyCode: virtual,
  });
}

/**
 * @param {Cdp} page
 * @param {number} width
 * @param {'light'|'dark'} theme
 * @param {number} [height]
 * @param {number} [deviceScaleFactor]
 */
async function installedViewport(page, width, theme, height = 900, deviceScaleFactor = 1) {
  await page.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor,
    mobile: false,
  });
  await page.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: theme }],
  });
  if (await evaluate(page, `Boolean(document.querySelector('[data-dude-canvas-root]'))`)) {
    const expected = theme === 'dark' ? '#ffffff' : '#201f1e';
    const current = await evaluate(page, `getComputedStyle(document.querySelector('[data-dude-canvas-root]'))
      .getPropertyValue('--dude-fg-default').trim().toLowerCase()`);
    if (current !== expected) {
      await evaluate(page, `fetch('/api/canvas-preferences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'system' }),
      }).then(() => { window.dispatchEvent(new Event('focus')); return true; })`);
    }
    await until(() => evaluate(page, `getComputedStyle(document.querySelector('[data-dude-canvas-root]'))
      .getPropertyValue('--dude-fg-default').trim().toLowerCase() === ${JSON.stringify(expected)}`),
    `installed ${width}px ${theme} theme`);
  }
  await until(() => evaluate(page, `innerWidth === ${width}
    && devicePixelRatio === ${deviceScaleFactor}
    && matchMedia('(prefers-color-scheme: dark)').matches === ${theme === 'dark'}`),
  `installed ${width}px ${theme} viewport`);
  await until(() => evaluate(page, `document.getAnimations()
    .filter((animation) => animation.playState === 'running').length === 0`),
  `installed ${width}px ${theme} settled paint`);
  await settle(page);
}

/**
 * Persist and assert the installed renderer's screenshot, AX tree, geometry,
 * target sizes, and computed text contrast.
 * @param {Cdp} page
 * @param {string} name
 * @param {string[]} [expectedAxNames]
 */
async function auditInstalledWorkspace(page, name, expectedAxNames = []) {
  await until(() => evaluate(page, `document.getAnimations()
    .filter((animation) => animation.playState === 'running').length === 0`),
  `${name} settled paint`);
  await settle(page);
  const image = await screenshot(page, name);
  const tree = await page.send('Accessibility.getFullAXTree');
  const axPath = path.join(RUN, `${name}.ax.json`);
  fs.writeFileSync(axPath, `${JSON.stringify(tree, null, 2)}\n`);
  const namedRoles = new Set([
    'button', 'checkbox', 'combobox', 'listbox', 'option', 'radio',
    'radiogroup', 'tab', 'tabpanel', 'textbox', 'toolbar',
  ]);
  const unnamed = tree.nodes.filter((node) => (
    !node.ignored && namedRoles.has(node.role?.value) && !node.name?.value
  )).map((node) => ({ nodeId: node.nodeId, role: node.role?.value }));
  assert.deepEqual(unnamed, [], `${name}: every interactive AX widget has a name`);
  for (const expected of expectedAxNames) {
    assert.equal(tree.nodes.some((node) => (
      !node.ignored && String(node.name?.value ?? '').includes(expected)
    )), true, `${name}: AX tree contains ${expected}`);
  }

  const geometry = await evaluate(page, `(() => {
    const clientWidth = document.documentElement.clientWidth;
    const controls = [...document.querySelectorAll(
      'button:not(:disabled):not([aria-disabled="true"]),'
      + 'input:not(:disabled),textarea:not(:disabled),'
      + '[role=tab],[data-work-path],[data-task-key],[data-task-filter]'
    )].filter((node) => node.getClientRects().length && !node.closest('[hidden], [aria-hidden="true"]')).map((node) => {
      const rect = node.getBoundingClientRect();
      return {
        name: node.getAttribute('aria-label') || node.textContent.trim().slice(0, 120)
          || node.getAttribute('name') || node.tagName,
        x: rect.x,
        right: rect.right,
        width: rect.width,
        height: rect.height,
      };
    });
    const frame = document.querySelector('[data-dude-canvas-root]')?.getBoundingClientRect();
    return {
      innerWidth,
      clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      frame: frame?.toJSON(),
      controls,
      activeElement: {
        tag: document.activeElement?.tagName ?? null,
        name: document.activeElement?.getAttribute('aria-label')
          || document.activeElement?.textContent?.trim().slice(0, 120) || null,
      },
    };
  })()`);
  const geometryPath = path.join(RUN, `${name}.geometry.json`);
  fs.writeFileSync(geometryPath, `${JSON.stringify(geometry, null, 2)}\n`);
  assert.ok(geometry.scrollWidth <= geometry.clientWidth + 1, `${name}: no page horizontal overflow`);
  assert.ok(geometry.bodyScrollWidth <= geometry.clientWidth + 1, `${name}: body fits viewport`);
  assert.ok(Math.abs(geometry.frame.x) <= 1 && geometry.frame.right <= geometry.clientWidth + 1,
    `${name}: application frame fits viewport`);
  assert.deepEqual(
    geometry.controls.filter((control) => control.width < 24 || control.height < 24),
    [],
    `${name}: active interaction targets are at least 24 by 24 CSS pixels`,
  );
  assert.deepEqual(
    geometry.controls.filter((control) => control.x < -1 || control.right > geometry.clientWidth + 1),
    [],
    `${name}: active interaction targets are not horizontally clipped`,
  );

  const contrast = await evaluate(page, `(() => {
    const channels = (value) => (value.match(/[\\d.]+/g) || []).slice(0, 4).map(Number);
    const composite = (top, bottom) => {
      const alpha = top[3] === undefined ? 1 : top[3];
      return top.slice(0, 3).map((value, index) => value * alpha + bottom[index] * (1 - alpha));
    };
    const background = (element) => {
      let result = [255, 255, 255];
      const layers = [];
      for (let node = element; node; node = node.parentElement) {
        const value = channels(getComputedStyle(node).backgroundColor);
        if (value.length >= 3 && (value[3] ?? 1) > 0) layers.push(value);
      }
      for (const layer of layers.reverse()) result = composite(layer, result);
      return result;
    };
    const luminance = (rgb) => rgb.map((value) => value / 255)
      .map((value) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
      .reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
    return [...document.querySelectorAll(
      'h1,h2,h3,p,label,button:not(:disabled):not([aria-disabled="true"]),'
      + '[role=tab],[data-work-number],[data-task-key],[data-task-detail]'
    )].filter((node) => node.getClientRects().length && node.textContent.trim()).map((node) => {
      const style = getComputedStyle(node);
      const foreground = channels(style.color);
      const bg = background(node);
      const light = Math.max(luminance(foreground), luminance(bg));
      const dark = Math.min(luminance(foreground), luminance(bg));
      const size = Number.parseFloat(style.fontSize);
      const weight = Number.parseInt(style.fontWeight, 10) || 400;
      const threshold = size >= 24 || (size >= 18.66 && weight >= 700) ? 3 : 4.5;
      return {
        text: node.textContent.trim().slice(0, 120),
        foreground: style.color,
        background: 'rgb(' + bg.join(', ') + ')',
        ratio: (light + .05) / (dark + .05),
        threshold,
      };
    });
  })()`);
  const contrastPath = path.join(RUN, `${name}.contrast.json`);
  fs.writeFileSync(contrastPath, `${JSON.stringify(contrast, null, 2)}\n`);
  assert.ok(contrast.length > 0, `${name}: contrast audit found rendered text`);
  assert.deepEqual(
    contrast.filter((sample) => sample.ratio + 0.001 < sample.threshold),
    [],
    `${name}: rendered active text meets WCAG contrast`,
  );
  return {
    name,
    screenshot: image,
    ax: { path: axPath, sha256: sha256(fs.readFileSync(axPath)), nodes: tree.nodes.length },
    geometry: {
      path: geometryPath,
      sha256: sha256(fs.readFileSync(geometryPath)),
      controls: geometry.controls.length,
      usableViewport: geometry.clientWidth,
      activeElement: geometry.activeElement,
    },
    contrast: {
      path: contrastPath,
      sha256: sha256(fs.readFileSync(contrastPath)),
      samples: contrast.length,
      minimum: Math.min(...contrast.map((sample) => sample.ratio)),
    },
  };
}

/** Text within this many CSS pixels of a clipping edge counts as inside, as in the audits above. */
const READING_EDGE_TOLERANCE = 1;

/**
 * The selected instruction as a reader sees it. One DOM Range over the unit's
 * single text node yields every rendered line. Each line is clipped by every
 * ancestor whose overflow is not visible, the layout viewport, and the visual
 * viewport, which is narrower than the layout viewport at page scale. The
 * middle of its unclipped part is hit-tested in layout-viewport coordinates, as
 * Edge's elementFromPoint expects, so covered text does not count. The
 * expression first waits until scroll positions hold still for two frames.
 * @param {string} taskKey
 * @param {Record<string,[number,number]>} passages named [start, end) offsets
 */
function instructionView(taskKey, passages) {
  return `(async () => {
    const host = document.querySelector('[data-task-instruction="${taskKey}"]');
    const text = host?.firstChild;
    if (!host || host.childNodes.length !== 1 || text.nodeType !== Node.TEXT_NODE) return null;
    const clippers = [];
    for (let node = host; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (node === document.documentElement || style.overflowX !== 'visible'
        || style.overflowY !== 'visible') clippers.push(node);
    }
    const positions = () => JSON.stringify([visualViewport.offsetLeft, visualViewport.offsetTop,
      visualViewport.scale, clippers.map((node) => [node.scrollLeft, node.scrollTop])]);
    let last = positions();
    let still = 0;
    for (let frame = 0; frame < 120 && still < 2; frame += 1) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const next = positions();
      still = next === last ? still + 1 : 0;
      last = next;
    }
    if (still < 2) throw new Error('instruction scroll positions did not settle within 120 frames');
    const viewport = visualViewport;
    let clip = { left: viewport.offsetLeft, top: viewport.offsetTop,
      right: viewport.offsetLeft + viewport.width, bottom: viewport.offsetTop + viewport.height };
    const scrollers = clippers.map((node) => {
      const box = node.getBoundingClientRect();
      const left = box.left + node.clientLeft;
      const top = box.top + node.clientTop;
      const edges = [left, top, left + node.clientWidth, top + node.clientHeight];
      clip = { left: Math.max(clip.left, edges[0]), top: Math.max(clip.top, edges[1]),
        right: Math.min(clip.right, edges[2]), bottom: Math.min(clip.bottom, edges[3]) };
      return { element: node === host ? 'instruction' : node.tagName.toLowerCase(), edges,
        scrollLeft: node.scrollLeft, scrollTop: node.scrollTop,
        clientHeight: node.clientHeight, scrollHeight: node.scrollHeight };
    });
    const lines = (start, end) => {
      const range = document.createRange();
      range.setStart(text, start);
      range.setEnd(text, end);
      const merged = [];
      for (const rect of range.getClientRects()) {
        if (rect.width < 0.5 || rect.height < 0.5) continue;
        const line = merged.find((entry) => Math.abs(entry[1] - rect.top) < 0.5
          && Math.abs(entry[3] - rect.bottom) < 0.5);
        if (line) {
          line[0] = Math.min(line[0], rect.left);
          line[2] = Math.max(line[2], rect.right);
        } else merged.push([rect.left, rect.top, rect.right, rect.bottom]);
      }
      return merged.map(([left, top, right, bottom]) => {
        const inside = top >= clip.top - ${READING_EDGE_TOLERANCE}
          && bottom <= clip.bottom + ${READING_EDGE_TOLERANCE};
        const from = Math.max(left, clip.left);
        const to = Math.min(right, clip.right);
        let hit = null;
        if (inside && to - from >= 1) {
          const target = document.elementFromPoint((from + to) / 2, (top + bottom) / 2);
          hit = Boolean(target && host.contains(target));
        }
        return { left, top, right, bottom, inside, hit, visible: inside && hit ? [from, to] : null };
      });
    };
    const active = document.activeElement;
    return {
      visualViewport: { scale: viewport.scale, offsetLeft: viewport.offsetLeft,
        offsetTop: viewport.offsetTop, width: viewport.width, height: viewport.height },
      clip,
      scrollers,
      focus: active === host ? 'instruction'
        : active?.matches('[data-task-detail]') ? 'detail'
          : active?.getAttribute('aria-label') || active?.tagName || null,
      unit: lines(0, text.length),
      passages: Object.fromEntries(Object.entries(${JSON.stringify(passages)})
        .map(([name, [start, end]]) => [name, lines(start, end)])),
    };
  })()`;
}

/** @param {{top:number,bottom:number}} line @param {{clip:{top:number,bottom:number}}} view */
function lineScrollKey(line, view) {
  if (line.top < view.clip.top - READING_EDGE_TOLERANCE) return 'ArrowUp';
  if (line.bottom > view.clip.bottom + READING_EDGE_TOLERANCE) return 'ArrowDown';
  return null;
}

/** @param {{visualViewport:Record<string,number>,scrollers:Record<string,number>[]}} view */
function readingPosition(view) {
  return JSON.stringify([view.visualViewport.offsetLeft, view.visualViewport.offsetTop,
    view.scrollers.map((scroller) => [scroller.scrollLeft, scroller.scrollTop])]);
}

/**
 * Merge the unclipped spans recorded for one line across reading positions.
 * @param {{left:number,right:number}} line @param {[number,number][]} spans
 */
function lineCoverage(line, spans) {
  const merged = [];
  for (const [from, to] of [...spans].sort((a, b) => a[0] - b[0])) {
    const previous = merged.at(-1);
    if (previous && from <= previous[1] + READING_EDGE_TOLERANCE) previous[1] = Math.max(previous[1], to);
    else merged.push([from, to]);
  }
  return {
    covered: merged.some(([from, to]) => from <= line.left + READING_EDGE_TOLERANCE
      && to >= line.right - READING_EDGE_TOLERANCE),
    spans: merged,
  };
}

/**
 * Read the selected instruction with the keyboard at the current viewport.
 * Tab/Shift+Tab reach its row and Enter re-opens it; the product focuses and
 * scrolls the detail. In the dock the instruction is its own focusable scroll
 * region, so Tab moves into it. Arrow keys then move from the unit's first line
 * to its last. When lines are wider than the visible band (page scale), that
 * downward pass is followed by ArrowRight panning and an upward pass. Every
 * rendered line must be unclipped and unobscured at some recorded position; the
 * named passages are captured where they are in view, the start through the
 * existing audit. A passage that fits the band must be readable at once.
 * @param {Cdp} page
 * @param {string} name
 * @param {string} taskKey
 * @param {Record<string,[number,number]>} passages
 * @param {string[]} expectedAxNames
 */
async function readSelectedInstruction(page, name, taskKey, passages, expectedAxNames) {
  const view = () => evaluate(page, instructionView(taskKey, passages));
  const keys = [];
  const press = async (key, shift = false) => {
    assert.ok(keys.length < 400, `${name}: keyboard reading stays bounded`);
    await pressKey(page, key, key, shift ? 8 : 0);
    keys.push(shift ? `Shift+${key}` : key);
  };
  const beforeReveal = await view();
  assert.ok(beforeReveal, `${name}: the selected instruction is one rendered text node`);
  for (;;) {
    const where = await evaluate(page, `(() => {
      const row = document.querySelector('[data-task-key="${taskKey}"]');
      if (row === document.activeElement) return 'row';
      return row.compareDocumentPosition(document.activeElement) & Node.DOCUMENT_POSITION_FOLLOWING
        ? 'after' : 'before';
    })()`);
    if (where === 'row') break;
    await press('Tab', where === 'after');
  }
  await press('Enter');
  await until(() => evaluate(page, `document.activeElement === document.querySelector(
    '[data-task-detail="${taskKey}"]')`), `${name}: Enter focuses the selected task detail`);
  while (await evaluate(page, `(() => {
    const node = document.querySelector('[data-task-instruction="${taskKey}"]');
    return node.tabIndex === 0 && node !== document.activeElement;
  })()`)) await press('Tab');

  let current = await view();
  const reference = current;
  const groups = () => [['unit', current.unit], ...Object.entries(current.passages)];
  const seen = Object.fromEntries(groups().map(([group, lines]) => [group, lines.map(() => [])]));
  const steps = [];
  const observe = (key) => {
    for (const [group, lines] of groups()) {
      const expected = group === 'unit' ? reference.unit : reference.passages[group];
      assert.equal(lines.length, expected.length, `${name}: ${group} line layout stays stable`);
      lines.forEach((line, index) => {
        assert.ok(Math.abs(line.left - expected[index].left) < 0.5
          && Math.abs(line.right - expected[index].right) < 0.5,
        `${name}: ${group} line ${index} keeps its horizontal extent`);
        if (line.visible) seen[group][index].push(line.visible);
      });
    }
    assert.ok(['detail', 'instruction'].includes(current.focus),
      `${name}: keyboard focus stays in the selected task detail (${current.focus})`);
    steps.push({ key, position: JSON.parse(readingPosition(current)),
      readableLines: current.unit.filter((line) => line.visible).length });
  };
  const move = async (key) => {
    const before = readingPosition(current);
    await press(key);
    current = await view();
    assert.notEqual(readingPosition(current), before, `${name}: ${key} moves the reading position`);
    observe(key);
  };
  const captures = {};
  let audit = null;
  const capture = async (suffix) => {
    for (const [passage, lines] of Object.entries(current.passages)) {
      const label = `${passage}${suffix}`;
      if (captures[label] || !lines.every((line) => line.inside && line.hit !== false)
        || !lines.some((line) => line.visible)) continue;
      if (label === 'start') audit = await auditInstalledWorkspace(page, name, expectedAxNames);
      captures[label] = {
        keysBefore: keys.length,
        screenshot: label === 'start' ? audit.screenshot : await screenshot(page, `${name}-${label}`),
        view: current,
      };
    }
  };
  observe('reveal');
  for (let key; (key = lineScrollKey(current.unit[0], current));) await move(key);
  for (;;) {
    await capture('');
    if (lineScrollKey(current.unit.at(-1), current) !== 'ArrowDown') break;
    await move('ArrowDown');
  }
  const panned = reference.unit.some((line, index) => !lineCoverage(line, seen.unit[index]).covered);
  if (panned) {
    const rightmost = Math.max(...reference.unit.map((line) => line.right));
    while (current.clip.right < rightmost - READING_EDGE_TOLERANCE) await move('ArrowRight');
    for (;;) {
      await capture('-panned');
      if (lineScrollKey(current.unit[0], current) !== 'ArrowUp') break;
      await move('ArrowUp');
    }
  }
  const coverage = (group, lines) => lines.map((line, index) => ({
    index, extent: [line.left, line.right], ...lineCoverage(line, seen[group][index]),
  }));
  const unit = coverage('unit', reference.unit);
  assert.deepEqual(unit.filter((line) => !line.covered), [],
    `${name}: every rendered line of the selected instruction was readable at a recorded position`);
  const passageResults = {};
  for (const passage of Object.keys(passages)) {
    assert.ok(captures[passage], `${name}: the ${passage} passage was brought into view and captured`);
    const lines = coverage(passage, reference.passages[passage]);
    assert.deepEqual(lines.filter((line) => !line.covered), [],
      `${name}: every line of the ${passage} passage was readable`);
    const at = captures[passage].view;
    const band = at.clip.right - at.clip.left;
    const fitsVisibleBand = reference.passages[passage].every((line) => (
      line.right - line.left <= band + READING_EDGE_TOLERANCE));
    const readableAtOnce = at.passages[passage].every((line) => line.visible
      && line.visible[0] <= line.left + READING_EDGE_TOLERANCE
      && line.visible[1] >= line.right - READING_EDGE_TOLERANCE);
    if (fitsVisibleBand) {
      assert.ok(readableAtOnce, `${name}: the ${passage} passage fits the visible band and is readable at once`);
    }
    passageResults[passage] = { fitsVisibleBand, readableAtOnce, lines,
      captures: Object.keys(captures).filter((label) => label === passage || label === `${passage}-panned`) };
  }
  const keySummary = Object.entries(keys.reduce((counts, key) => ({ ...counts, [key]: (counts[key] ?? 0) + 1 }), {}))
    .map(([key, count]) => `${key}x${count}`).join(', ');
  const record = {
    name,
    taskKey,
    edgeTolerance: READING_EDGE_TOLERANCE,
    passages: Object.fromEntries(Object.entries(passages).map(([passage, [start, end]]) => [passage, { start, end }])),
    beforeReveal: {
      focus: beforeReveal.focus,
      startReadable: beforeReveal.passages.start.every((line) => line.visible),
      visualViewport: beforeReveal.visualViewport,
      clip: beforeReveal.clip,
      scrollers: beforeReveal.scrollers,
      start: beforeReveal.passages.start.map(({ visible, ...line }) => line),
    },
    keys,
    keySummary,
    panned,
    steps,
    unitLines: unit.length,
    unit,
    passageResults,
    captures,
  };
  const recordPath = path.join(RUN, `${name}.visibility.json`);
  fs.writeFileSync(recordPath, `${JSON.stringify(record, null, 2)}\n`);
  return {
    keySummary,
    audit: {
      ...audit,
      visibility: {
        path: recordPath,
        sha256: sha256(fs.readFileSync(recordPath)),
        unitLines: unit.length,
        panned,
        keys: keys.length,
        passages: Object.fromEntries(Object.entries(passageResults).map(([passage, result]) => [passage, {
          fitsVisibleBand: result.fitsVisibleBand,
          readableAtOnce: result.readableAtOnce,
          captures: result.captures.map((label) => captures[label].screenshot),
        }])),
      },
    },
  };
}

/** @param {Cdp} page @param {{x:number,y:number}} point */
async function movePointer(page, point) {
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
  await settle(page);
}

/**
 * One press, the listed moves, and a release at the last point. An out-and-back
 * gesture is the same call with its origin repeated last.
 * @param {Cdp} page @param {{x:number,y:number}[]} path
 */
async function dragPointer(page, path) {
  const [from, ...rest] = path;
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y });
  await page.send('Input.dispatchMouseEvent', {
    type: 'mousePressed', x: from.x, y: from.y, button: 'left', buttons: 1, clickCount: 1,
  });
  let previous = from;
  for (const to of rest) {
    for (let step = 1; step <= 4; step += 1) {
      await page.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: previous.x + (to.x - previous.x) * step / 4,
        y: previous.y + (to.y - previous.y) * step / 4,
        button: 'left',
        buttons: 1,
      });
    }
    previous = to;
  }
  await page.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased', x: previous.x, y: previous.y, button: 'left', buttons: 0, clickCount: 1,
  });
  await settle(page);
}

/** @param {Cdp} page @param {{x:number,y:number}} point @param {number} [clicks] */
async function pressPointer(page, point, clicks = 1) {
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
  for (let clickCount = 1; clickCount <= clicks; clickCount += 1) {
    await page.send('Input.dispatchMouseEvent', {
      type: 'mousePressed', x: point.x, y: point.y, button: 'left', buttons: 1, clickCount,
    });
    await page.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased', x: point.x, y: point.y, button: 'left', buttons: 0, clickCount,
    });
  }
  await settle(page);
}

/** @param {Cdp} page @param {string} text */
function visible(page, text) {
  return until(() => evaluate(page, `document.body.innerText.includes(${JSON.stringify(text)})`),
    `visible text ${text}`);
}

/** @param {Cdp} page @param {string} url @param {number} [width] */
/** Click a 089 left-rail destination, opening the <1080px Navigation modal drawer first when undocked. @param {Cdp} page @param {string} id */
async function clickRailTab(page, id) {
  const selector = `#dude-tab-${id}`;
  await settle(page);
  const needsDrawer = await evaluate(page, `!window.matchMedia('(min-width: 1080px)').matches
    && !document.querySelector('[role="dialog"][aria-label="Navigation"]')`);
  if (needsDrawer || !await evaluate(page, `Boolean(document.querySelector(${JSON.stringify(selector)}))`)) {
    await click(page, `document.querySelector('[aria-label="Open navigation"], [aria-label="Show navigation"]')`);
    await until(() => evaluate(page, `Boolean(document.querySelector(${JSON.stringify(selector)}))`), `rail tab ${id} visible`);
  }
  await click(page, `document.querySelector(${JSON.stringify(selector)})`);
}

async function navigate(page, url, width = 1440) {
  await page.send('Emulation.setDeviceMetricsOverride', {
    width,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await page.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'light' }],
  });
  await page.send('Page.navigate', { url });
  await until(() => evaluate(page, `document.querySelector('h1')?.textContent === 'Workbench'
    && !document.body.innerText.includes('Reading repository state')
    && document.querySelector('footer')?.textContent.includes('Connected')`),
  'installed Canvas application read');
}

/** @param {Cdp} page @param {string} name */
async function screenshot(page, name) {
  const result = await page.send('Page.captureScreenshot', { format: 'png' });
  const bytes = Buffer.from(result.data, 'base64');
  const target = path.join(RUN, `${name}.png`);
  fs.writeFileSync(target, bytes);
  return { path: target, bytes: bytes.length, sha256: sha256(bytes) };
}

/** @param {Cdp} page @param {number} width @param {'light'|'dark'} theme @param {number} [scale] */
async function workspaceViewport(page, width, theme, scale = 1) {
  await installedViewport(page, width, theme, 900, scale);
}

/**
 * Same rendered geometry, AX-name and WCAG sRGB checks as the existing browser
 * acceptance, scoped here to the installed workspace. Its test-local helpers
 * cannot be imported without running that suite.
 * @param {Cdp} page @param {string} name
 */
async function auditWorkspace(page, name) {
  await until(() => evaluate(page, `document.getAnimations()
    .filter(animation => Number.isFinite(animation.effect?.getComputedTiming().endTime))
    .every(animation => ['finished','idle'].includes(animation.playState))`), `${name} settled paint`);
  const image = await screenshot(page, name);
  const tree = await page.send('Accessibility.getFullAXTree');
  write(RUN, `${name}.ax.json`, `${JSON.stringify(tree, null, 2)}\n`);
  const namedRoles = new Set(['button', 'checkbox', 'combobox', 'listbox', 'option', 'radio',
    'radiogroup', 'tab', 'tabpanel', 'textbox', 'toolbar']);
  assert.deepEqual(tree.nodes.filter((node) => !node.ignored && namedRoles.has(node.role?.value)
    && !node.name?.value), [], `${name}: named interactive AX widgets`);
  const geometry = await evaluate(page, `(() => {
    const rect = node => node?.getBoundingClientRect().toJSON() ?? null;
    return {width:innerWidth,clientWidth:document.documentElement.clientWidth,
      scrollWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,
      frame:rect(document.querySelector('[data-dude-canvas-root]')),
      rail:rect(document.querySelector('[data-navigation-pane]')),
      detail:rect(document.querySelector('[data-task-detail]')),
      dock:rect(document.querySelector('[data-task-detail]')?.closest('aside')),
      active:document.activeElement?.getAttribute('data-task-detail')
        || document.activeElement?.getAttribute('aria-label') || document.activeElement?.tagName,
      controls:[...document.querySelectorAll('button,input,textarea,[role=combobox],[role=radio],[data-work-path]')]
        .filter(node => node.getClientRects().length && !node.closest('[hidden], [aria-hidden="true"]')).map(node => ({
          name:node.getAttribute('aria-label') || node.textContent.trim().slice(0,100) || node.tagName,
          ...rect(node),
        }))};
  })()`);
  write(RUN, `${name}.geometry.json`, `${JSON.stringify(geometry, null, 2)}\n`);
  assert.ok(geometry.scrollWidth <= geometry.clientWidth + 1 && geometry.bodyWidth <= geometry.clientWidth + 1,
    `${name}: no page horizontal overflow`);
  assert.ok(Math.abs(geometry.frame.x) <= 1 && geometry.frame.right <= geometry.clientWidth + 1);
  assert.deepEqual(geometry.controls.filter((control) => control.width < 24 || control.height < 24
    || control.x < -1 || control.right > geometry.clientWidth + 1), [], `${name}: usable, unclipped controls`);
  const contrast = await evaluate(page, `(() => {
    const channels = value => (value.match(/[\\d.]+/g) || []).slice(0,4).map(Number);
    const composite = (top,bottom) => top.slice(0,3).map((value,index) =>
      value*(top[3] ?? 1) + bottom[index]*(1-(top[3] ?? 1)));
    const background = element => {
      const layers = [];
      for (let node=element;node;node=node.parentElement) {
        const color=channels(getComputedStyle(node).backgroundColor);
        if (color.length>=3 && (color[3] ?? 1)>0) layers.push(color);
      }
      return layers.reverse().reduce((result,layer) => composite(layer,result),[255,255,255]);
    };
    const luminance = rgb => rgb.slice(0,3).map(value => value/255)
      .map(value => value<=.04045 ? value/12.92 : ((value+.055)/1.055)**2.4)
      .reduce((sum,value,index) => sum+value*[.2126,.7152,.0722][index],0);
    return [...document.querySelectorAll('h1,h2,h3,p,label,button:not(:disabled),[role=tab],[data-work-number]')]
      .filter(node => node.getClientRects().length && node.textContent.trim()).map(node => {
        const style=getComputedStyle(node),bg=background(node),fg=channels(style.color);
        const values=[luminance(fg),luminance(bg)].sort((a,b)=>b-a);
        const size=parseFloat(style.fontSize),weight=parseInt(style.fontWeight,10)||400;
        return {text:node.textContent.trim().slice(0,100),foreground:style.color,background:bg,
          ratio:(values[0]+.05)/(values[1]+.05),threshold:size>=24||(size>=18.66&&weight>=700)?3:4.5,
          exemption:(node.tagName==='LABEL' && document.getElementById(node.htmlFor)?.disabled)
            || (node.matches('button[aria-disabled="true"]') && Boolean(document.getElementById(node.getAttribute('aria-describedby') || '')?.textContent.trim()))
            ? 'inactive control (WCAG 1.4.3)' : null};
      });
  })()`);
  write(RUN, `${name}.contrast.json`, `${JSON.stringify(contrast, null, 2)}\n`);
  assert.ok(contrast.length);
  assert.deepEqual(contrast.filter((sample) => !sample.exemption && sample.ratio + .001 < sample.threshold),
    [], `${name}: computed text contrast`);
  return { name, image, geometry, axNodes: tree.nodes.length, contrastSamples: contrast.length,
    minimumApplicableContrast: Math.min(...contrast.filter((sample) => !sample.exemption).map((sample) => sample.ratio)) };
}

/** @param {Cdp} page */
async function clearWork(page) {
  const filter = `document.querySelector('input[aria-label="Filter work by number or title"]')`;
  await click(page, `document.querySelector('header [aria-label^="Find work"]')`);
  const canClear = await until(() => evaluate(page, `(() => {
    const node = ${button('Clear selection')};
    return node ? (node.disabled ? 'disabled' : 'enabled') : null;
  })()`), 'Find work Clear selection control');
  if (canClear === 'enabled') {
    await click(page, button('Clear selection'));
    await until(() => evaluate(page, `${filter}?.value === ''
      && [...document.querySelectorAll('[aria-label="Scope"] button')].find(b => b.getAttribute('aria-pressed') === 'true')?.textContent.trim() === 'All'
      && document.activeElement === ${filter}`), 'installed Clear resets only work discovery');
    return;
  }
  await pressKey(page, 'Escape');
  if (!await evaluate(page, `Boolean(${filter}?.getClientRects().length)`)) {
    await clickRailTab(page, 'overview');
  }
  await fill(page, filter, '');
  await click(page, `[...document.querySelectorAll('[aria-label="Scope"] button')].find(b => b.textContent.trim() === 'All')`);
}

/** @param {Cdp} page @param {string} ideaPath */
async function selectWork(page, ideaPath) {
  const number = path.posix.basename(ideaPath).slice(0, 3);
  const filter = `document.querySelector('input[aria-label="Filter work by number or title"]')`;
  if (!await evaluate(page, `Boolean(${filter}?.getClientRects().length)`)) {
    await clickRailTab(page, 'overview');
  }
  await click(page, `[...document.querySelectorAll('[aria-label="Scope"] button')].find(b => b.textContent.trim() === 'All')`);
  await fill(page, filter, number);
  await until(() => evaluate(page, `Boolean(document.querySelector('[data-work-path="${ideaPath}"]')
    ?.getClientRects().length)`), `installed ${number} discovery`);
  const matches = await evaluate(page, `[...document.querySelectorAll('[data-work-path]')]
    .filter(node => node.getClientRects().length).map(node => node.dataset.workPath)`);
  note('walkthrough-selection', { query: number, matches, selected: ideaPath });
  await click(page, `document.querySelector('[data-work-path="${ideaPath}"]')`);
  await until(() => evaluate(page, `document.querySelector('#dude-panel-context h1')?.textContent.trim().startsWith('${number} ')
    && Boolean(document.querySelector('[aria-label="Work item views"]'))`), `installed ${number} selected FeatureView`);
}

/** @param {Cdp} page @param {ReturnType<typeof fixtureTaskUnits>[number]} task */
async function inspectTask(page, task) {
  if (!await evaluate(page, `Boolean(document.querySelector('[data-task-key="${task.taskKey}"]')?.getClientRects().length)`)) {
    await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Tasks'))`);
    if (!await evaluate(page, `Boolean(document.querySelector('[data-task-key="${task.taskKey}"]')?.getClientRects().length)`)) {
      await click(page, `[...document.querySelectorAll('[aria-label="Task view"] button')].find(b => b.textContent.trim() === 'Checklist')`);
    }
  }
  await click(page, `document.querySelector('[data-task-key="${task.taskKey}"]')`);
  await until(() => evaluate(page, `document.activeElement === document.querySelector(
    '[data-task-detail="${task.taskKey}"]')`), `installed ${task.taskKey} detail focus`);
  const detail = await evaluate(page, `(() => {
    const node=document.querySelector('[data-task-detail="${task.taskKey}"]');
    const instruction=node.querySelector('[data-task-instruction]');
    return {text:instruction.textContent,children:instruction.children.length,detail:node.innerText,
      whiteSpace:getComputedStyle(instruction).whiteSpace};
  })()`);
  assert.equal(detail.text, task.text, `${task.taskKey}: exact full canonical unit, not a summary`);
  assert.equal(detail.children, 0, 'instruction markup stays inert text');
  return detail;
}

/** @param {Cdp} page */
function phaseTotals(page) {
  return evaluate(page, `[...document.querySelectorAll('[data-task-phase]')].map(section => ({
    heading:section.dataset.taskPhase,total:[...section.querySelectorAll('*')]
      .find(node => /^\\d+ of \\d+ tasks complete$/.test(node.textContent.trim()))?.textContent.trim()
  }))`);
}

/**
 * Real installed endpoints and rendered controls, no provider/SDK stand-ins.
 * @param {Cdp} page @param {Awaited<ReturnType<typeof createInstalledHost>>} host
 * @param {ReturnType<typeof seedTaskWalkthrough>} fixture @param {any} evidence
 */
async function driveTaskWalkthrough(page, host, fixture, evidence) {
  const [planned, done, mixed] = fixture.records;
  const indexResponse = await fetch(new URL('/api/work-index', host.canvas.url), { signal: AbortSignal.timeout(DEADLINE) });
  assert.equal(indexResponse.status, 200);
  const index = await indexResponse.json();
  assert.equal(index.contexts.length, 62);
  write(RUN, 'walkthrough-work-index.json', `${JSON.stringify(index, null, 2)}\n`);
  // Compare like encodings. A raw multiline needle cannot detect a body leaked
  // into JSON, where newlines and quotes are escaped.
  const containsUnit = (value, text) => JSON.stringify(value).includes(JSON.stringify(text).slice(1, -1));
  for (const record of fixture.records) {
    for (const unit of record.units) {
      assert.equal(containsUnit(index, unit.text), false, 'inventory contains no unselected full body');
      assert.equal(containsUnit({ ...index, leakedInstruction: unit.text }, unit.text), true,
        'the inventory oracle detects a literal multiline-body leak');
    }
    const row = index.items.find((item) => item.ideaPath === record.ideaPath);
    assert.equal(Object.hasOwn(row, 'taskDetails') || Object.hasOwn(row, 'instruction'), false);
    const selected = await postCanvas(host.canvas.url, '/api/refresh', { target: record.ideaPath });
    assert.equal(selected.status, 200);
    const projection = selected.body.projection;
    assert.equal(projection.selected.ideaPath, record.ideaPath);
    assert.equal(projection.taskDetails.coverage.state, 'available');
    assert.equal(projection.taskDetails.resultCoverage, 'not-exposed');
    const counts = { total: record.units.length, open: 0, inProgress: 0, blocked: 0, done: 0 };
    for (const unit of record.units) counts[{ todo: 'open', 'in-progress': 'inProgress', blocked: 'blocked', done: 'done' }[unit.state]] += 1;
    assert.deepEqual(projection.tasks, counts);
    assert.deepEqual(index.items.find((item) => item.ideaPath === record.ideaPath).taskCounts, counts);
    assert.deepEqual(projection.taskDetails.items.map((task) => ({
      taskKey: task.taskKey, state: task.state, deps: task.deps ?? [], blockedBy: task.blockedBy,
      phase: task.phase?.heading ?? null, text: task.instruction.text,
    })), record.units);
    assert.ok(projection.taskDetails.items.every((task) => task.source.contentIdentity === `sha256:${record.fixtureSha256}`));
    const filename = `walkthrough-${record.name}-projection.json`;
    write(RUN, filename, `${JSON.stringify(selected.body, null, 2)}\n`);
    evidence.projections.push({ name: record.name, file: filename, counts, authority: projection.authority,
      phases: projection.phases, resultCoverage: projection.taskDetails.resultCoverage });
    if (record === planned) {
      assert.equal(projection.authority, 'definition');
      assert.equal(projection.next, null);
      assert.deepEqual(projection.taskDetails.items.map((task) => task.readiness.state),
        ['ready', 'waiting', 'waiting', 'waiting', 'waiting']);
    } else if (record === mixed) {
      assert.equal(projection.authority, 'lightweight');
      assert.deepEqual(projection.taskDetails.items.map((task) => task.readiness.state),
        ['not-applicable', 'not-applicable', 'not-applicable', 'ready', 'waiting']);
      assert.equal(projection.blockers.length, 1);
    }
  }
  evidence.inventory = { file: 'walkthrough-work-index.json', contexts: index.contexts.length,
    completeUnitAbsenceAndInjectedLeakChecks: fixture.records.reduce((total, record) => total + record.units.length, 0) };
  assert.equal(await evaluate(page, `document.querySelectorAll('input[type="search"]').length`), 1);
  await selectWork(page, planned.ideaPath);
  await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Tasks'))`);
  await click(page, `[...document.querySelectorAll('[aria-label="Task view"] button')].find(b => b.textContent.trim() === 'Checklist')`);
  assert.deepEqual(await evaluate(page, `[...document.querySelectorAll('[data-task-key]')].map(node => node.dataset.taskKey)`),
    planned.units.map((task) => task.taskKey));
  for (const task of planned.units) await inspectTask(page, task);
  await click(page, `[...document.querySelectorAll('[aria-label="Filter tasks by status"] button')].find(b => b.textContent.startsWith('Done'))`);
  await until(() => evaluate(page, `!document.querySelector('[data-task-detail]')
    && !document.querySelector('[data-task-key]')`), 'installed planned Done filter is empty');
  await click(page, `[...document.querySelectorAll('[aria-label="Filter tasks by status"] button')].find(b => b.textContent.startsWith('All'))`);
  await inspectTask(page, planned.units[2]);
  evidence.planned062 = { keys: planned.units.map((task) => task.taskKey),
    fullUnitsCompared: 5, emptyDoneFilterPreservesNextAndPhases: true };

  // Local input is unfiled and survives task selection, filtering and Clear.
  evidence.newIdeaDraft = '  Installed independent unfiled draft.\n\nKeep *literal* whitespace.  ';
  await clickRailTab(page, 'new');
  await fill(page, field('Describe the work'), evidence.newIdeaDraft);
  await click(page, button('Cancel'));
  await clearWork(page);
  await selectWork(page, done.ideaPath);
  await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Tasks'))`);
  await click(page, `[...document.querySelectorAll('[aria-label="Filter tasks by status"] button')].find(b => b.textContent.startsWith('Done'))`);
  await until(() => evaluate(page, `document.querySelectorAll('[data-task-key]').length === 13`), 'installed 052 genuine Done rows');
  await inspectTask(page, done.units.find((task) => task.taskKey === 'T010@052now10'));
  assert.equal(await evaluate(page, `Boolean(document.querySelector('[data-task-key="T004@052send4"]'))`), false);
  evidence.done052 = { canonicalDone: 13, archivedT004Excluded: true, inspected: 'T010@052now10',
    taskResults: 'not-exposed' };
  evidence.visual.push(await auditWorkspace(page, 'installed-052-done-1440-light'));

  await clearWork(page);
  await selectWork(page, mixed.ideaPath);
  await inspectTask(page, mixed.units[1]);
  assert.equal(await evaluate(page, 'globalThis.__t005TaskExecuted'), undefined);
  assert.equal(await evaluate(page, `document.querySelectorAll('[data-task-key]').length`), 5);
  assert.equal(await evaluate(page, `document.querySelectorAll('[data-task-instruction] script,[data-task-instruction] button').length`), 0);
  const blockedDetail = await inspectTask(page, mixed.units[2]);
  assert.ok(blockedDetail.detail.includes('external-dependency: isolated acceptance fixture'));
  evidence.controlledStates = { explicitFixture: true, activeIsNotLive: true, inertFullSource: true,
    dependenciesDistinctFromBlockers: true };
  await inspectTask(page, mixed.units[1]);
  for (const theme of ['light', 'dark']) {
    for (const width of [360, 768, 1440, 1920]) {
      await workspaceViewport(page, width, theme);
      await until(() => evaluate(page, `Boolean(document.querySelector('[data-task-detail]'))`), 'installed responsive task inspector');
      evidence.visual.push(await auditWorkspace(page, `installed-task-detail-${width}-${theme}`));
    }
  }
  await workspaceViewport(page, 1440, 'light');
  assert.equal(Math.round(await evaluate(page, `document.querySelector('nav[aria-label="Canvas"]').parentElement.getBoundingClientRect().width`)), 224);
  await workspaceViewport(page, 719, 'light');
  await click(page, `document.querySelector('[aria-label="Open navigation"]')`);
  await until(() => evaluate(page, `Boolean(document.querySelector('[role="dialog"][aria-label="Navigation"]'))`), 'installed narrow rail dialog');
  await settle(page);
  await pressKey(page, 'Escape');
  await until(() => evaluate(page, `!document.querySelector('[role="dialog"][aria-label="Navigation"]')
    && document.activeElement?.getAttribute('aria-label') === 'Open navigation'`), 'installed narrow Escape return');
  await workspaceViewport(page, 720, 'light', 2);
  evidence.visual.push(await auditWorkspace(page, 'installed-task-detail-720-dpr2-light'));
  evidence.rail = { dockedWidth: 224, narrowModalBelow: 1080, escapeReturn: true, dpr2IsNotNativeZoom: true };
  await workspaceViewport(page, 1440, 'light');
  await clearWork(page);
  await selectWork(page, planned.ideaPath);
  await inspectTask(page, planned.units[2]);

  // Fail only the requested selected read; the next real Refresh repairs it.
  let failedRefresh = null;
  const interceptionErrors = [];
  const failed = (event) => {
    if (new URL(event.request.url).pathname === '/api/refresh'
      && JSON.parse(event.request.postData || '{}').target === planned.ideaPath) {
      failedRefresh = event;
      page.send('Fetch.failRequest', { requestId: event.requestId, errorReason: 'ConnectionReset' })
        .catch((error) => interceptionErrors.push(safeError(error)));
    } else page.send('Fetch.continueRequest', { requestId: event.requestId })
      .catch((error) => interceptionErrors.push(safeError(error)));
  };
  const stopIntercepting = page.on('Fetch.requestPaused', failed);
  try {
    await page.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/refresh', requestStage: 'Request' }] });
    await click(page, `document.querySelector('[aria-label="Refresh"]')`);
    await until(() => failedRefresh, 'installed selected refresh failure delivered');
    await until(() => evaluate(page, `document.querySelectorAll('[data-task-key]').length === 0`), 'failed selected read withholds tasks');
    assert.equal(await evaluate(page, `Boolean(document.querySelector('[data-task-detail]'))`), false);
    evidence.selectedReadFailure = { target: planned.ideaPath, newerDetailWithheld: true,
      requestBody: failedRefresh.request.postData, interceptionErrors };
  } finally {
    stopIntercepting();
    await page.send('Fetch.disable');
  }
  assert.deepEqual(interceptionErrors, [], 'the selected-read failure must actually reach CDP');
  await click(page, `document.querySelector('[aria-label="Refresh"]')`);
  await inspectTask(page, planned.units[2]);
  await clickRailTab(page, 'new');
  assert.equal(await evaluate(page, `${field('Describe the work')}.value`), evidence.newIdeaDraft);
  await click(page, button('Cancel'));
  await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Overview'))`);
  await visible(page, 'Open in Review');
  evidence.visual.push(await auditWorkspace(page, 'installed-062-now-before-response'));
  evidence.taskInspectionCompleted = true;
}

/** Keep one actual Review instance through work selection and unrelated input.
 * @param {Cdp} page @param {ReturnType<typeof seedTaskWalkthrough>} fixture
 * @param {string} draft @param {string} selectedTaskKey
 */
async function driveReviewContinuity(page, fixture, draft, selectedTaskKey) {
  const [, done, independent] = fixture.records;
  const selectedTask = independent.units.find((task) => task.taskKey === selectedTaskKey);
  assert.ok(selectedTask);
  await click(page, button('Comments (2)'));
  const comment = '  Installed A retained caret.\n\nLiteral local markup.  ';
  await fill(page, field('Comment (optional)'), comment);
  for (const modifiers of [0, 0, 8, 8, 8]) await pressKey(page, 'ArrowLeft', 'ArrowLeft', modifiers);
  const caret = await evaluate(page, `({
    value:${field('Comment (optional)')}.value,start:${field('Comment (optional)')}.selectionStart,
    end:${field('Comment (optional)')}.selectionEnd
  })`);
  assert.deepEqual(caret, { value: comment, start: comment.length - 5, end: comment.length - 2 });
  await click(page, `document.querySelector('[aria-label="Close comments"]')`);
  await awaitSavedMarkup(page, 'installed caret-bearing markup saved');
  const frame = () => evaluate(page, `({
    width:document.querySelector('.dude-review-frame').clientWidth,
    height:document.querySelector('.dude-review-frame').clientHeight
  })`);
  const pinned = await frame();
  await evaluate(page, `window.__t005InstalledFrame = document.querySelector('.dude-review-frame'); true`);
  const expandedScreenshot = await screenshot(page, 'installed-review-pinned-expanded-rail');
  await click(page, `document.querySelector('[data-review-return]')`);
  await clearWork(page);
  await selectWork(page, done.ideaPath);
  await clickRailTab(page, 'needs');
  await visible(page, 'Annotate exact installed revision A');
  assert.ok(await evaluate(page, `document.querySelector('header [aria-label^="Find work"]')?.getAttribute('aria-label')?.includes('052')`));
  assert.ok(await evaluate(page, `document.querySelector('[aria-label="Request scope"]')?.textContent
    .includes(${JSON.stringify(SPEC_PATH)})`));
  await click(page, button('Open in Review'));
  await until(() => evaluate(page, `Boolean(document.querySelector('.dude-review-overlay')?.getClientRects().length)`),
    'installed same Review returns while browsing 052');
  assert.equal(await evaluate(page, `window.__t005InstalledFrame === document.querySelector('.dude-review-frame')`), true);
  assert.deepEqual(await frame(), pinned);
  await click(page, button('Comments (2)'));
  const restoredCaret = await until(() => evaluate(page, `(() => {
    const node=${field('Comment (optional)')};
    return node && document.activeElement === node ? {value:node.value,start:node.selectionStart,end:node.selectionEnd} : null;
  })()`), 'installed restored comment field');
  assert.deepEqual(restoredCaret, caret, 'request-local text and caret survive Clear and a different selected feature');
  await click(page, `document.querySelector('[aria-label="Close comments"]')`);
  await click(page, button('Back'));
  await clearWork(page);
  await selectWork(page, independent.ideaPath);
  assert.equal(await evaluate(page, `Boolean(document.querySelector('[data-task-detail]'))`), false,
    'Clear does not restore stale task inspection');
  await inspectTask(page, selectedTask);
  await clickRailTab(page, 'new');
  assert.equal(await evaluate(page, `${field('Describe the work')}.value`), draft);
  await click(page, button('Cancel'));
  await clickRailTab(page, 'needs');
  await click(page, button('Open in Review'));
  await visible(page, 'Comments (2)');
  assert.equal(await evaluate(page, `window.__t005InstalledFrame === document.querySelector('.dude-review-frame')`), true);
  assert.deepEqual(await frame(), pinned);
  return { pinned, caret, restoredCaret, expandedScreenshot, differentBrowsingScope: done.ideaPath,
    requestScopeUnchanged: SPEC_PATH, unfiledDraftPreserved: true, sameMountedFrame: true };
}

/** @param {http.Server} server */
async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return `http://127.0.0.1:${address.port}/v1`;
}

const RAW_DUDE_TOOLS = Object.freeze([
  'read', 'edit', 'search', 'execute', 'todo', 'agent', 'dude_needs_you', 'dude_mini_app_run', 'dude_a2a_propose', 'dude_a2a_conversation',
]);
const RAW_SPEC_LEAD_TOOLS = Object.freeze(['read', 'edit', 'search']);

/**
 * The installed profile must be the one the current source renders for a
 * release. The repository's own `.github/agents` copy is not the oracle: it
 * may carry the maintainer's private model choices.
 * @param {string} root @param {string} filename
 */
function rawProfileEvidence(root, filename) {
  const profilePath = path.join(root, '.github/agents', filename);
  const bytes = fs.readFileSync(profilePath);
  const rendered = listCoreOutputs(ROOT).find((output) => output.relPath === `.github/agents/${filename}`);
  assert.ok(rendered && 'bytes' in rendered, `the current source renders no ${filename}`);
  assert.equal(
    bytes.equals(rendered.bytes),
    true,
    `installed ${filename} drifted from the current generated bundle`,
  );
  return { profilePath, profileRevision: revision(bytes) };
}

/** @param {http.Server} server */
async function closeServer(server) {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}

/**
 * The SDK replaces the runtime's inherited environment. Windows processes,
 * PowerShell, and the extension's capture-browser lookup still need these
 * system roots. Profile and temporary roots point into this host's owned data,
 * so the CLI, its shell, and any capture browser write no user profile state.
 * @param {string} data
 */
function windowsHostEnvironment(data) {
  const system = Object.fromEntries([
    'SystemRoot', 'windir', 'SystemDrive', 'ComSpec', 'PATHEXT',
    'ProgramData', 'ProgramFiles', 'ProgramFiles(x86)', 'ProgramW6432',
  ].map((name) => [name, process.env[name]]).filter(([, value]) => value !== undefined));
  const temporary = path.join(data, 'tmp');
  return {
    ...system,
    HOME: path.join(data, 'home'),
    USERPROFILE: path.join(data, 'home'),
    APPDATA: path.join(data, 'config'),
    LOCALAPPDATA: path.join(data, 'cache'),
    TEMP: temporary,
    TMP: temporary,
  };
}

/**
 * The temporary folder a host owns: the `tmp` folder `createInstalledHost` makes in the host's data
 * folder. Where a host is given it (see `ownedTemporary`), the product writes there and a probe reads there.
 * @param {string} data
 */
function hostTemporary(data) {
  return path.join(data, 'tmp');
}

/** Windows path identity for one executable. @param {string} actual @param {string} expected */
function sameExecutable(actual, expected) {
  return path.resolve(actual).toLowerCase() === path.resolve(expected).toLowerCase();
}

/**
 * Read packs inside the launcher's real extension runtime, in-process, to
 * record its execPath and Node version. This depends on the installed CLI's
 * own extension launch contract, which may change with the CLI: the launcher
 * started with its preloads/extension_bootstrap.mjs, COPILOT_EXTENSION_PARENT_PID
 * naming this driver, and EXTENSION_PATH naming the probe. The probe imports
 * the fixture's installed reader and reads its disposable local catalog.
 * readPacks launches its catalog helper through this same bootstrap contract
 * (readerLaunch in lib/packs.mjs), so the probe is also its real-host check.
 * @param {string} root seeded, disposable release fixture
 */
async function probeRealHostPackRead(root) {
  const evidence = await runRealHostPackProbe('real-host-pack-probe', root);
  assert.deepEqual(evidence.result.coverage.catalog, { state: 'current', reason: null, message: null });
  assert.equal(evidence.result.origin, 'local');
  assert.deepEqual(evidence.result.packs, [PACK_NAME]);
  note('real-host-pack-probe', { execPath: evidence.result.execPath, node: evidence.result.node,
    elapsedMs: evidence.result.elapsedMs, catalog: evidence.result.coverage.catalog.state,
    packs: evidence.result.packs });
  return evidence;
}

/**
 * Stall a real-host catalog read on a silent git:// peer, which Git never
 * times out. Another host's clone gets 55 seconds from its reader's admission,
 * and the installed reader must end the read then by stopping the whole helper
 * tree in the launcher's runtime: the relaunched launcher, the PATH git wrapper
 * and the real git. A disposable release has no local catalog, so its
 * configured source is the only one.
 */
async function probeRealHostPackStall() {
  const root = path.join(RUN, 'real-host-pack-stall');
  installRelease(root);
  assert.equal(fs.existsSync(path.join(root, 'packs')), false);
  // Git cannot create a checkout whose files exceed the Windows path limit, as
  // they would below this run's artifact root. Keep the host's temp root short.
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-t012-stall-'));
  /** @type {Set<import('node:net').Socket>} */
  const sockets = new Set();
  let connections = 0;
  const peer = net.createServer((socket) => {
    connections += 1;
    sockets.add(socket);
    socket.on('error', () => {});
    socket.once('close', () => sockets.delete(socket));
    socket.resume();
  });
  await new Promise((resolve, reject) => {
    peer.once('error', reject);
    peer.listen(0, '127.0.0.1', () => resolve(undefined));
  });
  let probed;
  try {
    const { port } = /** @type {import('node:net').AddressInfo} */ (peer.address());
    write(root, '.dude/metadata/bundle-manifest.md', `# Bundle Manifest\n\n\`\`\`json\n${JSON.stringify({
      source_repo: `git://127.0.0.1:${port}/catalog.git`, source_ref: 'main' })}\n\`\`\`\n`);
    // The probe's own limit outlasts the 60-second acquisition window and the stop allowance.
    const evidence = await runRealHostPackProbe('real-host-pack-stall-probe', root, data, 70_000);
    const stall = {
      data,
      connections,
      openAfterRead: sockets.size,
      acquisitionRootsAfterRead: fs.readdirSync(path.join(data, 'tmp'))
        .filter((name) => name.startsWith('dude-canvas-packs-')),
    };
    fs.writeFileSync(path.join(evidence.directory, 'stall.json'), `${JSON.stringify(stall, null, 2)}\n`);
    assert.deepEqual(evidence.result.coverage.catalog, { state: 'unavailable', reason: 'catalog_timeout',
      message: 'The catalog read timed out. Reload to try a fresh read.' });
    assert.ok(evidence.result.elapsedMs >= 55_000 && evidence.result.elapsedMs < 57_500,
      `real-host stalled read ended within the deadline plus stop window: ${evidence.result.elapsedMs} ms`);
    assert.ok(stall.connections >= 1, 'real-host git reached the silent peer');
    assert.equal(stall.openAfterRead, 0, 'no real-host git process still holds the stalled connection');
    assert.deepEqual(stall.acquisitionRootsAfterRead, [], 'the real-host acquisition root was removed');
    note('real-host-pack-stall-probe', { execPath: evidence.result.execPath, elapsedMs: evidence.result.elapsedMs,
      catalog: evidence.result.coverage.catalog.reason, ...stall });
    probed = { ...evidence, stall };
  } finally {
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => peer.close(() => resolve(undefined)));
  }
  // Only a passed probe removes its temp root; a failed one keeps it as evidence.
  fs.rmSync(data, { recursive: true, force: true });
  return probed;
}

/**
 * Launch the real extension runtime on a probe that times readPacks with the
 * given root's installed reader, and record the result as evidence.
 * @param {string} name evidence directory under this run
 * @param {string} root disposable release fixture
 * @param {string} [data] the host's profile and temporary roots
 * @param {number} [limitMs] when the probe abandons its read
 */
async function runRealHostPackProbe(name, root, data = path.join(RUN, name, 'data'), limitMs = 20_000) {
  const directory = path.join(RUN, name);
  fs.mkdirSync(directory, { recursive: true });
  fs.mkdirSync(path.join(data, 'tmp'), { recursive: true });
  const probe = path.join(directory, 'probe.mjs');
  const reader = path.join(root, '.github', 'extensions', 'dude', 'lib', 'packs.mjs');
  fs.writeFileSync(probe, [
    "import { pathToFileURL } from 'node:url';",
    `const { readPacks } = await import(pathToFileURL(${JSON.stringify(reader)}).href);`,
    'const started = performance.now();',
    `const snapshot = await readPacks(${JSON.stringify(root)}, AbortSignal.timeout(${limitMs}));`,
    'const elapsedMs = Math.round(performance.now() - started);',
    'process.stdout.write(JSON.stringify({ execPath: process.execPath, node: process.version, elapsedMs,',
    '  coverage: snapshot.coverage, origin: snapshot.catalog?.origin ?? null,',
    "  packs: snapshot.catalog?.packs.map((pack) => pack.name) ?? null }) + '\\n');",
    'process.exit(0);',
  ].join('\n'));
  const bootstrap = path.join(CLI_DIST_DIR, 'preloads', 'extension_bootstrap.mjs');
  const child = spawn(CLI, [bootstrap], {
    cwd: root,
    env: {
      PATH: process.env.PATH,
      ...windowsHostEnvironment(data),
      COPILOT_CLI_DIST_DIR: CLI_DIST_DIR,
      COPILOT_EXTENSION_PARENT_PID: String(process.pid),
      EXTENSION_PATH: probe,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const exit = await bounded(name, () => new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code, signal) => resolve({ code, signal }));
  }), limitMs + 10_000).catch((error) => {
    child.kill();
    throw error;
  });
  const line = stdout.trim().split(/\r?\n/).filter(Boolean).at(-1) ?? '';
  const evidence = {
    launcher: CLI,
    bootstrap,
    launchContract: 'CLI launcher + preloads/extension_bootstrap.mjs + COPILOT_EXTENSION_PARENT_PID + EXTENSION_PATH',
    exit,
    result: line ? JSON.parse(line) : null,
    stderrTail: stderr.split(/\r?\n/).filter(Boolean).slice(-8),
  };
  fs.writeFileSync(path.join(directory, 'evidence.json'), `${JSON.stringify(evidence, null, 2)}\n`);
  assert.equal(exit.code, 0, `${name} exited ${exit.code}: ${stderr.slice(-2_000)}`);
  assert.ok(evidence.result, `${name} printed no result`);
  assert.equal(sameExecutable(evidence.result.execPath, CLI), true,
    `${name} ran outside the launcher: ${evidence.result.execPath}`);
  return { ...evidence, directory, data };
}

/**
 * One installed-host pack read through the route Settings uses: a plain read,
 * or with `?discover=1` an explicit Reload. `ms` bounds a hung read.
 * @param {string} canvasUrl @param {'' | '?discover=1'} query @param {number} ms
 */
async function readInstalledPacks(canvasUrl, query, ms) {
  const started = Date.now();
  const response = await fetch(new URL(`/api/packs${query}`, canvasUrl), {
    signal: AbortSignal.timeout(ms),
  });
  assert.equal(response.status, 200, `installed-host pack read status${query}`);
  const snapshot = await response.json();
  return {
    elapsedMs: Date.now() - started,
    coverage: snapshot.coverage,
    origin: snapshot.catalog?.origin ?? null,
    packs: snapshot.catalog?.packs.map((pack) => pack.name) ?? null,
    sources: snapshot.sources?.items.map((item) => ({ name: item.name, scope: item.scope, status: item.status, count: item.count })) ?? null,
  };
}

/**
 * A plain read answers installed state and the saved sources and acquires no catalog.
 * @param {Awaited<ReturnType<typeof readInstalledPacks>>} plain
 */
function assertNoCatalogRead(plain) {
  assert.deepEqual(plain.coverage.catalog.state, 'not_read',
    `the plain installed-host read acquires no catalog: ${JSON.stringify(plain.coverage)}`);
  assert.equal(plain.origin, null);
  assert.equal(plain.packs, null);
  assert.ok(plain.sources.length >= 1, 'the plain read still lists the built-in sources');
  assert.deepEqual(plain.sources.filter((item) => item.status !== 'not_read' || item.count !== null), [],
    'every source row says Not read, with no count');
}

/**
 * A condition outside the product that keeps this acceptance from running: a
 * missing installed host, no network or GitHub for the default-source case, or
 * no anonymous GitHub API allowance left. The run reports it as BLOCKED, never
 * as a pass.
 */
class ExternalBlocker extends Error {}

/** @param {unknown} error */
function briefError(error) {
  const cause = error instanceof Error && error.cause instanceof Error ? `: ${error.cause.message}` : '';
  return `${error instanceof Error ? error.message : String(error)}${cause}`;
}

/**
 * This address's anonymous GitHub API allowance, which the installed reader's
 * requests also draw on. Reading it spends none.
 */
async function githubAllowance() {
  let response;
  try {
    response = await fetch('https://api.github.com/rate_limit', {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'dude-t012-installed-host' },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    throw new ExternalBlocker(`network: api.github.com could not be reached (${briefError(error)})`);
  }
  if (response.status !== 200) {
    throw new ExternalBlocker(`network: api.github.com answered its rate limit query with HTTP ${response.status}`);
  }
  const { limit, remaining, used, reset } = (await response.json()).resources.core;
  return { limit, remaining, used, resetAt: new Date(reset * 1_000).toISOString() };
}

/**
 * A repository's current stable release, named without the product: the
 * highest stable `vX.Y.Z` tag that Git's own protocol lists, by the shared
 * release rule, and the commit that tag names. An annotated tag names its
 * commit in its peeled `^{}` entry.
 * @param {string} repository
 */
function stableRelease(repository) {
  const listed = command('git', ['ls-remote', '--tags', '--', repository], {
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
  if (listed.exitCode !== 0) {
    throw new ExternalBlocker(`network: git ls-remote could not list ${repository} (${
      (listed.error ?? listed.stderr).trim().split(/\r?\n/)[0]})`);
  }
  /** @type {Map<string, string>} */
  const commits = new Map();
  for (const line of listed.stdout.split(/\r?\n/)) {
    const match = /^([0-9a-f]{40})\trefs\/tags\/([^^\s]+)(\^\{\})?$/.exec(line);
    if (match && (match[3] || !commits.has(match[2]))) commits.set(match[2], match[1]);
  }
  const tag = pickLatestReleaseTag([...commits.keys()]);
  assert.ok(tag, `${repository} lists no stable release tag`);
  return { tag, commit: /** @type {string} */ (commits.get(tag)) };
}

/**
 * The packs of the catalog at `commit`, from this checkout's own Git objects
 * rather than from GitHub: each direct `packs/<name>` folder, at the default
 * catalog folder a release reads, with a direct regular `pack.md`, which is
 * what discovery lists.
 * @param {string} commit
 */
function catalogAtCommit(commit) {
  const present = command('git', ['-C', ROOT, 'cat-file', '-e', `${commit}^{commit}`]);
  assert.equal(present.exitCode, 0, `release commit ${commit} is not in this checkout; fetch its tag, then rerun`);
  const listed = command('git', ['-C', ROOT, 'ls-tree', '-r', '--full-tree', commit, '--', 'packs'], {
    maxBuffer: 16 * 1024 * 1024,
  });
  assert.equal(listed.exitCode, 0, listed.error ?? listed.stderr);
  return listed.stdout.split(/\r?\n/).flatMap((line) => {
    const match = /^100(?:644|755) blob [0-9a-f]{40}\tpacks\/([^/]+)\/pack\.md$/.exec(line);
    return match ? [match[1]] : [];
  }).sort();
}

/**
 * What is created below `directory` while `read` runs. Each catalog reader
 * makes its own `dude-canvas-packs-*` root there, and Compose acquires into a
 * `dude-pack-*` root inside it, so the names show whether a read started a
 * reader and what it acquired. An event the OS drops goes unseen, so an absence
 * counts only beside what the same watch did see.
 * @template T @param {string} directory @param {() => Promise<T>} read
 */
async function watchReaderRoots(directory, read) {
  /** @type {Set<string>} */
  const names = new Set();
  const watcher = fs.watch(directory, { recursive: true }, (_event, filename) => {
    if (filename) names.add(String(filename).split(path.sep).join('/'));
  });
  try {
    const result = await read();
    // The events of the reader's last writes and of its removal can trail the answer.
    await delay(500);
    const created = [...names].filter((name) => name.startsWith('dude-canvas-packs-')).sort();
    return { result, created, roots: [...new Set(created.map((name) => name.split('/')[0]))] };
  } finally {
    watcher.close();
  }
}

/**
 * Feature 082 T004 (SC-006) in a core-only release fixture on the actual host;
 * see the header. The independent oracle and the allowance are read before
 * anything can spend a request, and the run spends one discovery.
 */
async function driveDefaultSourceDiscovery() {
  // Short, owned roots outside the evidence folder, as the stall probe keeps them.
  const owned = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-t012-gh-'));
  note('default-source-case-started', { owned });
  const root = path.join(owned, 'w');
  const data = path.join(owned, 'h');
  const release = installRelease(root);
  const parity = installedParity(root);
  assert.equal(fs.existsSync(path.join(root, 'packs')), false, 'the release fixture is core-only');
  const upstream = installedAboutMetadata(root);
  assert.deepEqual([upstream.sourceRepo, upstream.sourceRef], [INSTALLED_SOURCE_REPO, 'latest']);
  const expected = stableRelease(upstream.sourceRepo);
  const expectedPacks = catalogAtCommit(expected.commit);
  assert.ok(expectedPacks.length > 0, `${expected.tag} holds no pack`);
  const allowanceBefore = await githubAllowance();
  if (allowanceBefore.remaining === 0) {
    throw new ExternalBlocker(`rate: no anonymous GitHub API request remains until ${allowanceBefore.resetAt}`);
  }
  // No prompt is sent, so the provider is a loopback stub that refuses whatever reaches it.
  let modelRequests = 0;
  const model = http.createServer((_request, response) => {
    modelRequests += 1;
    response.writeHead(400).end();
  });
  modelServers.push(model);
  const host = await createInstalledHost({ root, data, modelUrl: await listen(model), caseName: 'default-source' });
  hosts.push(host);
  const hostTemp = host.record.childEnvironment.TEMP ?? host.record.childEnvironment.TMPDIR;
  const plain = await watchReaderRoots(hostTemp, () => readInstalledPacks(host.canvas.url, '', 15_000));
  assertNoCatalogRead(plain.result);
  assert.deepEqual(plain.roots, [], 'the plain read started no catalog reader');
  // The bound exceeds the 60-second window plus the reader's stop allowance, so a hung Reload fails.
  const reload = await watchReaderRoots(hostTemp, () => readInstalledPacks(host.canvas.url, '?discover=1', 75_000));
  const allowanceAfter = await githubAllowance();
  const catalog = reload.result.coverage.catalog;
  if (catalog.state !== 'current' && /\(rate limit\)/.test(catalog.message ?? '')) {
    throw new ExternalBlocker(`rate: ${catalog.message} (${allowanceAfter.remaining} remain until ${allowanceAfter.resetAt})`);
  }
  assert.deepEqual(catalog, { state: 'current', reason: null, message: null },
    `default-source Reload: ${JSON.stringify(reload.result.coverage)}`);
  assert.deepEqual(stableRelease(upstream.sourceRepo), expected, 'the stable release did not change during the Reload');
  assert.equal(reload.result.origin, `${upstream.sourceRepo} @ ${upstream.sourceRef}`);
  assert.deepEqual([...reload.result.packs].sort(), expectedPacks, `the Reload lists every pack of ${expected.tag}`);
  assert.deepEqual(reload.result.sources,
    [{ name: 'Bundle upstream', scope: 'builtin', status: 'read', count: expectedPacks.length }]);
  assert.ok(reload.result.elapsedMs < 60_000,
    `the Reload ended within the 60-second acquisition window: ${reload.result.elapsedMs} ms`);
  assert.equal(reload.roots.length, 1, 'the Reload started one catalog reader');
  // What that reader acquired, below Compose's own root inside the reader's root.
  const acquired = reload.created.flatMap((name) => {
    const match = /^dude-canvas-packs-[^/]+\/dude-pack-[^/]+\/(.+)$/.exec(name);
    return match ? [match[1]] : [];
  });
  assert.ok(acquired.some((name) => name.endsWith('/pack.md')), 'the watch saw the acquired manifests');
  assert.deepEqual(acquired.filter((name) => !/^packs(?:\/[^/]+(?:\/pack\.md)?)?$/.test(name)), [],
    'the Reload acquired pack manifests only, with no clone');
  const readerRootsLeft = reload.roots.filter((name) => fs.existsSync(path.join(hostTemp, name)));
  assert.deepEqual(readerRootsLeft, [], 'the reader root was removed after the Reload');
  await closeInstalledHost(host);
  await closeServer(model);
  // Only a passed case removes its roots; a failed one keeps them as evidence.
  fs.rmSync(owned, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  return {
    owned,
    releaseFiles: release.files.length,
    parity,
    upstream: { repository: upstream.sourceRepo, ref: upstream.sourceRef },
    release: { ...expected, oracle: 'git ls-remote --tags, read before and after the Reload' },
    packs: { count: expectedPacks.length, names: expectedPacks, oracle: `git ls-tree ${expected.commit} packs` },
    plain: { ...plain.result, readerRoots: plain.roots },
    reload: { ...reload.result, readerRoots: reload.roots, acquired },
    allowance: { before: allowanceBefore, after: allowanceAfter },
    modelRequests,
    host: { sessionId: host.record.sessionId, extensionExecutable: host.record.extensionProcess.executable },
    cleanup: { readerRootsLeft, host: host.record.cleanup, ownedRootRemoved: !fs.existsSync(owned) },
  };
}

/**
 * `approve` is the one case-specific permission decision: a case that scripts
 * its own owner tool calls approves exactly those, by call and content. The
 * session is checked here, and every other request is still rejected.
 * `ownedTemporary` gives a case whose probes read the host's temporary folder
 * (an update's roots, a marker a process leaves) a folder of its own on every
 * platform. The product finds it with `os.tmpdir()`, which reads TMPDIR on POSIX
 * and TEMP on Windows, so all three name it; Windows already does this for every
 * host. Only the temporary roots change: HOME and the XDG roots stay as below.
 * @param {{
 *   root:string,
 *   data:string,
 *   modelUrl:string,
 *   caseName:string,
 *   approve?:(request:any)=>boolean,
 *   ownedTemporary?:boolean,
 * }} options
 */
async function createInstalledHost(options) {
  for (const name of ['home', 'tmp', 'cache', 'config', 'copilot']) {
    fs.mkdirSync(path.join(options.data, name), { recursive: true });
  }
  const env = {
    PATH: process.env.PATH,
    // Exercise the actual supported desktop environment. Session/config/history
    // remain under the owned baseDirectory below, the provider is offline and
    // credential-free, and each capture still owns an explicit disposable
    // browser profile. Synthetic HOME plus both synthetic XDG roots caused Edge
    // 133's remote-debugging pipe to stall; retained failed runs document that
    // harness-only environment rather than mislabeling it as product support.
    HOME: process.env.HOME,
    TMPDIR: process.env.TMPDIR ?? os.tmpdir(),
    LANG: 'en_US.UTF-8',
    OTEL_SDK_DISABLED: 'true',
    COPILOT_OFFLINE: 'true',
    COPILOT_PROVIDER_BASE_URL: options.modelUrl,
    COPILOT_PROVIDER_TYPE: 'openai',
    COPILOT_MODEL: 'gpt-4.1',
    DUDE_CANVAS_BROWSER: BROWSER,
    COPILOT_HOME: fs.mkdtempSync(path.join(PREFERENCE_HOME, 'copilot-home-')),
    ...(WINDOWS ? windowsHostEnvironment(options.data) : {}),
    ...(WINDOWS ? { COPILOT_CLI_DIST_DIR: CLI_DIST_DIR } : {}),
  };
  if (process.platform === 'win32') {
    // The SDK replaces, rather than merges, the child environment. Keep the
    // Windows OS/shell inputs, but isolate every home/config/temp root. Do not
    // inherit credentials, the caller's Copilot session, or the user's profile.
    for (const name of ['SystemRoot', 'WINDIR', 'ComSpec', 'PATHEXT', 'ProgramFiles', 'ProgramFiles(x86)', 'ProgramW6432']) {
      if (process.env[name]) env[name] = process.env[name];
    }
    const home = path.join(options.data, 'home');
    Object.assign(env, {
      HOME: home,
      USERPROFILE: home,
      HOMEDRIVE: path.parse(home).root.replace(/[\\/]$/, ''),
      HOMEPATH: home.slice(path.parse(home).root.length - 1),
      APPDATA: path.join(options.data, 'config', 'Roaming'),
      LOCALAPPDATA: path.join(options.data, 'cache', 'Local'),
      XDG_CONFIG_HOME: path.join(options.data, 'config'),
      XDG_CACHE_HOME: path.join(options.data, 'cache'),
      TEMP: path.join(options.data, 'tmp'),
      TMP: path.join(options.data, 'tmp'),
      TMPDIR: path.join(options.data, 'tmp'),
    });
    fs.mkdirSync(env.APPDATA, { recursive: true });
    fs.mkdirSync(env.LOCALAPPDATA, { recursive: true });
  }
  if (options.ownedTemporary) {
    const temporary = hostTemporary(options.data);
    Object.assign(env, { TEMP: temporary, TMP: temporary, TMPDIR: temporary });
  }
  const record = {
    caseName: options.caseName,
    root: options.root,
    data: options.data,
    sessionId: randomUUID(),
    events: {},
    delegationEvents: [],
    permissions: [],
    cleanup: {},
  };
  const rawProfiles = {
    dude: rawProfileEvidence(options.root, 'dude.agent.md'),
    specLead: rawProfileEvidence(options.root, 'dude-spec-lead.agent.md'),
  };
  const blankPlan = options.caseName === 'blank-non-git' || options.caseName === 'blank-git'
    ? captureFixture({
      root: options.root,
      intent: blankIntent(options.caseName),
      slug: blankSlug(options.caseName),
      evidence: path.join(RUN, `${options.caseName}-evidence`),
      classified: options.caseName === 'blank-git',
    })
    : null;
  record.rawProfiles = rawProfiles;
  record.childEnvironment = env;
  const usesV2Sdk = typeof RuntimeConnection.forSpawnedStdio === 'function'
    && typeof RuntimeConnection.forStdio !== 'function';
  const client = new CopilotClient(usesV2Sdk ? {
    mode: 'coding-agent',
    runtime: RuntimeConnection.forSpawnedStdio({
      path: SESSION_RUNTIME,
      workingDirectory: options.root,
      baseDirectory: path.join(options.data, 'copilot'),
      env,
    }),
    github: { useLoggedInUser: false },
    observability: { logLevel: 'debug' },
  } : {
    connection: RuntimeConnection.forStdio({ path: SESSION_RUNTIME }),
    workingDirectory: options.root,
    baseDirectory: path.join(options.data, 'copilot'),
    env,
    useLoggedInUser: false,
    logLevel: 'debug',
  });
  try {
  await bounded(`${options.caseName} client.start`, () => client.start(), 45_000);
  record.hostStatus = await client.getStatus();
  const permissionHandler = (request, invocation) => {
      const args = request.args && typeof request.args === 'object'
        ? request.args
        : {};
      const toolName = request.toolName ?? null;
      const exactSession = invocation.sessionId === record.sessionId;
      const exactStageCreate = request.kind === 'write'
        && blankPlan
        && request.fileName === blankPlan.stagePath
        && request.newFileContents === blankPlan.bytes.toString('utf8')
        && /^call_blank-(?:non-git|git)_spec_create_stage$/.test(String(request.toolCallId));
      const exactStageRead = request.kind === 'read'
        && blankPlan
        && request.path === blankPlan.stagePath
        && /^call_blank-(?:non-git|git)_spec_read_stage$/.test(String(request.toolCallId));
      const exactCanonicalRead = request.kind === 'read'
        && blankPlan
        && request.path === blankPlan.canonicalPath
        && /^call_blank-(?:non-git|git)_read_canonical$/.test(String(request.toolCallId));
      const exactSkillRead = request.kind === 'read'
        && request.path === path.join(
          options.root,
          '.github/skills/dude-feature-definition/SKILL.md',
        )
        && /^(?:call_blank-(?:non-git|git)_spec_read_definition_skill|call_t012_spec_read_skill_[bc])$/
          .test(String(request.toolCallId));
      const exactMockEdit = request.kind === 'write'
        && request.fileName === path.join(options.root, ...MOCK_PATH.split('/'))
        && [renderMock('B').toString('utf8'), renderMock('C').toString('utf8')]
          .includes(request.newFileContents)
        && /^call_t012_spec_edit_[bc]$/.test(String(request.toolCallId));
      const exactMockRead = request.kind === 'read'
        && request.path === path.join(options.root, ...MOCK_PATH.split('/'))
        && /^call_t012_spec_(?:view_[ab]_for_[bc]|read_[bc])$/.test(String(request.toolCallId));
      const exactPublisher = request.kind === 'shell'
        && blankPlan
        && request.fullCommandText === publisherCommand(blankPlan, options.root)
        && !/[\n\r`;]|&&|\|\||\$\(/.test(request.fullCommandText)
        && request.toolCallId === `call_${options.caseName}_publish_capture`;
      const exactHandoff = request.kind === 'custom-tool'
        && toolName === 'dude_needs_you'
        && request.args && typeof request.args === 'object'
        && ['request', 'acknowledge'].includes(request.args.op)
        && /^(?:call_blank-(?:non-git|git)_capture_ack|call_t012_(?:review_[abc]|ack_[abc]|permission|cancel|outside))$/
          .test(String(request.toolCallId));
      const exactExtensionLaunch = request.kind === 'extension-launch'
        && (request.extensionName === 'project:dude' || request.extensionName === 'dude');
      const accepted = (exactSession
        && (exactHandoff || exactPublisher || exactExtensionLaunch
          || Boolean(options.approve?.(request))))
        || exactStageCreate || exactStageRead || exactCanonicalRead
        || exactSkillRead || exactMockEdit || exactMockRead;
      const permissionInput = request.kind === 'read'
        ? { kind: request.kind, path: request.path }
        : request.kind === 'write'
          ? {
            kind: request.kind,
            fileName: request.fileName,
            newFileRevision: typeof request.newFileContents === 'string'
              ? revision(request.newFileContents) : null,
          }
          : request.kind === 'shell'
            ? { ...request }
            : {
              kind: request.kind,
              toolName,
              op: typeof args.op === 'string' ? args.op : null,
              toolArgumentsRevision: revision(JSON.stringify(args)),
            };
      record.permissions.push({
        kind: request.kind,
        toolName,
        toolCallId: request.toolCallId ?? null,
        invocationSessionId: invocation.sessionId,
        argsRevision: revision(JSON.stringify(permissionInput)),
        target: request.kind === 'read' ? request.path
          : request.kind === 'write' ? request.fileName
            : request.kind === 'shell' ? request.fullCommandText
            : typeof args.path === 'string'
              ? args.path
              : typeof args.command === 'string' ? args.command : null,
        requestDetails: permissionInput,
        decision: accepted ? 'approve-once' : 'reject',
      });
      note('permission-decision', record.permissions.at(-1));
      return accepted
        ? { kind: 'approve-once' }
        : { kind: 'reject', feedback: 'Only the installed Dude handoff is allowed in this fixture.' };
    };
  const eventHandler = (event) => {
      record.events[event.type] = (record.events[event.type] ?? 0) + 1;
      if (event.agentId || event.type.startsWith('subagent.')) {
        const data = {};
        for (const key of [
          'agentId', 'agentName', 'agentType', 'name', 'description',
          'toolCallId', 'status', 'sessionId',
        ]) {
          const value = event.data?.[key];
          if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
            data[key] = value;
          }
        }
        record.delegationEvents.push({
          type: event.type,
          id: event.id,
          agentId: event.agentId ?? null,
          data,
        });
      }
    };
  const session = await bounded(`${options.caseName} createSession`, () => client.createSession(usesV2Sdk ? {
    sessionId: record.sessionId,
    workingDirectory: options.root,
    configDirectory: path.join(options.data, 'copilot'),
    enableConfigDiscovery: true,
    extensions: { enabled: true, sdkPath: SDK },
    model: 't012/gpt-4.1',
    github: { capi: { enabled: false } },
    inference: {
      providers: [{
        name: 't012',
        type: 'openai',
        wireApi: 'completions',
        baseUrl: options.modelUrl,
      }],
      models: [{
        id: 'gpt-4.1',
        provider: 't012',
        modelId: 'gpt-4.1',
        wireModel: 't012-deterministic-local-fixture',
        maxOutputTokens: 1_024,
      }],
      defaultProvider: 't012',
      capabilities: {
        supports: { vision: true },
        limits: {
          vision: {
            supported_media_types: ['image/png'],
            max_prompt_images: 4,
            max_prompt_image_size: 8 * 1024 * 1024,
          },
        },
      },
    },
    permissions: { onRequest: permissionHandler },
    events: { onEvent: eventHandler },
  } : {
    sessionId: record.sessionId,
    workingDirectory: options.root,
    configDirectory: path.join(options.data, 'copilot'),
    enableConfigDiscovery: true,
    requestExtensions: true,
    extensionSdkPath: SDK,
    model: 'gpt-4.1',
    modelCapabilities: {
      supports: { vision: true },
      limits: {
        vision: {
          supported_media_types: ['image/png'],
          max_prompt_images: 4,
          max_prompt_image_size: 8 * 1024 * 1024,
        },
      },
    },
    provider: {
      type: 'openai',
      wireApi: 'completions',
      baseUrl: options.modelUrl,
      modelId: 'gpt-4.1',
      wireModel: 't012-deterministic-local-fixture',
      maxOutputTokens: 1_024,
    },
    enableSessionTelemetry: false,
    onPermissionRequest: permissionHandler,
    onEvent: eventHandler,
  }), 45_000);
  record.capabilities = session.capabilities;
  let extension;
  record.extensionListing = await until(async () => {
    const listing = await session.rpc.extensions.list();
    extension = listing.extensions.find((entry) => entry.id === 'project:dude');
    if (extension?.status === 'failed') throw new Error(`installed Dude extension failed: ${JSON.stringify(extension)}`);
    return extension?.status === 'running' ? listing : null;
  }, `${options.caseName} installed extension discovery`, 20_000);
  assert.ok(extension?.pid);
  record.extension = extension;
  const agents = await session.rpc.agent.list();
  record.agents = agents.agents.map((agent) => ({
    id: agent.id,
    name: agent.name,
    displayName: agent.displayName,
    source: agent.source,
    path: agent.path,
    userInvocable: agent.userInvocable,
    tools: agent.tools,
  }));
  const dude = agents.agents.find((agent) => (
    agent.id === 'dude' && agent.source === 'project'
  ));
  const specLead = agents.agents.find((agent) => (
    agent.id === 'dude-spec-lead' && agent.source === 'project'
  ));
  assert.equal(dude?.path, rawProfiles.dude.profilePath);
  assert.equal(specLead?.path, rawProfiles.specLead.profilePath);
  assert.deepEqual(dude?.tools, RAW_DUDE_TOOLS);
  assert.deepEqual(specLead?.tools, RAW_SPEC_LEAD_TOOLS);
  record.discoveredProfiles = [dude, specLead].map((agent) => ({
    id: agent.id,
    name: agent.name,
    source: agent.source,
    path: agent.path,
    tools: agent.tools,
    profileRevision: agent.id === 'dude'
      ? rawProfiles.dude.profileRevision : rawProfiles.specLead.profileRevision,
  }));
  record.selectedAgent = (await session.rpc.agent.select({ name: dude.id })).agent;
  record.selectedAgentAfterExtension = record.selectedAgent;
  record.agentAfterSelectionCheck = await session.rpc.agent.getCurrent();
  record.extensionProcess = processRow(extension.pid);
  assert.ok(record.extensionProcess);
  record.hostProcess = processRow(record.extensionProcess.ppid);
  assert.ok(record.hostProcess);
  assert.equal(record.hostProcess.ppid, process.pid,
    'extension parent is not this driver-owned installed CLI');
  if (WINDOWS) {
    assert.equal(sameExecutable(record.hostProcess.executable, CLI), true,
      `installed CLI runtime is not the configured launcher: ${record.hostProcess.executable}`);
    assert.equal(sameExecutable(record.extensionProcess.executable, CLI), true,
      `extension host is not the launcher's single executable: ${record.extensionProcess.executable}`);
  }
  const canvases = await session.rpc.canvas.list();
  record.canvasList = canvases;
  const capability = canvases.canvases.find((entry) => (
    entry.extensionId === 'project:dude' && entry.canvasId === 'dude'
  ));
  assert.ok(capability, 'installed Dude canvas was not registered');
  const instanceId = `t012-${options.caseName}-${randomUUID()}`;
  const canvas = await session.rpc.canvas.open({
    extensionId: capability.extensionId,
    canvasId: capability.canvasId,
    instanceId,
  });
  assert.equal(new URL(canvas.url).hostname, '127.0.0.1');
  record.canvas = { ...canvas, url: new URL(canvas.url).origin + '/' };
  return { client, session, canvas, instanceId, record };
  } catch (error) {
    record.startupError = safeError(error);
    try {
      record.cleanup.stopErrors = (await bounded('failed host client.stop', () => client.stop(), 15_000))
        .map(safeError);
    } catch (stopError) {
      record.cleanup.stopError = safeError(stopError);
      await bounded('failed host forceStop', () => client.forceStop(), 8_000);
    } finally {
      fs.writeFileSync(path.join(RUN, `${options.caseName}-startup-failure.json`),
        `${JSON.stringify(record, null, 2)}\n`);
    }
    throw error;
  }
}

/** @param {Awaited<ReturnType<typeof createInstalledHost>>} host */
async function closeInstalledHost(host) {
  // A Canvas close returns once its server has closed, and Node keeps a connection that has not yet
  // completed a request, such as the speculative one a browser opens for a page load, until the browser
  // drops it: Edge does so after about ten seconds. The wait is bounded well above that, and recorded.
  const closing = Date.now();
  try {
    await bounded('canvas.close', () => host.session.rpc.canvas.close({
      instanceId: host.canvas.instanceId,
    }), CANVAS_CLOSE_DEADLINE);
    host.record.cleanup.canvasClosed = true;
  } catch (error) {
    host.record.cleanup.canvasCloseError = safeError(error);
  }
  host.record.cleanup.canvasCloseMs = Date.now() - closing;
  try {
    await bounded('session.disconnect', () => host.session.disconnect(), 8_000);
    host.record.cleanup.sessionDisconnected = true;
  } catch (error) {
    host.record.cleanup.sessionDisconnectError = safeError(error);
  }
  try {
    await bounded('client.deleteSession', () => host.client.deleteSession(host.record.sessionId), 8_000);
    host.record.cleanup.sessionDeleted = true;
  } catch (error) {
    host.record.cleanup.sessionDeleteError = safeError(error);
  }
  try {
    const errors = await bounded('client.stop', () => host.client.stop(), 15_000);
    host.record.cleanup.stopErrors = errors.map(safeError);
  } catch (error) {
    host.record.cleanup.stopError = safeError(error);
    await host.client.forceStop();
    host.record.cleanup.forcedOwnedClientStop = true;
  }
  try {
    host.record.cleanup.extensionStillRunning = Boolean(
      host.record.extensionProcess && processRow(host.record.extensionProcess.pid),
    );
    host.record.cleanup.hostStillRunning = Boolean(
      host.record.hostProcess && processRow(host.record.hostProcess.pid),
    );
  } catch (error) {
    // Leave both unknown so the final cleanup assertions fail rather than pass.
    host.record.cleanup.processProbeError = safeError(error);
  }
}

/** @param {Awaited<ReturnType<typeof createInstalledHost>>} host */
async function reopenInstalledCanvas(host) {
  await host.session.rpc.canvas.close({ instanceId: host.canvas.instanceId });
  const capability = host.record.canvasList.canvases.find((entry) => (
    entry.extensionId === 'project:dude' && entry.canvasId === 'dude'
  ));
  assert.ok(capability);
  const canvas = await host.session.rpc.canvas.open({
    extensionId: capability.extensionId,
    canvasId: capability.canvasId,
    instanceId: `t012-reopen-${randomUUID()}`,
  });
  host.canvas = canvas;
  host.instanceId = canvas.instanceId;
  host.record.canvas = { ...canvas, url: new URL(canvas.url).origin + '/' };
  return canvas;
}

/**
 * @param {string} canvasUrl
 * @param {string} pathname
 * @param {unknown} body
 */
async function postCanvas(canvasUrl, pathname, body) {
  const origin = new URL(canvasUrl).origin;
  const response = await fetch(new URL(pathname, canvasUrl), {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  let value;
  try {
    value = await response.json();
  } catch {
    value = null;
  }
  return { status: response.status, body: value };
}

/** @param {string} canvasUrl */
async function readNeedsYou(canvasUrl) {
  const response = await fetch(new URL('/api/needs-you', canvasUrl), {
    signal: AbortSignal.timeout(10_000),
  });
  assert.equal(response.status, 200);
  return response.json();
}

/** @param {string} root */
function installedAboutMetadata(root) {
  const document = parseManifestDocument(
    fs.readFileSync(path.join(root, '.dude', 'metadata', 'bundle-manifest.md')),
    'installed-host bundle manifest',
  );
  const recordPath = path.join(root, ...BASE_RELEASE_PATH.split('/'));
  const record = fs.existsSync(recordPath) ? parseDevelopmentBaseRelease(fs.readFileSync(recordPath)) : null;
  return {
    installedRef: document.data.installed_ref ?? null,
    sourceRef: document.data.source_ref ?? null,
    sourceRepo: document.data.source_repo,
    baseRecord: record && { source_repo: record.source_repo, base_release: record.base_release },
  };
}

/** @param {string} canvasUrl */
async function readAbout(canvasUrl) {
  const response = await fetch(new URL('/api/about', canvasUrl), {
    signal: AbortSignal.timeout(10_000),
  });
  const body = await response.json();
  return {
    status: response.status,
    cacheControl: response.headers.get('cache-control'),
    body,
  };
}

/** @param {string} canvasUrl */
async function readCanvasProjection(canvasUrl) {
  const response = await fetch(new URL('/api/projection', canvasUrl), {
    signal: AbortSignal.timeout(10_000),
  });
  assert.equal(response.status, 200);
  return response.json();
}

/**
 * The UI commits selection before its asynchronous repository read settles.
 * Wait for the installed server projection, not only the local heading.
 * @param {string} canvasUrl
 * @param {string} ideaPath
 * @param {string} label
 */
function awaitSelectedProjection(canvasUrl, ideaPath, label) {
  return until(async () => {
    const current = await readCanvasProjection(canvasUrl);
    return current.projection?.selected?.ideaPath === ideaPath
      && current.projection.selected.explicit === true
      ? current
      : null;
  }, label);
}

/** @param {string} canvasUrl */
async function readWorkIndex(canvasUrl) {
  const response = await fetch(new URL('/api/work-index', canvasUrl), {
    signal: AbortSignal.timeout(10_000),
  });
  assert.equal(response.status, 200);
  return response.json();
}

/**
 * Observe one real installed-host About read and its rendered installation
 * record: the release case by default, or a pre-seeded development base.
 * Settings is already open with no modal dialog over it (after an install,
 * Show in Installed has closed the pack action dialog), so About takes a real
 * pointer click.
 * @param {Cdp} page
 * @param {string} canvasUrl
 * @param {string} root
 * @param {string} name
 * @param {string[]} cliVersions
 * @param {typeof RELEASE_ABOUT | typeof DEVELOPMENT_ABOUT} [expected]
 */
async function observeInstalledAbout(page, canvasUrl, root, name, cliVersions, expected = RELEASE_ABOUT) {
  const recorded = installedAboutMetadata(root);
  assert.deepEqual(recorded, expected.recorded,
    `the ${expected.label} fixture carries its pre-seeded installation record`);
  const api = await readAbout(canvasUrl);
  assert.deepEqual(api, {
    status: 200,
    cacheControl: 'no-store',
    body: {
      installedRef: recorded.installedRef,
      sourceRef: recorded.sourceRef,
      baseRelease: expected.baseRelease,
    },
  }, `the installed extension reads About from its ${expected.label} metadata`);
  await click(page, `document.querySelector('[data-settings-section="about"]')`);
  await until(() => evaluate(page, `document.querySelector('[data-about-facts]')
    ?.getAttribute('aria-busy') === 'false'`), `${name} installed About facts`, 10_000);
  const ui = await evaluate(page, `(() => {
    const link = document.querySelector('[data-about-repository]');
    return {
      rows: [...document.querySelectorAll('[data-about-facts] > div')].map(row =>
        [...row.children].map(node => node.textContent.replace(/\\s+/g, ' ').trim())),
      note: document.querySelector('[data-about-note]')?.textContent.replace(/\\s+/g, ' ').trim(),
      link: link ? {
        text: link.textContent.replace(/\\s+/g, '').trim(),
        href: link.href,
        target: link.target,
        rel: link.rel,
      } : null,
      footer: document.querySelector('footer[aria-label="Workspace status"] > span:last-child')?.textContent.trim(),
      reloadVisible: Boolean(document.querySelector('[aria-label="Reload packs"]')?.getClientRects().length),
      selectedSection: document.querySelector('[data-settings-section][aria-selected="true"]')
        ?.getAttribute('data-settings-section'),
      panelText: document.querySelector('[data-about-panel]')?.innerText,
    };
  })()`);
  assert.deepEqual({
    rows: ui.rows,
    note: ui.note,
    link: ui.link,
    footer: ui.footer,
    reloadVisible: ui.reloadVisible,
    selectedSection: ui.selectedSection,
  }, {
    rows: expected.rows,
    note: 'Recorded installation metadata; installed files are not verified.',
    link: {
      text: 'https://github.com/E-G-C/dude',
      href: 'https://github.com/E-G-C/dude',
      target: '_blank',
      rel: 'noopener noreferrer',
    },
    footer: expected.footer,
    reloadVisible: false,
    selectedSection: 'about',
  }, `the installed UI displays the recorded ${expected.label} metadata, credit, and the official repository`);
  for (const version of cliVersions.filter(Boolean)) {
    assert.equal(ui.panelText.includes(version), false,
      `About must not substitute installed CLI version ${version} for the recorded Dude release`);
  }
  return {
    recorded,
    api,
    ui,
    screenshot: await screenshot(page, `installed-about-${name}`),
    renderer: 'owned Edge/CDP URL returned by the installed copilot.exe host; desktop embedding is not observed',
  };
}

/** @param {Cdp} page */
async function returnInstalledPacks(page) {
  await click(page, `document.querySelector('[data-settings-section="packs"]')`);
  await until(() => evaluate(page, `document.querySelector('[data-settings-section="packs"]')
    ?.getAttribute('aria-selected') === 'true'`), 'installed Packs section restored');
}

/**
 * The bytes this installed Canvas actually serves for the frontend bundle and
 * the Review engine it loads. Installed-file parity alone cannot show that the
 * running server read those files, so the gesture proof below rests on these.
 * @param {string} canvasUrl
 */
async function servedIdentity(canvasUrl) {
  const served = {};
  for (const [route, expected] of [
    ['/assets/app.css', SOURCE_CSS_SHA256],
    ['/assets/app.js', SOURCE_APP_SHA256],
    ['/assets/app.js.LEGAL.txt', SOURCE_LEGAL_SHA256],
    ['/assets/pele.js', SOURCE_PELE_SHA256],
    ['/assets/viewer.js', sha256(sourceBytes('src/extensions/dude/ui/assets/viewer.js'))],
    ...Object.entries(SOURCE_REVIEW_MODULES).map(([relative, expected]) => (
      [`/${relative.slice('ui/'.length)}`, expected]
    )),
  ]) {
    const response = await fetch(new URL(route, canvasUrl), { signal: AbortSignal.timeout(10_000) });
    assert.equal(response.status, 200, `installed Canvas did not serve ${route}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    const actual = sha256(bytes);
    assert.equal(actual, expected, `served ${route} is not the current source`);
    served[route] = { bytes: bytes.length, sha256: actual };
  }
  return served;
}

/** @param {string} root */
function installedParity(root) {
  const runtime = [
    'extension.mjs',
    'lib/a2ui.mjs',
    'lib/about.mjs',
    'lib/canvas-server.mjs',
    'lib/canvas-preferences.mjs',
    'lib/save-as.mjs',
    'lib/projection.mjs',
    'lib/packs.mjs',
    'lib/pack-action.mjs',
    // 072: the update controller and its action child, which the installed extension runs and replaces.
    'lib/bundle-upgrade.mjs',
    'lib/upgrade-action.mjs',
    // 089: the session's GitHub sign-in controller, which the installed extension creates at load.
    'lib/github-session.mjs',
    // 099: rich New Work intake services and session-temp upload staging store.
    'lib/new-work-intake.mjs',
    'lib/catalog-reader.mjs',
    'lib/needs-you.mjs',
    'lib/project-artifacts.mjs',
    'lib/review.mjs',
    'lib/review/browser.mjs',
    'lib/review/data.mjs',
    'lib/review/png.mjs',
    'ui/index.html',
    'ui/assets/app.css',
    'ui/assets/app.js',
    'ui/assets/app.js.LEGAL.txt',
    'ui/assets/pele.js',
    'ui/assets/viewer.js',
    'ui/review/engine.mjs',
    'ui/review/geometry.mjs',
    'ui/review/shapes.mjs',
    'ui/review/inspector.mjs',
    'ui/review/panel.mjs',
    'ui/review/capture.mjs',
    'ui/review/bridge.mjs',
    'ui/review/image-editor.mjs',
    'ui/review/styles.css',
    'ui/review/NOTICE.txt',
  ];
  const pairs = {};
  for (const relative of runtime) {
    const authored = sourceBytes(`src/extensions/dude/${relative}`);
    const installed = fs.readFileSync(path.join(root, '.github/extensions/dude', ...relative.split('/')));
    assert.equal(installed.equals(authored), true, `installed runtime drift: ${relative}`);
    pairs[relative] = sha256(installed);
  }
  assert.equal(pairs['ui/assets/app.css'], SOURCE_CSS_SHA256);
  assert.equal(pairs['ui/assets/app.js'], SOURCE_APP_SHA256);
  assert.equal(pairs['ui/assets/app.js.LEGAL.txt'], SOURCE_LEGAL_SHA256);
  assert.equal(pairs['ui/assets/pele.js'], SOURCE_PELE_SHA256);
  for (const [relative, expected] of Object.entries(SOURCE_REVIEW_MODULES)) {
    assert.equal(pairs[relative], expected, `installed Review module is not the current source: ${relative}`);
  }
  // The 073 core modules outside the extension: the saved-sources parser and writer Canvas and Compose share,
  // Compose and its Sources procedure, the lint that checks the sources document, and bundle upgrade's two
  // Compose calls. Each is the installed owner's own tool, so each must be the authored bytes. Compose's
  // remote acquisition and the GitHub transport it imports load only for a remote read, so they are checked too.
  const skills = {};
  for (const relative of [
    'dude-engine/lib/pack-sources.mjs',
    'dude-engine/lib/github-content.mjs',
    'dude-compose/compose.mjs',
    'dude-compose/lib/pack-acquisition.mjs',
    'dude-compose/SKILL.md',
    'dude-lint/lint.mjs',
    'dude-bundle-upgrade/upgrade.mjs',
    'dude-bundle-upgrade/lib/release-source.mjs',
    'dude-bundle-import/SKILL.md',
    'dude-feature-definition/attachments.mjs',
  ]) {
    const authored = sourceBytes(`src/skills/${relative}`);
    const installed = fs.readFileSync(path.join(root, '.github/skills', ...relative.split('/')));
    assert.equal(installed.equals(authored), true, `installed core skill drift: ${relative}`);
    skills[relative] = sha256(installed);
  }
  const forbidden = [
    '.github/extensions/dude/frontend',
    '.github/extensions/dude/a2ui.test.mjs',
    '.github/extensions/dude/needs-you.test.mjs',
    '.github/extensions/dude/new-work-intake.test.mjs',
    '.github/extensions/dude/lib/github-session.test.mjs',
    '.github/extensions/dude/review.test.mjs',
    '.github/extensions/dude/node_modules',
    'scripts/dude-canvas-ui',
  ].filter((relative) => fs.existsSync(path.join(root, ...relative.split('/'))));
  assert.deepEqual(forbidden, []);
  // A release ships no saved sources: that file belongs to the project, and a fresh install has none.
  assert.equal(fs.existsSync(path.join(root, ...SOURCES_PATH.split('/'))), false,
    'a release ships no .dude/metadata/pack-sources.md');
  return { pairs, skills, forbidden };
}

/** Reuse a byte-checked disposable release when supplied; never build in ROOT.
 * @param {string} root
 */
function installRelease(root) {
  if (!RELEASE_DIR) return buildRelease({ repoRoot: ROOT, outDir: root, ref: 'v0.0.0-t012' });
  installedParity(RELEASE_DIR);
  const files = [];
  const collect = (directory, prefix = '') => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      assert.equal(entry.isSymbolicLink(), false, `prebuilt release contains a link: ${relative}`);
      if (entry.isDirectory()) collect(path.join(directory, entry.name), relative);
      else if (entry.isFile()) files.push(relative);
    }
  };
  collect(RELEASE_DIR);
  assert.equal(fs.existsSync(root), false, 'fixture install must not replace an existing directory');
  fs.cpSync(RELEASE_DIR, root, { recursive: true, errorOnExist: true, force: false });
  return { files: files.sort(), reused: RELEASE_DIR };
}

/** @param {string} root @param {'blank-non-git'|'blank-git'} kind */
function assertBlankInstall(root, kind) {
  for (const relative of ['.dude/ideas', '.dude/specs', '.beads']) {
    assert.equal(fs.existsSync(path.join(root, relative)), false);
  }
  const git = command('git', ['-C', root, 'rev-parse', '--show-toplevel']);
  assert.equal(git.exitCode, kind === 'blank-git' ? 0 : 128);
  return { gitExitCode: git.exitCode, topLevel: git.stdout.trim() || null };
}

/**
 * Capture the first idea from a blank install. With `development`, the
 * unsent idea first waits through one installed Settings > About visit that
 * reads the pre-seeded development base, and must return unchanged.
 * @param {Cdp} page @param {string} canvasUrl @param {string} intent
 * @param {{modelError:string|null}} modelState
 * @param {{root:string,name:string,cliVersions:string[]}|null} [development]
 */
async function driveBlankCapture(page, canvasUrl, intent, modelState, development = null) {
  const runtimeErrors = [];
  const network = [], foreignNetwork = [];
  page.on('Runtime.exceptionThrown', (event) => runtimeErrors.push(event));
  page.on('Network.requestWillBeSent', (event) => {
    if (event.request.url.startsWith(canvasUrl)) {
      network.push({ method: event.request.method, path: new URL(event.request.url).pathname });
    } else if (/^https?:/.test(event.request.url)
      && !['127.0.0.1', 'localhost'].includes(new URL(event.request.url).hostname)) {
      foreignNetwork.push(event.request.url);
    }
  });
  await navigate(page, canvasUrl, 360);
  await visible(page, 'No work yet in this repository');
  await clickRailTab(page, 'new');
  // SC-008: Canvas capture never prompts for classification.
  assert.equal(await evaluate(page, `document.querySelectorAll('[data-base-capture] select, [data-base-capture] [role="radiogroup"], [data-base-capture] [role="combobox"]').length`),
    0, 'SC-008: Canvas base capture asks no classification question');
  await fill(page, field('Describe the work'), intent);
  let about = null;
  if (development) {
    await clickRailTab(page, 'packs');
    await until(() => evaluate(page, `document.querySelector('[aria-label="Reload packs"]')
      ?.getAttribute('aria-busy') === 'false'`), `${development.name} installed Settings pack read`);
    about = await observeInstalledAbout(page, canvasUrl, development.root, `${development.name}-development`,
      development.cliVersions, DEVELOPMENT_ABOUT);
    await clickRailTab(page, 'new');
    assert.equal(await evaluate(page, `${field('Describe the work')}.value`), intent,
      'the unsent work draft returns unchanged after the installed About visit');
    about.returnedDraftSha256 = sha256(intent);
  }
  const actionLabel = development?.submit ? 'Brainstorm with Dude' : 'Save for later';
  await click(page, button(actionLabel));
  /** @type {string[]} */
  const captureStates = [];
  await until(async () => {
    if (modelState.modelError) return true;
    const title = await evaluate(page, `(() => {
      const text = document.querySelector('[data-base-capture]')?.innerText || '';
      if (/\\.dude\\/ideas\\/\\d{3}-/.test(text)) return 'Saved';
      return ['Sent to Dude', 'Delivery uncertain', 'Sending'].find((entry) => text.includes(entry)) ?? null;
    })()`);
    if (title && captureStates.at(-1) !== title) captureStates.push(title);
    return title === 'Saved';
  }, 'installed blank capture');
  if (modelState.modelError) throw new Error(modelState.modelError);
  assert.equal(captureStates.at(-1), 'Saved');
  await clickRailTab(page, 'overview');
  // SC-008: verify quiet classification display in Workbench (Fix · Code for clear defect, nothing for vague).
  const capturedPath = modelState.capture?.ideaPath;
  await until(() => evaluate(page, `Boolean(document.querySelector('[data-work-path="${capturedPath}"]'))`),
    'captured work item listed in Workbench');
  const displayedWords = await evaluate(page, `document.querySelector('[data-work-path="${capturedPath}"] [data-work-intent], [data-work-path="${capturedPath}"] [data-work-domain]')?.textContent.trim() ?? null`);
  if (development?.classified) {
    assert.equal(displayedWords, 'Fix · Code', 'SC-008: clear defect recorded internal classification quietly');
  } else {
    assert.equal(displayedWords, null, 'SC-008: vague Save for later records no classification and displays nothing in Canvas');
  }
  assert.deepEqual(runtimeErrors, []);
  assert.deepEqual(network.filter((entry) => entry.method === 'POST' && /^\/api\/(?:new-work|needs-you)\//.test(entry.path))
    .map((entry) => entry.path), ['/api/new-work/submit'], 'the idea is sent once, through New Work alone');
  assert.equal(network.filter((entry) => entry.path === '/api/about').length, development ? 1 : 0);
  if (development) assert.deepEqual(foreignNetwork, [], 'installed About rendering contacts no other origin');
  return { network, foreignNetwork, about, captureStates, displayedWords, screenshot: await screenshot(page, `blank-${sha256(intent).slice(0, 8)}`) };
}

/**
 * Drive the installed Settings pack install through the pack action dialog:
 * the installed extension's Compose preview, one Install click, the success
 * view, and Show in Installed after the automatic reread, with no agent turn,
 * Needs you request, or chat message. About visits before and after the
 * install keep the current work and the Packs selection.
 * @param {Cdp} page
 * @param {string} canvasUrl
 * @param {ReturnType<typeof seedPackFixture>} fixture
 * @param {string[]} cliVersions
 */
async function driveInstalledPackRoundTrip(page, canvasUrl, fixture, cliVersions) {
  const network = [], foreignNetwork = [];
  const runtimeErrors = [];
  page.on('Runtime.exceptionThrown', (event) => runtimeErrors.push(event));
  page.on('Network.requestWillBeSent', (event) => {
    if (event.request.url.startsWith(canvasUrl)) {
      network.push({
        method: event.request.method,
        path: new URL(event.request.url).pathname,
        body: event.request.postData ? JSON.parse(event.request.postData) : null,
      });
    } else if (/^https?:/.test(event.request.url)
      && !['127.0.0.1', 'localhost'].includes(new URL(event.request.url).hostname)) {
      foreignNetwork.push(event.request.url);
    }
  });
  const beforeProfile = fs.readFileSync(fixture.profile);
  assert.equal(fs.existsSync(fixture.destination), false);
  await navigate(page, canvasUrl, 1440);
  await fill(page, `document.querySelector('input[aria-label="Filter work by number or title"]')`, 'installed pack host');
  await click(page, `document.querySelector('[data-work-path="${fixture.work.ideaPath}"]')`);
  await until(() => evaluate(page, `document.querySelector('header [aria-label^="Find work"]')
    ?.getAttribute('aria-label')?.includes('Installed pack host continuity')`), 'installed current-work selection');
  const selectedProjection = await awaitSelectedProjection(
    canvasUrl,
    fixture.work.ideaPath,
    'installed current-work server projection',
  );
  const currentWork = {
    identity: await evaluate(page, `document.querySelector('header [aria-label^="Find work"]')
      ?.getAttribute('aria-label')?.replace(/\\s+/g, ' ').trim()`),
    selected: selectedProjection.projection?.selected ?? null,
  };
  assert.equal(currentWork.identity.includes('002'), true);
  assert.equal(currentWork.identity.includes('Installed pack host continuity'), true);
  assert.deepEqual({
    title: currentWork.selected?.title,
    ideaPath: currentWork.selected?.ideaPath,
    slug: currentWork.selected?.slug,
    specPath: currentWork.selected?.specPath,
  }, {
    title: 'Installed pack host continuity',
    ideaPath: fixture.work.ideaPath,
    slug: 'installed-pack-host',
    specPath: fixture.work.specPath,
  });
  assert.equal(typeof currentWork.selected?.explicit, 'boolean');

  await clickRailTab(page, 'packs');
  await until(() => evaluate(page, `document.querySelector('[aria-label="Reload packs"]')
    ?.getAttribute('aria-busy') === 'false'`), 'installed Settings pack read');
  assert.equal(await evaluate(page, `document.querySelector('[data-pack-context="installed"]')
    ?.getAttribute('aria-selected')`), 'true');
  // Entering Settings > Packs reads installed packs and saved sources, and no catalog: one explicit
  // Reload reads the catalogs, so Available lists the pack (its row key names its source).
  await evaluate(page, `performance.setResourceTimingBufferSize(1000); performance.clearResourceTimings()`);
  await click(page, `document.querySelector('[aria-label="Reload packs"]')`);
  await until(() => evaluate(page, `performance.getEntriesByType('resource').some(entry => {
    const url = new URL(entry.name); return url.pathname === '/api/packs' && url.search === '?discover=1'; })`), 'installed-host explicit catalog read');
  await until(() => evaluate(page, `document.querySelector('[aria-label="Reload packs"]')
    ?.getAttribute('aria-busy') === 'false'`), 'installed-host catalog read commits');
  await click(page, `document.querySelector('[data-pack-context="available"]')`);
  await until(() => evaluate(page, `Boolean(document.querySelector(
    '[data-pack-row^="pack:${PACK_NAME}@"]'
  ))`), 'installed-host available pack row');
  await click(page, `document.querySelector('[data-pack-row^="pack:${PACK_NAME}@"]')`);
  assert.equal(await evaluate(page, `document.querySelector('[data-pack-description]')
    ?.textContent.trim()`), 'Deterministic installed-host pack round trip.');
  const packsBeforeAbout = await evaluate(page, `({
    context: document.querySelector('[data-pack-context][aria-selected="true"]')?.dataset.packContext,
    detail: document.querySelector('[data-pack-detail]')?.dataset.packDetail,
    detailOpen: Boolean(document.querySelector('[data-pack-detail]')?.open),
  })`);
  const aboutBeforeRequest = await observeInstalledAbout(
    page,
    canvasUrl,
    fixture.root,
    'before-request',
    cliVersions,
    fixture.about,
  );
  await returnInstalledPacks(page);
  assert.deepEqual(await evaluate(page, `({
    context: document.querySelector('[data-pack-context][aria-selected="true"]')?.dataset.packContext,
    detail: document.querySelector('[data-pack-detail]')?.dataset.packDetail,
    detailOpen: Boolean(document.querySelector('[data-pack-detail]')?.open),
  })`), packsBeforeAbout, 'installed Packs selection survives its local About visit');
  await clickRailTab(page, 'overview');
  await click(page, `document.querySelector('[data-work-path="${fixture.work.ideaPath}"]')`);
  await until(() => evaluate(page, `document.querySelector('header [aria-label^="Find work"]')
    ?.getAttribute('aria-label')?.includes('Installed pack host continuity')`), 'installed current work after About');
  const returnedProjection = await readCanvasProjection(canvasUrl);
  assert.deepEqual({
    identity: await evaluate(page, `document.querySelector('header [aria-label^="Find work"]')
      ?.getAttribute('aria-label')?.replace(/\\s+/g, ' ').trim()`),
    selected: returnedProjection.projection?.selected ?? null,
  }, currentWork, 'installed current-work identity survives About');
  await clickRailTab(page, 'packs');
  await until(() => evaluate(page, `document.querySelector('[aria-label="Reload packs"]')
    ?.getAttribute('aria-busy') === 'false'`), 'installed Settings re-entry pack read');
  assert.equal(await evaluate(page, `document.querySelector('[data-pack-context="installed"]')
    ?.getAttribute('aria-selected')`), 'true');
  await click(page, `document.querySelector('[data-pack-context="available"]')`);
  await until(() => evaluate(page, `Boolean(document.querySelector(
    '[data-pack-row^="pack:${PACK_NAME}@"]'
  ))`), 'installed-host available pack row after About');
  await click(page, `document.querySelector('[data-pack-row^="pack:${PACK_NAME}@"]')`);

  // The pack action dialog: the installed extension previews with Compose, and one click installs.
  const phase = (value) => until(() => evaluate(page, `document.querySelector('[data-pack-action-dialog]')
    ?.getAttribute('data-pack-action-phase') === ${JSON.stringify(value)}`), `installed pack action ${value}`, 45_000);
  const body = () => evaluate(page, `document.querySelector('[data-pack-action-body]')?.innerText.replace(/\\s+/g, ' ').trim() ?? null`);
  await click(page, `document.querySelector('[data-pack-operation="install"]')`);
  await phase('ready');
  const preview = await body();
  const item = path.posix.basename(PACK_DESTINATION).replace(/\.instructions\.md$/, '');
  for (const text of ['Adds 1 item', `${item} Instructions`, 'Required tools node: found', 'Source Local library - Local folder', 'Show files (1)']) {
    assert.equal(preview.includes(text), true, `the preview shows ${JSON.stringify(text)}: ${preview}`);
  }
  assert.equal(preview.includes('Third-party source'), false, 'the default catalog is not a third-party source');
  assert.equal(fs.existsSync(fixture.destination), false, 'no projected artifact exists before the click');
  assert.equal(fs.readFileSync(fixture.profile).equals(beforeProfile), true, 'profile bytes remain exact before the click');
  const started = Date.now();
  await click(page, `document.querySelector('[data-pack-action-primary]')`);
  await phase('success');
  const elapsedMs = Date.now() - started;
  const success = await body();
  assert.equal(success.startsWith(`Installed ${PACK_NAME} `), true, success);
  assert.equal(fs.readFileSync(fixture.destination).equals(fixture.instruction), true);
  assert.deepEqual(installedProfile(fixture.root).value.installed[PACK_NAME], {
    files: fixture.files,
    source: fixture.source,
  });
  await until(() => evaluate(page, `document.querySelector('[data-pack-action-show]')?.disabled === false`),
    'the automatic read lists the installed pack', 45_000);
  await click(page, `document.querySelector('[data-pack-action-show]')`);
  await until(() => evaluate(page, `Boolean(document.querySelector('[data-pack-row="pack:${PACK_NAME}"][aria-selected="true"]'))`),
    'Show in Installed selects the pack');
  const provider = await readNeedsYou(canvasUrl);
  assert.deepEqual([provider.requests.length, Object.hasOwn(provider, 'packRequests')], [0, false],
    'the install published no Needs you request, and the provider has no pack half');
  const actions = network.filter(entry => entry.path === '/api/packs/action');
  assert.deepEqual(actions.map(entry => entry.body.op), ['preview', 'apply']);
  assert.deepEqual(actions[0].body, { op: 'preview', operation: 'install', name: PACK_NAME },
    'a default-catalog preview names no source');
  const aboutApplied = await observeInstalledAbout(
    page,
    canvasUrl,
    fixture.root,
    'applied-result',
    cliVersions,
    fixture.about,
  );
  await returnInstalledPacks(page);
  assert.equal(network.filter(entry => entry.method === 'GET' && entry.path === '/api/about').length, 2);
  assert.deepEqual(foreignNetwork, [], 'installed About rendering makes no GitHub request');
  assert.deepEqual(runtimeErrors, []);
  return {
    network,
    foreignNetwork,
    provider,
    currentWork,
    elapsedMs,
    preview,
    success,
    about: {
      beforeRequest: aboutBeforeRequest,
      applied: aboutApplied,
      browserRequests: network.filter(entry => entry.path === '/api/about'),
      embeddedDesktopLinkObserved: false,
    },
    screenshot: await screenshot(page, 'installed-pack-applied'),
  };
}

const IMPORT_READY_NOTE = 'Dude previews the import and asks for your permission in Inbox before changing any file.';
const IMPORT_NEW_SESSION = 'New agents or skills may not be available until you start a new session.';
const IMPORT_REASON_PERMISSION = 'This import request is waiting for your permission response in Inbox.';
const IMPORT_IDEA_REASON = 'An artifact import is unfinished. Nothing is sent until it settles. Your draft stays here.';
const PROJECT_READ_ONLY = 'Read only. Project agents and skills are project files, not packs: Canvas offers no install, refresh, or remove for them here.';

/**
 * What the Add/import panel shows now: the request status, the written paths,
 * Request import with its reason, and Show in Installed with its note.
 * @param {Cdp} page
 */
function importStatusView(page) {
  return evaluate(page, `(() => {
    const bar = document.querySelector('[data-import-status]'), show = document.querySelector('[data-import-show-button]');
    const rows = [...document.querySelectorAll('[data-import-request-status] dl > div')];
    const label = row => row.querySelector('dt').textContent;
    return {
      phase: bar?.getAttribute('data-import-phase') ?? null,
      title: bar?.querySelector('[data-dude-notice-title]')?.textContent ?? null,
      text: bar?.querySelector('[role="status"]')?.innerText.replace(/\\s+/g, ' ').trim() ?? null,
      focused: Boolean(bar) && document.activeElement === bar,
      sheet: Object.fromEntries(rows.map(row => [label(row), row.querySelector('dd').innerText.replace(/\\s+/g, ' ').trim()])),
      paths: Object.fromEntries(rows.filter(row => /^(Written files|Uncertain paths)/.test(label(row)))
        .map(row => [label(row), [...row.querySelectorAll('li code')].map(code => code.textContent)])),
      permission: document.querySelector('[data-import-permission]')?.getAttribute('data-import-permission') ?? null,
      request: {
        disabled: document.querySelector('[data-import-request]')?.disabled ?? null,
        note: document.querySelector('[data-import-note]')?.textContent ?? null,
      },
      show: show ? { disabled: show.disabled, note: document.querySelector('[data-import-show-note]')?.textContent } : null,
      source: document.querySelector('[data-import-source]')?.value ?? null,
    };
  })()`);
}

/**
 * Which Packs view is open, its page and count text, the selection, and every
 * row key shown. Row identity is the opaque key, never the name.
 * @param {Cdp} page
 */
function packListView(page) {
  return evaluate(page, `({
    context: document.querySelector('[data-pack-context][aria-selected="true"]')?.getAttribute('data-pack-context') ?? null,
    filter: document.querySelector('[data-pack-toolbar] [role="combobox"]')?.textContent.trim() ?? null,
    sourceFilter: document.querySelector('[data-pack-source-filter]')?.textContent.trim() ?? null,
    count: document.querySelector('[data-pack-count]')?.textContent ?? null,
    page: document.querySelector('[data-pack-page]')?.textContent ?? null,
    totals: Object.fromEntries([...document.querySelectorAll('[data-pack-total]')]
      .map(node => [node.getAttribute('data-pack-total'), node.textContent])),
    selected: [...document.querySelectorAll('[data-pack-row][aria-selected="true"]')].map(node => node.getAttribute('data-pack-row')),
    detail: document.querySelector('[data-pack-detail]')?.getAttribute('data-pack-detail') || null,
    open: Boolean(document.querySelector('[data-pack-detail]')?.open),
    keys: [...document.querySelectorAll('[data-pack-row]')].map(node => node.getAttribute('data-pack-row')),
    activeRow: document.activeElement?.getAttribute('data-pack-row') ?? null,
    activeTab: document.activeElement?.getAttribute('data-pack-context') ?? null,
    closeFocused: document.activeElement?.getAttribute('aria-label') === 'Close project details',
    empty: document.querySelector('[data-pack-empty]')?.innerText.replace(/\\s+/g, ' ').trim() ?? null,
  })`);
}

/**
 * The open project details, in the order the page shows them, and whether the
 * selected row is visible below the table's sticky header.
 * @param {Cdp} page
 */
function projectDetailView(page) {
  return evaluate(page, `(() => {
    const dialog = document.querySelector('[data-pack-detail]');
    const body = dialog?.querySelector('[data-pack-detail-body]');
    if (!body) return null;
    const text = node => node.textContent.replace(/\\s+/g, ' ').trim();
    const facts = [...body.querySelectorAll('dl > dt')].map(term => [text(term), text(term.nextElementSibling)]);
    const files = body.querySelector('details');
    const row = document.querySelector('[data-pack-row="' + dialog.getAttribute('data-pack-detail') + '"]');
    const scroller = document.querySelector('[data-pack-scroll]');
    const header = scroller?.querySelector('[role="row"]')?.getBoundingClientRect();
    const rect = row?.getBoundingClientRect(), view = scroller?.getBoundingClientRect();
    return {
      heading: dialog.querySelector('h2')?.textContent,
      scope: text(dialog.querySelector('header .dude-eyebrow')),
      description: body.querySelector('[data-pack-description]')?.textContent,
      readOnly: body.querySelector('[data-pack-readonly]')?.textContent,
      facts,
      filesSummary: files ? text(files.querySelector('summary')) : null,
      files: files ? [...files.querySelectorAll('li code')].map(code => code.textContent) : [],
      caveat: [...body.querySelectorAll('p, span')].some(node => text(node) === ${JSON.stringify(IMPORT_NEW_SESSION)}),
      operations: body.querySelectorAll('[data-pack-operation]').length,
      links: body.querySelectorAll('a, [href]').length,
      close: dialog.querySelector('header button')?.getAttribute('aria-label') ?? null,
      modal: dialog.matches(':modal'),
      rowVisible: Boolean(rect && view && header && rect.top >= header.bottom - 1 && rect.bottom <= view.bottom + 1),
    };
  })()`);
}

/** Space on the focused control, as a keyboard user presses it. @param {Cdp} page */
async function pressSpace(page) {
  for (const type of ['keyDown', 'keyUp']) {
    await page.send('Input.dispatchKeyEvent', {
      type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32,
      ...(type === 'keyDown' ? { text: ' ', unmodifiedText: ' ' } : {}),
    });
  }
}

/** The details' content without how they are presented: overlay or docked, and where the row sits. */
const projectContent = ({ modal, rowVisible, ...content }) => content;

/**
 * The Sources view as a person reads it: every row's opaque key, accessible label and selection, the count
 * line, the empty and coverage notes, the outside status, and Add source.
 * @param {Cdp} page
 */
function sourcesView(page) {
  return evaluate(page, `(() => {
    const text = node => node ? node.innerText.replace(/\\s+/g, ' ').trim() : null;
    const note = document.querySelector('[data-source-status]');
    return {
      rows: [...document.querySelectorAll('[data-source-row]')].map(row => ({
        key: row.getAttribute('data-source-row'), label: row.getAttribute('aria-label'),
        selected: row.getAttribute('aria-selected') === 'true',
      })),
      count: document.querySelector('[data-sources-count]')?.textContent ?? null,
      noAdded: text(document.querySelector('[data-sources-no-added]')),
      coverage: text(document.querySelector('[data-sources-coverage]')),
      note: note ? { title: note.getAttribute('data-source-status-title'), text: text(note.querySelector('[role="status"]')) } : null,
      add: { disabled: document.querySelector('[data-sources-add]')?.disabled ?? null },
      dialogOpen: Boolean(document.querySelector('[data-source-add-dialog][open]')),
    };
  })()`);
}

/**
 * The open source details, in the order the page shows them: the heading and scope, any coverage notice,
 * the description, the actions with their reason, the read-only note, and the facts.
 * @param {Cdp} page
 */
function sourceDetailView(page) {
  return evaluate(page, `(() => {
    const dialog = document.querySelector('[data-pack-detail]');
    const body = dialog?.querySelector('[data-source-description]') ? dialog.querySelector('[data-pack-detail-body]') : null;
    if (!body) return null;
    const text = node => node ? node.innerText.replace(/\\s+/g, ' ').trim() : null;
    const remove = body.querySelector('[data-source-remove]');
    return {
      key: dialog.getAttribute('data-pack-detail'),
      heading: dialog.querySelector('h2')?.textContent,
      scope: text(dialog.querySelector('header .dude-eyebrow')),
      notice: text(body.querySelector('[data-source-notice]')),
      description: text(body.querySelector('[data-source-description]')),
      show: { disabled: body.querySelector('[data-source-show]')?.disabled ?? null },
      remove: remove ? { disabled: remove.disabled, label: remove.getAttribute('aria-label') } : null,
      reason: text(body.querySelector('[data-source-reason]')),
      readOnly: text(body.querySelector('[data-source-readonly]')),
      facts: Object.fromEntries([...body.querySelectorAll('dl > dt')].map(term => [text(term), text(term.nextElementSibling)])),
      links: body.querySelectorAll('a, [href]').length,
      close: dialog.querySelector('header button')?.getAttribute('aria-label') ?? null,
      closeFocused: document.activeElement?.getAttribute('aria-label') === 'Close source details',
      open: dialog.open,
      modal: dialog.matches(':modal'),
    };
  })()`);
}

/**
 * The details of the open pack row: its heading, description, source label and location, and the one
 * operation each action offers, as the Available and Installed lists show them.
 * @param {Cdp} page
 */
function packDetailView(page) {
  return evaluate(page, `(() => {
    const dialog = document.querySelector('[data-pack-detail]');
    const body = dialog?.querySelector('[data-pack-description]') ? dialog.querySelector('[data-pack-detail-body]') : null;
    if (!body) return null;
    const text = node => node ? node.innerText.replace(/\\s+/g, ' ').trim() : null;
    return {
      key: dialog.getAttribute('data-pack-detail'),
      heading: dialog.querySelector('h2')?.textContent,
      description: text(body.querySelector('[data-pack-description]')),
      source: text(body.querySelector('[data-pack-source]')),
      location: text(body.querySelector('[data-pack-origin]')),
      operations: [...body.querySelectorAll('[data-pack-operation]')].map(node => [node.getAttribute('data-pack-operation'), node.disabled]),
      text: text(body),
    };
  })()`);
}

/**
 * Drive the shipped Add/import route in the owned Edge while the installed owner
 * model above previews, publishes the literal permission, applies with the
 * unchanged importer, verifies, and acknowledges, for one local file and one
 * local directory. The browser only requests, consents through Needs you, and
 * observes; it applies nothing. Each Applied result is followed, without
 * Reload, by Show in Installed. The same journey exercises the standalone
 * Phase A surface, return, draft retention, shared exclusion, and a refresh
 * that keeps the surviving selection against the real installed provider.
 * @param {Cdp} page
 * @param {string} canvasUrl
 * @param {ReturnType<typeof importFixture>} fixture
 * @param {ReturnType<typeof createImportModel>} ownerModel
 */
async function driveInstalledImportRoundTrip(page, canvasUrl, fixture, ownerModel) {
  const model = ownerModel.state;
  const network = [], foreignNetwork = [], runtimeErrors = [];
  page.on('Runtime.exceptionThrown', (event) => runtimeErrors.push(event));
  page.on('Network.requestWillBeSent', (event) => {
    if (event.request.url.startsWith(canvasUrl)) {
      const url = new URL(event.request.url);
      network.push({
        method: event.request.method,
        path: url.pathname,
        query: url.search,
        body: event.request.postData ? JSON.parse(event.request.postData) : null,
      });
    } else if (/^https?:/.test(event.request.url)
      && !['127.0.0.1', 'localhost'].includes(new URL(event.request.url).hostname)) {
      foreignNetwork.push(event.request.url);
    }
  });
  const packReads = () => network.filter((entry) => entry.method === 'GET' && entry.path === '/api/packs').length;
  // Phase B reads a catalog only when it is asked to: `?discover=1` is the explicit discovery, and every
  // other read of this journey (Settings entry, a result's hint, window focus) is installed state and the
  // local project read.
  const discoveries = () => network.filter((entry) => entry.method === 'GET' && entry.path === '/api/packs'
    && entry.query === '?discover=1').length;
  const steps = [], audits = [], journeys = [];
  const step = (input, target, details = {}) => steps.push({ input, target, ...details });
  const draft = 'An idea draft that stays through both imports, every return, and every refresh.';
  const failed = () => { if (model.modelError) throw new Error(model.modelError); };
  const settled = async (label, ready) => {
    await until(async () => { failed(); return ready(); }, label, 60_000);
  };

  await navigate(page, canvasUrl, 1440);
  await clickRailTab(page, 'new');
  await fill(page, field('Describe the work'), draft);
  step('pointer', 'New work, typed an unsent draft', { draftSha256: sha256(draft) });
  await clickRailTab(page, 'packs');
  await until(() => evaluate(page, `document.querySelector('[aria-label="Reload packs"]')
    ?.getAttribute('aria-busy') === 'false' && Boolean(document.querySelector('[data-settings]'))`),
  'installed Settings pack read');
  // Thirty hand-made skills: Installed already needs two 25-row pages before any import.
  await settled('installed count of the seeded project rows',
    async () => (await packListView(page)).totals.installed === String(fixture.fillNames.length));

  // The complete 089 Settings surface: Appearance, Packs, Accounts, and About.
  const surface = await evaluate(page, `(() => {
    const settings = document.querySelector('[data-settings]');
    const text = node => node.innerText.replace(/\\s+/g, ' ').trim();
    return {
      sections: [...settings.querySelectorAll('[data-settings-section]')].map(node => node.getAttribute('data-settings-section')),
      tabs: [...settings.querySelectorAll('[role="tab"]')].map(text),
      contexts: [...settings.querySelectorAll('[data-pack-context]')].map(node => node.getAttribute('data-pack-context')),
      text: settings.innerText,
      controls: [...settings.querySelectorAll('button, [role="tab"]')].map(text),
    };
  })()`);
  assert.deepEqual(surface.sections, ['appearance', 'packs', 'accounts', 'about']);
  assert.deepEqual(surface.contexts, ['installed', 'available', 'import', 'sources']);
  assert.deepEqual(surface.tabs, ['Appearance', 'Packs', 'Accounts', 'About', `Installed ${fixture.fillNames.length}`, 'Available ?', 'Add/import', 'Sources']);
  assert.equal(discoveries(), 0, 'entering Settings reads installed packs and project rows, never a catalog');
  let list = await packListView(page);
  assert.deepEqual(
    [list.context, list.filter, list.count, list.page, list.selected, list.detail, list.open],
    ['installed', 'All use cases', `1–25 of ${fixture.fillNames.length}`, 'Page 1 of 2', [], null, false],
  );
  assert.deepEqual(list.keys, fixture.fillNames.slice(0, 25).map((name) => `project:skill:${name}`));

  // A hand-made row: listed as a read-only project file, with no provenance and no action.
  const handMade = fixture.fillNames[2];
  await click(page, `document.querySelector('[data-pack-row="project:skill:${handMade}"]')`);
  await settled('hand-made details', async () => (await packListView(page)).detail === `project:skill:${handMade}`);
  let details = await projectDetailView(page);
  assert.deepEqual(projectContent(details), {
    heading: handMade,
    scope: 'Installed · This project',
    description: `Hand-made ${handMade}.`,
    readOnly: PROJECT_READ_ONLY,
    facts: [
      ['Type', 'Skill'], ['Location', `.github/skills/${handMade}`],
      ['Declared name', handMade], ['File count', '1 file'],
    ],
    filesSummary: 'Files (1)',
    files: [`.github/skills/${handMade}/SKILL.md`],
    caveat: true,
    operations: 0,
    links: 0,
    close: 'Close project details',
  });
  assert.equal(/import/i.test(details.description + details.readOnly), false,
    'a hand-made row claims no import provenance');
  await pressKey(page, 'Escape');
  await settled('hand-made details closed', async () => (await packListView(page)).detail === null);
  step('pointer+keyboard', 'hand-made project row opened, Escape closed it', { key: `project:skill:${handMade}` });
  await click(page, `document.querySelector('[data-pack-context="available"]')`);
  // Phase B: entering Settings read no catalog, so Available is unknown and empty, and offers the read.
  await settled('Available waits for a read', async () => (await packListView(page)).empty?.startsWith('Catalog not read yet'));
  list = await packListView(page);
  assert.deepEqual([list.totals.available, list.keys, discoveries()], ['?', [], 0], 'Available is unknown before any catalog read');
  // The one explicit Reload is the only catalog discovery of this journey until its last step, and it lists
  // the one pack by its source-qualified key.
  await click(page, `document.querySelector('[aria-label="Reload packs"]')`);
  await settled('the explicit catalog read commits', async () => discoveries() === 1 && (await evaluate(page,
    `document.querySelector('[aria-label="Reload packs"]')?.getAttribute('aria-busy') === 'false'`)));
  await settled('available pack row', async () => (await packListView(page)).keys.length === 1);
  const packKey = (await packListView(page)).keys[0];
  assert.match(packKey, new RegExp(`^pack:${PACK_NAME}@[^@]+$`), 'an Available row is keyed by its pack and its source');
  assert.equal((await packListView(page)).totals.available, '1', 'Available lists packs only');
  step('pointer', 'Reload packs: the explicit catalog read', { discoveries: discoveries(), key: packKey });

  // Add/import: one labeled Source, Request import ready, and no request yet.
  await click(page, `document.querySelector('[data-pack-context="import"]')`);
  await settled('Add/import panel', () => evaluate(page,
    `Boolean(document.querySelector('[data-import-panel]:not([hidden])'))`));
  let status = await importStatusView(page);
  assert.deepEqual(
    [status.phase, status.source, status.request],
    [null, '', { disabled: false, note: IMPORT_READY_NOTE }],
  );
  assert.equal(await evaluate(page, `document.querySelector('[data-import-heading]').textContent`),
    'Import an agent or skill');
  audits.push(await auditInstalledWorkspace(page, 'import-idle'));

  /**
   * One request through the shipped route: the UI prepares and submits once, the
   * owner publishes the literal permission, and the person consents in Inbox.
   * @param {number} index @param {typeof fixture.file} imported @param {boolean} keyboard
   */
  const requestAndConsent = async (index, imported, keyboard) => {
    await fill(page, `document.querySelector('[data-import-source]')`, imported.source);
    if (keyboard) await pressKey(page, 'Enter');
    else await click(page, `document.querySelector('[data-import-request]')`);
    step(keyboard ? 'keyboard' : 'pointer', `Add/import: Request import (${index === 0 ? 'file' : 'directory'})`,
      { source: imported.source, keys: keyboard ? ['Enter'] : [] });
    await settled(`owner permission ${index}`, () => model.imports[index]?.stage === 'permission-waiting');
    await settled(`import ${index} waits for permission`, async () => (await importStatusView(page)).phase === 'waiting_permission');
    return model.imports[index];
  };

  /**
   * Hold the owner after the importer applied and verified, before it reports. The files exist and
   * a fresh project read lists them, yet Canvas shows no result: a permission reply, a delivery, and
   * the files themselves are not an Applied import. Only the owner's verified result is.
   * @param {number} index @param {typeof fixture.file} imported @param {{reached:boolean,release:()=>void}} gate
   */
  const observeBeforeResult = async (index, imported, gate) => {
    await settled(`owner ready to report import ${index}`, () => gate.reached);
    const view = await importStatusView(page);
    assert.deepEqual(
      [view.phase, view.title, view.show, view.paths, view.sheet['File changes'], view.permission],
      ['waiting_owner', 'Waiting for owner result', null, {}, undefined, null],
      'the applied files alone are not an Applied import',
    );
    const destinations = {};
    for (const [relative, expected] of imported.expected) {
      const actual = fs.readFileSync(path.join(fixture.root, ...relative.split('/')));
      assert.equal(actual.equals(expected), true, `the importer left the exact reviewed bytes at ${relative}`);
      destinations[relative] = { bytes: actual.length, sha256: sha256(actual) };
    }
    const read = await (await fetch(new URL('/api/packs', canvasUrl), { signal: AbortSignal.timeout(15_000) })).json();
    assert.equal(read.project.coverage.state, 'current');
    const listed = read.project.items.map((item) => item.key);
    const record = (await readNeedsYou(canvasUrl)).importRequests[index];
    assert.deepEqual([record.phase, record.receipt.acknowledgment, record.applied], ['waiting_owner', null, false]);
    gate.release();
    return { destinations, listed, phase: view.phase };
  };

  // ----- Import 1: the local skill file, with the shared-exclusion, return, and draft checks.
  const fileGate = ownerModel.hold('file-before-result');
  let owner = await requestAndConsent(0, fixture.file, false);
  const fileReceipt = owner.binding.receiptId;
  status = await importStatusView(page);
  assert.equal(status.focused, true, 'focus is on the request status');
  assert.equal(status.sheet['Requested source'], fixture.file.source);
  assert.equal(status.sheet.Receipt, fileReceipt);
  assert.deepEqual(status.request, { disabled: true, note: IMPORT_REASON_PERMISSION });
  assert.equal(status.show, null, 'no Show in Installed before an Applied result');
  const pending = await readNeedsYou(canvasUrl);
  assert.equal(pending.importRequests.length, 1);
  assert.deepEqual(
    [pending.importRequests[0].phase, pending.importRequests[0].importReceipt, pending.importRequests[0].importSource,
      pending.importRequests[0].sendStarted],
    ['waiting_permission', fileReceipt, fixture.file.source, true],
  );
  assert.equal(pending.importRequests[0].receipt.acknowledgment, null);
  assert.deepEqual(fixture.file.written.filter((relative) => fs.existsSync(path.join(fixture.root, ...relative.split('/')))), [],
    'nothing is written while the permission is outstanding');
  audits.push(await auditInstalledWorkspace(page, 'import-waiting-permission'));

  // Shared exclusion: the real provider refuses every other send while this import is unreconciled.
  const exclusion = {
    import: await postCanvas(canvasUrl, '/api/imports/request', { op: 'prepare', importSource: fixture.directory.source }),
    capture: await postCanvas(canvasUrl, '/api/needs-you/capture-receipt', { requestHandle: null }),
  };
  for (const [kind, response] of Object.entries(exclusion)) {
    assert.deepEqual([kind, response.status, response.body?.error], [kind, 409, 'import_unreconciled']);
  }
  // New work sends through its own route, which refuses because the import's own permission request still waits.
  exclusion.newWork = await postCanvas(canvasUrl, '/api/new-work/submit', { mode: 'describe_work', action: 'save', text: draft });
  assert.deepEqual([exclusion.newWork.status, exclusion.newWork.body?.status, exclusion.newWork.body?.reason],
    [409, 'blocked_by_pending', 'pending_request']);
  assert.equal(model.imports.length, 1, 'no second handoff was sent');
  // The same exclusion in the UI: New work keeps its draft and names why it cannot send.
  await clickRailTab(page, 'new');
  assert.equal(await evaluate(page, `${field('Describe the work')}.value`), draft, 'the draft survives the open import');
  assert.deepEqual(await evaluate(page, `({
    brainstorm: ${button('Brainstorm with Dude')}.getAttribute('aria-disabled') === 'true',
    save: ${button('Save for later')}.getAttribute('aria-disabled') === 'true',
    editable: !${field('Describe the work')}.disabled,
    reason: document.querySelector('[data-base-capture]')?.innerText.includes(${JSON.stringify(IMPORT_IDEA_REASON)}) || false,
    described: ${button('Save for later')}.getAttribute('aria-describedby') !== null,
  })`), { brainstorm: true, save: true, editable: true, reason: true, described: true });
  step('pointer', 'New work while the import waits: draft kept, Brainstorm with Dude and Save for later disabled with the import reason');
  await clickRailTab(page, 'packs');
  await settled('Settings re-entry pack read',
    async () => (await packListView(page)).totals.installed === String(fixture.fillNames.length));
  list = await packListView(page);
  assert.deepEqual([list.context, list.page, list.selected, list.detail], ['installed', 'Page 1 of 2', [], null],
    'leaving Settings resets entry to Installed');
  await click(page, `document.querySelector('[data-pack-context="import"]')`);
  status = await importStatusView(page);
  assert.deepEqual([status.phase, status.source, status.sheet.Receipt], ['waiting_permission', '', fileReceipt],
    'the request status survives the departure; the typed Source does not');
  assert.equal(status.request.disabled, true);
  // A pack action runs no agent turn, so the open import withholds no pack Install.
  await click(page, `document.querySelector('[data-pack-context="available"]')`);
  await click(page, `document.querySelector('[data-pack-row="${packKey}"]')`);
  assert.deepEqual(await evaluate(page, `({
    install: document.querySelector('[data-pack-operation="install"]').disabled,
    reason: Boolean(document.querySelector('[data-pack-action-why]')),
  })`), { install: false, reason: false });
  await pressKey(page, 'Escape');
  await click(page, `document.querySelector('[data-pack-context="import"]')`);
  step('pointer', 'Available pack Install while the import waits: enabled, with no reason');

  // Consent through the real Needs you view, then return to Add/import.
  await click(page, `document.querySelector('[data-import-permission]')`);
  const permission = owner.permission.request;
  await visible(page, permission.prompt);
  const assertPermissionSurface = async (perm, label) => {
    const defaultParts = [
      perm.prompt,
      'Action summary',
      'What will happen',
      ...perm.fields.consequences.split('\n'),
      `Items affected (${perm.fields.targets.length})`,
      ...perm.fields.targets.flatMap((entry) => entry.target.split('\n')),
      'Why this is ready',
      ...perm.fields.eligibility.split('\n'),
      'Technical details',
      'I have reviewed what will change and approve this action.',
      'The operation owner revalidates safety before running anything. Canvas does not execute this action directly.',
    ];
    for (const part of defaultParts) {
      assert.equal(await evaluate(page, `document.querySelector('#dude-panel-needs').innerText.includes(${JSON.stringify(part)})`),
        true, `${label}: Needs you shows ${JSON.stringify(part)} without truncation`);
    }
    const defaultChecks = await evaluate(page, `(() => {
      const panel = document.querySelector('#dude-panel-needs');
      const details = panel.querySelector('details.dude-perm-details');
      const ol = panel.querySelector('.dude-needs-scope ol');
      const consent = ${field('I have reviewed what will change and approve this action.')};
      const buttons = [...panel.querySelectorAll('button:not([role="checkbox"])')]
        .filter((node) => node.getClientRects().length).map((node) => node.innerText.trim());
      return {
        detailsOpen: Boolean(details?.open),
        olDecimal: ol ? getComputedStyle(ol).listStyleType : null,
        consentChecked: consent?.getAttribute('aria-checked') ?? null,
        hasLiteralInput: Boolean(${field('Enter the exact confirmation')}),
        hasRequiredLiteral: panel.innerText.includes('Required literal confirmation') || panel.innerText.includes(${JSON.stringify(perm.fields.confirmation)}),
        hasCopyButton: buttons.some((text) => /copy/i.test(text)),
        buttons,
        hasDeferral: Boolean(panel.querySelector('section[aria-label="Deferral"]')),
      };
    })()`);
    assert.deepEqual(defaultChecks, {
      detailsOpen: false,
      olDecimal: 'decimal',
      consentChecked: 'false',
      hasLiteralInput: false,
      hasRequiredLiteral: false,
      hasCopyButton: false,
      buttons: ['Back to Add/import', 'Inbox', 'Mark as unread', 'Previous', 'Next', 'Approve', 'Decline'],
      hasDeferral: false,
    }, `${label}: bound-import permission uses click-first Action summary with only Approve and Decline`);
    await click(page, `document.querySelector('#dude-panel-needs details.dude-perm-details > summary')`);
    assert.equal(await evaluate(page, `Boolean(document.querySelector('#dude-panel-needs details.dude-perm-details')?.open)`),
      true, `${label}: Technical details expands on click`);
    const expandedParts = [
      'This session · no canonical work item',
      perm.fields.operation,
      perm.requestRef,
      `Revision: ${perm.revision}`,
      perm.source.kind === 'file' ? perm.source.path : perm.source.kind,
      `Revision: ${perm.source.revision}`,
      ...perm.fields.targets.flatMap((entry) => [...entry.target.split('\n'), `Revision: ${entry.revision}`]),
    ];
    for (const part of expandedParts) {
      assert.equal(await evaluate(page, `document.querySelector('#dude-panel-needs details.dude-perm-details').innerText.includes(${JSON.stringify(part)})`),
        true, `${label}: expanded Technical details shows ${JSON.stringify(part)} without truncation`);
    }
    await click(page, `document.querySelector('#dude-panel-needs details.dude-perm-details > summary')`);
    assert.equal(await evaluate(page, `Boolean(document.querySelector('#dude-panel-needs details.dude-perm-details')?.open)`),
      false, `${label}: Technical details collapses back cleanly`);
  };
  await assertPermissionSurface(permission, 'file import');
  audits.push(await auditInstalledWorkspace(page, 'import-needs-you-file'));
  await click(page, field('I have reviewed what will change and approve this action.'));
  await click(page, button('Approve'));
  step('pointer', 'Needs you: consent checked, Approve', { confirmation: permission.fields.confirmation });
  // A permission reply is acknowledged in either word, and is never the import: Add/import keeps waiting.
  const replyTitle = { accepted: 'Accepted', applied: 'Permission acknowledged' };
  await settled('permission acknowledged', () => evaluate(page,
    `document.querySelector('#dude-panel-needs [aria-label="Response status"]')?.innerText.startsWith(${JSON.stringify(replyTitle[fixture.file.permissionAck])})`));
  await click(page, button('Back to Add/import'));
  step('pointer', 'Back to Add/import');
  status = await importStatusView(page);
  assert.equal(status.focused, true, 'the return lands on the request status');
  assert.equal(status.sheet.Receipt, fileReceipt);

  // The owner applies with the importer and verifies; then it acknowledges the separate result.
  const readsBeforeResult = packReads();
  const fileBeforeResult = await observeBeforeResult(0, fixture.file, fileGate);
  await settled('file import acknowledged', () => model.imports[0].stage === 'complete');
  await settled('file import Applied', async () => (await importStatusView(page)).phase === 'applied');
  status = await importStatusView(page);
  const fileAck = model.imports[0].result.receipt.acknowledgment;
  assert.deepEqual(
    [status.title, status.sheet['Requested source'], status.sheet['Dude\'s note'], status.sheet['File changes']],
    ['Applied', fixture.file.source, fileAck.note, 'Applied. The files below were written and then verified.'],
  );
  assert.deepEqual(status.paths['Written files (2)'], fixture.file.written);
  assert.equal(status.text.includes(IMPORT_NEW_SESSION), true, 'an Applied result carries the new-session caveat');
  // No Reload: the result's own hint rereads Installed, and Show waits for it.
  await settled('Show in Installed offered without Reload', async () => (await importStatusView(page)).show?.disabled === false);
  assert.ok(packReads() > readsBeforeResult, 'the result alone caused a fresh pack and project read');
  assert.equal(discoveries(), 1, 'the result\'s hint reread installed state and the project and acquired no catalog');
  assert.equal(network.some((entry) => entry.path === '/api/packs/sources'), false);
  status = await importStatusView(page);
  assert.equal(status.show.note.startsWith('Opens Installed on the first imported agent or skill.'), true);
  audits.push(await auditInstalledWorkspace(page, 'import-applied-file'));

  /** Show in Installed, then everything the details must say about the artifact. */
  const showAndInspect = async (key, expected, total) => {
    await click(page, `document.querySelector('[data-import-show-button]')`);
    step('pointer', 'Show in Installed', { key });
    await settled('Installed details', async () => (await packListView(page)).detail === key);
    list = await packListView(page);
    assert.deepEqual(
      [list.context, list.filter, list.page, list.count, list.selected, list.detail, list.open, list.closeFocused, list.totals.installed],
      ['installed', 'All use cases', 'Page 2 of 2', `26–${total} of ${total}`, [key], key, true, true, String(total)],
    );
    assert.equal(list.keys.includes(key), true, 'the target page lists the artifact');
    details = await projectDetailView(page);
    assert.deepEqual(projectContent(details), expected);
    assert.equal(details.rowVisible, true, 'the selected row is visible below the sticky header');
    return { list, details };
  };
  const fileKey = 'project:skill:dude-local-status-review';
  const fileRow = {
    heading: 'dude-local-status-review',
    scope: 'Installed · This project',
    description: 'Summarize project status from local notes.',
    readOnly: PROJECT_READ_ONLY,
    facts: [
      ['Type', 'Skill'], ['Location', '.github/skills/dude-local-status-review'],
      ['Declared name', 'dude-local-status-review'], ['File count', '2 files'],
    ],
    filesSummary: 'Files (2)',
    files: [...fixture.file.written].sort(),
    caveat: true,
    operations: 0,
    links: 0,
    close: 'Close project details',
  };
  const shownFile = await showAndInspect(fileKey, fileRow, fixture.fillNames.length + 1);
  audits.push(await auditInstalledWorkspace(page, 'import-show-installed-file'));
  // A refresh that keeps the surviving selection: window focus (Close keeps its focus), then an
  // explicit Reload, whose own click takes focus.
  for (const [label, refresh, keepsFocus] of [
    ['window focus', () => evaluate(page, `window.dispatchEvent(new Event('focus'))`), true],
    ['Reload packs', () => click(page, `document.querySelector('[aria-label="Reload packs"]')`), false],
  ]) {
    const reads = packReads();
    await refresh();
    await settled(`${label} pack read`, async () => packReads() > reads && (await evaluate(page,
      `document.querySelector('[aria-label="Reload packs"]')?.getAttribute('aria-busy') === 'false'`)));
    // Window focus reads installed state and the project; only the explicit Reload discovers a catalog.
    assert.equal(discoveries(), label === 'Reload packs' ? 2 : 1, `${label} acquires a catalog only when it is the explicit Reload`);
    const after = await packListView(page);
    assert.deepEqual(
      [after.context, after.page, after.count, after.selected, after.detail, after.open, after.closeFocused || !keepsFocus],
      [shownFile.list.context, shownFile.list.page, shownFile.list.count, shownFile.list.selected, shownFile.list.detail, true, true],
      `${label} keeps the surviving selection, its page, and its details`,
    );
    step('refresh', `${label} after Show in Installed`, { key: fileKey });
  }
  await click(page, `document.querySelector('[aria-label="Close project details"]')`);
  await settled('details closed', async () => (await packListView(page)).detail === null);
  assert.equal((await packListView(page)).activeRow, fileKey, 'closing the details returns focus to the row');
  step('pointer', 'Close in details returns to the row', { returnedTo: fileKey });
  journeys.push({ source: 'file', receipt: fileReceipt, key: fileKey, beforeResult: fileBeforeResult });

  // ----- Import 2: the local directory (skill and agent groups), by keyboard.
  await click(page, `document.querySelector('[data-pack-context="import"]')`);
  await settled('Add/import ready for the second import', async () => {
    const view = await importStatusView(page);
    return view.request.disabled === false && view.phase === 'applied';
  });
  const directoryGate = ownerModel.hold('directory-before-result');
  owner = await requestAndConsent(1, fixture.directory, true);
  const directoryReceipt = owner.binding.receiptId;
  assert.notEqual(directoryReceipt, fileReceipt);
  status = await importStatusView(page);
  assert.equal(status.sheet['Requested source'], fixture.directory.source);
  assert.equal(status.sheet.Receipt, directoryReceipt);
  await click(page, `document.querySelector('[data-import-permission]')`);
  const directoryPermission = owner.permission.request;
  await visible(page, directoryPermission.prompt);
  await assertPermissionSurface(directoryPermission, 'directory import');
  audits.push(await auditInstalledWorkspace(page, 'import-needs-you-directory'));
  await evaluate(page, `${field('I have reviewed what will change and approve this action.')}.focus()`);
  await pressSpace(page);
  await evaluate(page, `${button('Approve')}.focus()`);
  await pressKey(page, 'Enter');
  step('keyboard', 'Needs you: Space on the consent checkbox, Enter on Approve',
    { keys: ['Space', 'Enter'], confirmation: directoryPermission.fields.confirmation });
  await settled('directory permission acknowledged', () => evaluate(page,
    `document.querySelector('#dude-panel-needs [aria-label="Response status"]')?.innerText.startsWith(${JSON.stringify(replyTitle[fixture.directory.permissionAck])})`));
  await click(page, button('Back to Add/import'));
  status = await importStatusView(page);
  assert.deepEqual([status.focused, status.source, status.sheet.Receipt], [true, fixture.directory.source, directoryReceipt],
    'the permission round trip keeps its local destination, text, and receipt, unlike an ordinary departure');
  const readsBeforeDirectoryResult = packReads();
  const directoryBeforeResult = await observeBeforeResult(1, fixture.directory, directoryGate);
  await settled('directory import acknowledged', () => model.imports[1].stage === 'complete');
  await settled('directory import Applied', async () => (await importStatusView(page)).phase === 'applied');
  status = await importStatusView(page);
  const directoryAck = model.imports[1].result.receipt.acknowledgment;
  assert.deepEqual(
    [status.title, status.sheet['Requested source'], status.sheet['Dude\'s note'], status.sheet['File changes']],
    ['Applied', fixture.directory.source, directoryAck.note, 'Applied. The files below were written and then verified.'],
  );
  assert.deepEqual(status.paths['Written files (5)'], fixture.directory.written);
  assert.equal(status.text.includes(IMPORT_NEW_SESSION), true);
  await settled('Show in Installed offered for the directory', async () => (await importStatusView(page)).show?.disabled === false);
  assert.ok(packReads() > readsBeforeDirectoryResult, 'the directory result alone caused a fresh pack and project read');
  audits.push(await auditInstalledWorkspace(page, 'import-applied-directory'));
  const directoryKey = 'project:agent:dude-local-release-notes';
  const agentRow = {
    heading: 'dude-local-release-notes',
    scope: 'Installed · This project',
    description: 'Drafts release notes from a changelog.',
    readOnly: PROJECT_READ_ONLY,
    facts: [
      ['Type', 'Agent'], ['Location', '.github/agents/dude-local-release-notes.agent.md'],
      ['Declared name', 'Release Notes'], ['File count', '3 files'],
    ],
    filesSummary: 'Files (3)',
    files: fixture.directory.written.filter((relative) => relative.startsWith('.github/agents/')).sort(),
    caveat: true,
    operations: 0,
    links: 0,
    close: 'Close project details',
  };
  const shownDirectory = await showAndInspect(directoryKey, agentRow, fixture.fillNames.length + 3);
  assert.equal(agentRow.files.some((relative) => relative.includes('.support/')), true, 'the agent .support/ companions are listed');
  audits.push(await auditInstalledWorkspace(page, 'import-show-installed-directory'));
  await pressKey(page, 'Escape');
  await settled('agent details closed', async () => (await packListView(page)).activeRow === directoryKey);
  step('keyboard', 'Escape closes the details', { returnedTo: directoryKey });
  // The directory's skill, with its companion, is a row in the same listing.
  const skillKey = 'project:skill:dude-local-log-triage';
  await click(page, `document.querySelector('[data-pack-row="${skillKey}"]')`);
  await settled('directory skill details', async () => (await packListView(page)).detail === skillKey);
  details = await projectDetailView(page);
  assert.deepEqual(projectContent(details), {
    heading: 'dude-local-log-triage',
    scope: 'Installed · This project',
    description: 'Triage a log excerpt the user pastes.',
    readOnly: PROJECT_READ_ONLY,
    facts: [
      ['Type', 'Skill'], ['Location', '.github/skills/dude-local-log-triage'],
      ['Declared name', 'dude-local-log-triage'], ['File count', '2 files'],
    ],
    filesSummary: 'Files (2)',
    files: fixture.directory.written.filter((relative) => relative.startsWith('.github/skills/')).sort(),
    caveat: true,
    operations: 0,
    links: 0,
    close: 'Close project details',
  });
  await pressKey(page, 'Escape');
  await settled('directory skill details closed', async () => (await packListView(page)).detail === null);
  journeys.push({
    source: 'directory', receipt: directoryReceipt, key: directoryKey, skill: skillKey, beforeResult: directoryBeforeResult,
  });

  // The same Show in Installed on a narrow screen, in both themes: below 1100px the details are a modal
  // overlay, and Close still takes focus on the same artifact, on its page.
  const narrowViews = [];
  for (const theme of /** @type {const} */ (['light', 'dark'])) {
    await installedViewport(page, 360, theme, 900);
    await click(page, `document.querySelector('[data-pack-context="import"]')`);
    await settled(`Show in Installed offered at 360px ${theme}`,
      async () => (await importStatusView(page)).show?.disabled === false);
    await click(page, `document.querySelector('[data-import-show-button]')`);
    step('pointer', `Show in Installed at 360px, ${theme}`, { key: directoryKey });
    await settled(`narrow details ${theme}`, async () => (await packListView(page)).detail === directoryKey);
    list = await packListView(page);
    details = await projectDetailView(page);
    assert.deepEqual(
      [list.context, list.page, list.selected, list.open, list.closeFocused, details.modal, details.heading],
      ['installed', 'Page 2 of 2', [directoryKey], true, true, true, 'dude-local-release-notes'],
      `the narrow overlay opens on the same artifact with Close focused (${theme})`,
    );
    assert.deepEqual(details.files, agentRow.files);
    audits.push(await auditInstalledWorkspace(page, `import-show-installed-360-${theme}`));
    await pressKey(page, 'Escape');
    await settled(`narrow details closed ${theme}`, async () => (await packListView(page)).detail === null);
    assert.equal((await packListView(page)).activeRow, directoryKey, 'closing the overlay returns focus to the row');
    narrowViews.push({ theme, width: 360, key: directoryKey });
  }
  await installedViewport(page, 1440, 'light', 900);

  // The shipped route admitted exactly the two prepare/submit pairs; the draft survived everything.
  const importRequests = network.filter((entry) => entry.path === '/api/imports/request');
  assert.deepEqual(importRequests.map((entry) => entry.body), [
    { op: 'prepare', importSource: fixture.file.source },
    { op: 'submit', importSource: fixture.file.source, importReceipt: fileReceipt },
    { op: 'prepare', importSource: fixture.directory.source },
    { op: 'submit', importSource: fixture.directory.source, importReceipt: directoryReceipt },
  ]);
  await clickRailTab(page, 'new');
  assert.equal(await evaluate(page, `${field('Describe the work')}.value`), draft, 'the New work draft survived both imports');
  assert.deepEqual(foreignNetwork, [], 'no source or network request leaves the Canvas origin');
  assert.deepEqual(runtimeErrors, []);
  assert.equal(discoveries(), 2, 'only the two explicit Reloads acquired a catalog: no Settings entry, result, Show in Installed, or focus did');
  assert.equal(network.some((entry) => entry.path === '/api/packs/sources'), false, 'no source was added or removed');
  const provider = await readNeedsYou(canvasUrl);
  assert.deepEqual(
    provider.importRequests.map((entry) => [entry.phase, entry.applied, entry.receipt.current, entry.sendStarted]),
    [['applied', true, true, true], ['applied', true, true, true]],
  );
  return {
    network,
    foreignNetwork,
    steps,
    audits,
    journeys,
    narrowViews,
    surface,
    exclusion,
    provider,
    shown: { file: shownFile, directory: shownDirectory },
    results: model.imports.map((entry) => ({
      kind: entry.kind,
      receipt: entry.binding.receiptId,
      written: entry.result.receipt.acknowledgment.written,
    })),
    draftSha256: sha256(draft),
    screenshot: await screenshot(page, 'installed-import-final'),
  };
}

/**
 * Drive the 073 Phase B journey in the owned Edge. The browser adds the folder as a pack source through
 * Settings, shows that source's packs in Available, selects its source-qualified pack, and installs it through
 * the pack action dialog. The installed extension's Compose preview names the folder as a third-party source
 * with no commit, and one Install click applies it, with no agent turn, Needs you request, or chat message.
 * The source and its pack are then observed where they landed: the saved sources file, the recorded profile
 * source, the installed bytes, the Available rows of both same-named packs, the source facts, and the
 * installed-use removal blocker. Catalogs are acquired only by the explicit read that follows the save.
 * @param {Cdp} page
 * @param {string} canvasUrl
 * @param {ReturnType<typeof seedSourceFixture>} fixture
 * @param {{parsePackSourcesDocument:(value:Buffer)=>unknown[], serializePackSourcesDocument:(value:unknown[])=>string}} sources
 *   the installed module, which the installed Canvas and lint read the saved list with
 */
async function driveInstalledSourceRoundTrip(page, canvasUrl, fixture, sources) {
  const network = [], foreignNetwork = [], runtimeErrors = [];
  /** The saved-sources route's own answers, as the browser received them. */
  const sourceResponses = [];
  const routeStatus = new Map();
  page.on('Runtime.exceptionThrown', (event) => runtimeErrors.push(event));
  page.on('Network.requestWillBeSent', (event) => {
    if (event.request.url.startsWith(canvasUrl)) {
      const url = new URL(event.request.url);
      network.push({
        method: event.request.method,
        path: url.pathname,
        query: url.search,
        body: event.request.postData ? JSON.parse(event.request.postData) : null,
      });
    } else if (/^https?:/.test(event.request.url)
      && !['127.0.0.1', 'localhost'].includes(new URL(event.request.url).hostname)) {
      foreignNetwork.push(event.request.url);
    }
  });
  page.on('Network.responseReceived', (event) => {
    if (new URL(event.response.url).pathname === '/api/packs/sources') routeStatus.set(event.requestId, event.response.status);
  });
  page.on('Network.loadingFinished', (event) => {
    if (!routeStatus.has(event.requestId)) return;
    const status = routeStatus.get(event.requestId);
    void page.send('Network.getResponseBody', { requestId: event.requestId })
      .then((result) => sourceResponses.push({ status, body: JSON.parse(result.body) }))
      .catch((error) => sourceResponses.push({ status, error: safeError(error) }));
  });
  const discoveries = () => network.filter((entry) => entry.method === 'GET' && entry.path === '/api/packs'
    && entry.query === '?discover=1').length;
  const steps = [], audits = [];
  const step = (input, target, details = {}) => steps.push({ input, target, ...details });
  const settled = (label, ready, ms = 60_000) => until(ready, label, ms);
  const phaseOf = () => evaluate(page, `document.querySelector('[data-pack-action-dialog]')?.getAttribute('data-pack-action-phase') ?? null`);
  const dialogText = () => evaluate(page, `document.querySelector('[data-pack-action-body]')?.innerText.replace(/\\s+/g, ' ').trim() ?? null`);
  /** Each row of a list as a person reads it: its opaque key, then its cells. @param {string} selector */
  const rowsOf = (selector) => evaluate(page, `[...document.querySelectorAll(${JSON.stringify(selector)})].map(row =>
    [row.getAttribute('data-pack-row'), ...[...row.querySelectorAll('[role="gridcell"]')].map(cell => cell.innerText.replace(/\\s+/g, ' ').trim())])`);
  // The built-in Local library names its folder relative to the workspace.
  const libraryLocation = 'packs';
  const sourceLabel = `${fixture.label} - Local folder`;
  const before = workspaceFiles(fixture.root);
  const defaultBytes = {
    manifest: fs.readFileSync(path.join(fixture.root, ...PACK_MANIFEST_PATH.split('/'))),
    instruction: fs.readFileSync(path.join(fixture.root, ...PACK_SOURCE_PATH.split('/'))),
  };

  // ----- Settings > Packs entry: installed state and the saved sources are read, and no catalog is.
  await navigate(page, canvasUrl, 1440);
  await clickRailTab(page, 'packs');
  await until(() => evaluate(page, `document.querySelector('[aria-label="Reload packs"]')
    ?.getAttribute('aria-busy') === 'false' && Boolean(document.querySelector('[data-settings]'))`),
  'installed Settings pack read');
  assert.equal(discoveries(), 0, 'entering Settings acquires no catalog');
  const surface = await evaluate(page, `(() => {
    const settings = document.querySelector('[data-settings]');
    const text = node => node.innerText.replace(/\\s+/g, ' ').trim();
    return {
      sections: [...settings.querySelectorAll('[data-settings-section]')].map(node => node.getAttribute('data-settings-section')),
      tabs: [...settings.querySelectorAll('[role="tab"]')].map(text),
      contexts: [...settings.querySelectorAll('[data-pack-context]')].map(node => node.getAttribute('data-pack-context')),
    };
  })()`);
  assert.deepEqual(surface.sections, ['appearance', 'packs', 'accounts', 'about']);
  assert.deepEqual(surface.contexts, ['installed', 'available', 'import', 'sources'], 'Sources is the last of the four Packs views');
  assert.deepEqual(surface.tabs, ['Appearance', 'Packs', 'Accounts', 'About', 'Installed 0', 'Available ?', 'Add/import', 'Sources'],
    'before the first Reload Available is unknown');
  await click(page, `document.querySelector('[data-pack-context="sources"]')`);
  await settled('Sources lists the built-in sources', async () => (await sourcesView(page)).rows.length === 2);
  let view = await sourcesView(page);
  assert.deepEqual(view.rows.map((row) => row.label), [
    `Local library. Local folder. ${libraryLocation}. Not read. Built in.`,
    `Bundle upstream. GitHub. ${fixture.upstream}, ref latest. Not read. Built in.`,
  ]);
  assert.deepEqual([view.count, view.add.disabled, view.dialogOpen],
    ['2 sources · 2 built in · 0 of 8 added', false, false]);
  assert.equal(view.noAdded.startsWith('No sources added yet'), true);
  assert.equal(view.coverage.startsWith('Catalog: not read'), true, 'before Reload no source shows a pack count');
  const libraryKey = view.rows[0].key;
  audits.push(await auditInstalledWorkspace(page, 'source-sources-before-add'));

  // ----- Add the folder through the dialog: one read validates it, one save records it.
  await click(page, `document.querySelector('[data-sources-add]')`);
  await settled('Add source dialog', async () => (await sourcesView(page)).dialogOpen);
  assert.equal(await evaluate(page, `document.activeElement?.hasAttribute('data-source-location')`), true,
    'Add opens on Location');
  audits.push(await auditInstalledWorkspace(page, 'source-add-dialog'));
  await fill(page, `document.querySelector('[data-source-location]')`, fixture.team);
  await click(page, `document.querySelector('[data-source-add-submit]')`);
  step('pointer', 'Sources: Add source, Location typed, Add source', { location: fixture.team });
  await settled('the source was saved', () => sourceResponses.length === 1);
  assert.equal(sourceResponses[0].status, 200, JSON.stringify(sourceResponses[0]));
  const saved = sourceResponses[0].body;
  assert.deepEqual(Object.keys(saved).sort(), ['count', 'key', 'sourcesRevision']);
  assert.deepEqual(network.filter((entry) => entry.path === '/api/packs/sources').map((entry) => entry.body),
    [{ op: 'add', location: fixture.team, sourcesRevision: 'absent' }], 'one closed add body against an absent file');
  const savedBytes = fs.readFileSync(fixture.sourcesFile);
  const teamKey = saved.key;
  assert.equal(typeof teamKey, 'string');
  assert.equal(saved.count, 2, 'the validated catalog holds the folder\'s two packs');
  assert.equal(saved.sourcesRevision, revision(savedBytes), 'the returned revision is the raw bytes just saved');
  // The save: the one file the route writes, holding exactly the one added entry and no built-in.
  assert.deepEqual(sources.parsePackSourcesDocument(savedBytes), [{ type: 'local', location: fixture.realTeam }]);
  assert.equal(savedBytes.toString('utf8'), sources.serializePackSourcesDocument([{ type: 'local', location: fixture.realTeam }]));
  const block = /```json\s*\r?\n([\s\S]*?)\r?\n```/.exec(savedBytes.toString('utf8'));
  assert.deepEqual(JSON.parse(block[1]), { sources: [{ type: 'local', location: fixture.realTeam }] });
  await settled('Added is announced outside the dialog', async () => {
    const now = await sourcesView(page);
    return now.note?.title === 'Added' && !now.dialogOpen;
  });
  view = await sourcesView(page);
  assert.equal(view.note.text, `Added ${fixture.label} was saved with this project. Found 2 packs. Nothing was installed; its packs now appear under Available.`);
  // Only after the one read that follows the save does the new row open in details, with Close focused.
  await settled('post-add details', async () => (await sourceDetailView(page))?.key === teamKey);
  assert.equal(discoveries(), 1, 'exactly one catalog read follows the save');
  view = await sourcesView(page);
  // The read that follows the save reads Bundle upstream too, beside the local library: it lists that library's
  // one pack, which Available therefore lists once, from Local library.
  assert.deepEqual(view.rows.map((row) => [row.label, row.selected]), [
    [`Local library. Local folder. ${libraryLocation}. Read - 1 pack. Built in.`, false],
    [`Bundle upstream. GitHub. ${fixture.upstream}, ref latest. Read - 1 pack. Built in.`, false],
    [`${fixture.label}. Local folder. ${fixture.realTeam}. Read - 2 packs. This project.`, true],
  ]);
  assert.equal(view.rows[2].key, teamKey, 'the row carries the key the save returned');
  assert.equal(view.count, '3 sources · 2 built in · 1 of 8 added');
  let details = await sourceDetailView(page);
  assert.deepEqual(details, {
    key: teamKey,
    heading: fixture.label,
    scope: 'Pack source · This project',
    notice: null,
    description: `The folder ${fixture.realTeam} on this computer. Added to this project, so it is saved with the project and can be committed and shared.`,
    show: { disabled: false },
    remove: { disabled: false, label: `Remove ${fixture.label}` },
    reason: 'Show packs in Available lists this source\'s packs that are not installed. Remove takes this entry out of the saved list. It installs and uninstalls nothing.',
    readOnly: null,
    facts: {
      Status: 'Read - 2 packs',
      'Packs found': '2 (none installed) Counts include names you already have installed. Available lists only names that are not installed.',
      'Installed from this source': '0',
      'Saved in': SOURCES_PATH,
    },
    links: 0,
    close: 'Close source details',
    closeFocused: true,
    open: true,
    modal: false,
  });
  audits.push(await auditInstalledWorkspace(page, 'source-added-details'));
  const addedDetails = details;

  // ----- Both packs of one name are listed, each saying where it comes from; Show packs narrows to one source.
  await click(page, `document.querySelector('[data-pack-context="available"]')`);
  await settled('Available lists the packs read', async () => (await packListView(page)).keys.length === 3);
  assert.equal((await packListView(page)).totals.available, '3');
  assert.deepEqual(await rowsOf('[data-pack-row]'), [
    [`pack:${PACK_NAME}@${libraryKey}`, PACK_NAME, 'Local library - Local folder', 'testing'],
    [`pack:${PACK_NAME}@${teamKey}`, PACK_NAME, sourceLabel, 'testing'],
    [`pack:${SOURCE_EXTRA_PACK}@${teamKey}`, SOURCE_EXTRA_PACK, sourceLabel, 'testing'],
  ], 'two rows share one name, with distinct keys and sources');
  await click(page, `document.querySelector('[data-pack-context="sources"]')`);
  await click(page, `document.querySelector('[data-source-row="${teamKey}"]')`);
  await settled('source details', async () => (await sourceDetailView(page))?.key === teamKey);
  await click(page, `document.querySelector('[data-source-show]')`);
  step('pointer', 'Sources: Show packs in Available', { key: teamKey });
  await settled('Show packs opens Available on that source', async () => {
    const now = await packListView(page);
    return now.context === 'available' && now.sourceFilter === sourceLabel;
  });
  let list = await packListView(page);
  assert.deepEqual(
    [list.context, list.filter, list.sourceFilter, list.page, list.selected, list.detail, list.open, list.activeTab, list.keys],
    ['available', 'All use cases', sourceLabel, 'Page 1 of 1', [], null, false, 'available',
      [`pack:${PACK_NAME}@${teamKey}`, `pack:${SOURCE_EXTRA_PACK}@${teamKey}`]],
    'Show packs is a local view change: that Source, All use cases, page 1, nothing selected, focus on Available',
  );
  assert.equal(discoveries(), 1, 'Show packs acquires nothing');
  audits.push(await auditInstalledWorkspace(page, 'source-available-filtered'));

  // ----- Select the source-qualified pack and install it through the pack action dialog.
  const packKey = `pack:${PACK_NAME}@${teamKey}`;
  await click(page, `document.querySelector('[data-pack-row="${packKey}"]')`);
  await settled('pack details', async () => (await packListView(page)).detail === packKey);
  const pack = await packDetailView(page);
  assert.deepEqual(
    [pack.heading, pack.description, pack.source, pack.location, pack.operations],
    [`${PACK_NAME} - ${fixture.label}`, 'Added-source variant of the installed-host pack round trip.', sourceLabel,
      fixture.realTeam, [['install', false]]],
    'the details name the pack and the source it is read from, and offer only Install',
  );
  await click(page, `document.querySelector('[data-pack-operation="install"]')`);
  step('pointer', 'Available: Install on the source-qualified pack', { key: packKey });
  await settled('the preview is ready', async () => (await phaseOf()) === 'ready');
  const preview = await dialogText();
  assert.equal(preview.startsWith('Third-party source This pack is not part of the Dude bundle. It can add agents and instructions to this project. '
    + `Folder: ${fixture.realTeam} (no commit)`), true, `the preview names the added folder as a third-party source: ${preview}`);
  assert.equal(await evaluate(page, `document.querySelectorAll('[data-pack-action-dialog] input, [data-pack-action-dialog] textarea').length`), 0,
    'no checkbox or field');
  const actions = () => network.filter((entry) => entry.path === '/api/packs/action');
  assert.deepEqual(actions()[0].body, { op: 'preview', operation: 'install', name: PACK_NAME, source: teamKey },
    'the preview names the configured source key, never a path, repository, or ref');
  assert.equal(fs.existsSync(fixture.destination), false, 'the preview writes nothing');
  audits.push(await auditInstalledWorkspace(page, 'source-install-ready'));
  await click(page, `document.querySelector('[data-pack-action-primary]')`);
  step('pointer', 'Pack action dialog: Install', { key: packKey });
  await settled('the install succeeds', async () => (await phaseOf()) === 'success');
  const installedBytes = fs.readFileSync(fixture.destination);
  assert.equal(installedBytes.equals(fixture.instruction), true, 'the installed bytes are the added folder\'s');
  assert.equal(installedBytes.equals(defaultBytes.instruction), false, 'not the default library\'s same-named pack');
  assert.deepEqual(actions().map((entry) => entry.body.op), ['preview', 'apply']);
  const provider = await readNeedsYou(canvasUrl);
  assert.deepEqual([provider.requests.length, Object.hasOwn(provider, 'packRequests')], [0, false],
    'the install published no Needs you request, and the provider has no pack half');
  // The settled success view: the automatic read lists the pack, so Show in Installed is enabled.
  await settled('the automatic read lists the pack', () => evaluate(page, `document.querySelector('[data-pack-action-show]')?.disabled === false`));
  audits.push(await auditInstalledWorkspace(page, 'source-install-success'));
  await click(page, `document.querySelector('[data-pack-action-primary]')`);
  step('pointer', 'Pack action dialog: Done');

  // ----- What landed: the recorded source, the installed bytes, and every same-name Available row gone.
  const profile = installedProfile(fixture.root);
  assert.deepEqual(profile.value.installed[PACK_NAME], { files: fixture.written, source: { type: 'local', location: fixture.realTeam, custom: true } },
    'the profile records the added folder as the source, marked custom');
  assert.deepEqual(Object.keys(profile.value.installed), [PACK_NAME]);
  assert.equal(fs.readFileSync(fixture.destination).equals(fixture.instruction), true);
  assert.equal(fs.readFileSync(fixture.sourcesFile).equals(savedBytes), true, 'installing changed no saved source');
  await click(page, `document.querySelector('[data-pack-context="installed"]')`);
  await settled('Installed lists the pack', async () => (await packListView(page)).totals.installed === '1');
  assert.deepEqual(await rowsOf('[data-pack-row]'), [[`pack:${PACK_NAME}`, PACK_NAME, 'Pack', sourceLabel, 'testing']],
    'Installed names the added folder as the source it was recorded from');
  await click(page, `document.querySelector('[data-pack-row="pack:${PACK_NAME}"]')`);
  await settled('installed details', async () => (await packListView(page)).detail === `pack:${PACK_NAME}`);
  const installedPack = await packDetailView(page);
  assert.equal(installedPack.description, 'Added-source variant of the installed-host pack round trip.',
    'its description comes from the source the record matches, not the default library');
  assert.equal(installedPack.source, sourceLabel);
  assert.equal(installedPack.text.includes(PACK_DESTINATION), true, 'the recorded file is listed');
  await pressKey(page, 'Escape');
  await click(page, `document.querySelector('[data-pack-context="available"]')`);
  await settled('Available re-filtered by installed name', async () => (await packListView(page)).keys.length === 1);
  assert.deepEqual(await rowsOf('[data-pack-row]'), [[`pack:${SOURCE_EXTRA_PACK}@${teamKey}`, SOURCE_EXTRA_PACK, sourceLabel, 'testing']],
    'installing one name removes every Available row of that name, from both sources');
  assert.equal((await packListView(page)).totals.available, '1');
  audits.push(await auditInstalledWorkspace(page, 'source-available-after-install'));

  // ----- Source facts, and the installed-use removal blocker both in the details and at the server.
  await click(page, `document.querySelector('[data-pack-context="sources"]')`);
  await click(page, `document.querySelector('[data-source-row="${teamKey}"]')`);
  await settled('source details after install', async () => (await sourceDetailView(page))?.key === teamKey);
  details = await sourceDetailView(page);
  assert.deepEqual([details.facts.Status, details.facts['Packs found'].split(' Counts')[0], details.facts['Installed from this source'],
    details.facts['Saved in']], ['Read - 2 packs', '2 (1 not installed)', `1: ${PACK_NAME}`, SOURCES_PATH]);
  assert.deepEqual(details.remove, { disabled: true, label: `Remove ${fixture.label}` });
  assert.equal(details.reason,
    `Cannot remove while in use. Installed from it: ${PACK_NAME}. Remove those installed packs first.`);
  assert.equal(details.show.disabled, false, 'its remaining uninstalled pack is still offered');
  audits.push(await auditInstalledWorkspace(page, 'source-details-in-use'));
  await click(page, `document.querySelector('[data-source-row="${libraryKey}"]')`);
  await settled('Local library details', async () => (await sourceDetailView(page))?.key === libraryKey);
  const libraryDetails = await sourceDetailView(page);
  assert.deepEqual([libraryDetails.facts['Packs found'].split(' Counts')[0], libraryDetails.facts['Installed from this source'],
    libraryDetails.remove, libraryDetails.show.disabled, libraryDetails.readOnly?.startsWith('Read only.')],
  ['1 (all installed)', '0', null, true, true],
  'a name installed from another source is not installed from this one, and a built-in cannot be removed');
  // The server decides again at the write: the same blocker, named, with nothing saved.
  const current = await (await fetch(new URL('/api/packs', canvasUrl), { signal: AbortSignal.timeout(15_000) })).json();
  assert.equal(current.sources.sourcesRevision, revision(savedBytes));
  const refused = await postCanvas(canvasUrl, '/api/packs/sources', { op: 'remove', key: teamKey, sourcesRevision: current.sources.sourcesRevision });
  assert.equal(refused.status, 409);
  assert.deepEqual([refused.body.error, refused.body.blockers], ['source_in_use', [{ kind: 'installed', name: PACK_NAME }]]);
  assert.equal(fs.readFileSync(fixture.sourcesFile).equals(savedBytes), true, 'the refused removal saved nothing');
  assert.equal(discoveries(), 1, 'the install, its rereads, filtering and Show packs acquired no further catalog');

  // ----- The same details below 1100px are a modal overlay, in both themes.
  await click(page, `document.querySelector('[aria-label="Close source details"]')`);
  await settled('details closed before resizing', async () => (await sourceDetailView(page)) === null);
  const narrowViews = [];
  for (const theme of /** @type {const} */ (['light', 'dark'])) {
    await installedViewport(page, 360, theme, 900);
    await click(page, `document.querySelector('[data-pack-context="sources"]')`);
    await click(page, `document.querySelector('[data-source-row="${teamKey}"]')`);
    await settled(`narrow source details ${theme}`, async () => (await sourceDetailView(page))?.key === teamKey);
    details = await sourceDetailView(page);
    assert.deepEqual([details.modal, details.open, details.remove.disabled], [true, true, true]);
    audits.push(await auditInstalledWorkspace(page, `source-details-360-${theme}`));
    await pressKey(page, 'Escape');
    await settled(`narrow details closed ${theme}`, async () => (await sourceDetailView(page)) === null);
    narrowViews.push({ theme, width: 360, key: teamKey });
  }
  await installedViewport(page, 1440, 'light', 900);

  // ----- The browser saved exactly one source, installed exactly one pack, and reached no other origin.
  assert.deepEqual(network.filter((entry) => entry.path === '/api/packs/sources').length, 1);
  assert.deepEqual(actions().map((entry) => entry.body.op), ['preview', 'apply']);
  assert.deepEqual(foreignNetwork, [], 'no source or network request leaves the Canvas origin');
  assert.deepEqual(runtimeErrors, []);
  const after = workspaceFiles(fixture.root);
  const delta = {
    added: Object.keys(after).filter((relative) => before[relative] === undefined).sort(),
    changed: Object.keys(before).filter((relative) => after[relative] !== undefined && after[relative] !== before[relative]).sort(),
    removed: Object.keys(before).filter((relative) => after[relative] === undefined).sort(),
  };
  assert.deepEqual(delta, { added: [PACK_DESTINATION, SOURCES_PATH].sort(), changed: [PROFILE_PATH], removed: [] },
    'the workspace gained the saved sources and the pack file, and only the profile changed');
  assert.equal(fs.readFileSync(path.join(fixture.root, ...PACK_MANIFEST_PATH.split('/'))).equals(defaultBytes.manifest), true);
  assert.equal(fs.readFileSync(path.join(fixture.root, ...PACK_SOURCE_PATH.split('/'))).equals(defaultBytes.instruction), true,
    'the default library is untouched');
  for (const [relative, bytes] of fixture.files) {
    assert.equal(fs.readFileSync(path.join(fixture.team, ...relative.split('/'))).equals(bytes), true, `the added folder is untouched: ${relative}`);
  }
  return {
    network,
    foreignNetwork,
    steps,
    audits,
    narrowViews,
    surface,
    saved: { response: sourceResponses[0], bytes: savedBytes.length, sha256: sha256(savedBytes), revision: revision(savedBytes) },
    keys: { libraryKey, teamKey, packKey },
    addedDetails,
    libraryDetails,
    removalRefusal: refused,
    preview,
    provider,
    delta,
    screenshot: await screenshot(page, 'installed-source-final'),
  };
}

/**
 * Exercise the installed 062 task walkthrough against frozen source-backed
 * 062/052 fixture copies before entering the independently scoped Review.
 * @param {Cdp} page
 * @param {string} canvasUrl
 * @param {ReturnType<typeof seedWorkspaceTaskFixtures>} fixture
 * @param {string} draft
 */
async function driveInstalledTaskWalkthrough(page, canvasUrl, fixture, draft) {
  const inputSequence = [];
  const audits = [];
  const bodyMarker = 'Build frontend assets and project generated core using the plan\'s existing commands.';
  const acceptanceMarker = 'Acceptance: SC-001–007 and VSC-001–003 have fresh evidence';
  const expected062 = fixture.records['062'].selectedTaskInstruction;
  const expected052 = fixture.records['052'].selectedTaskInstruction;
  assert.ok(expected062.includes(bodyMarker));
  assert.ok(expected062.includes(acceptanceMarker));

  const selectProjectedWork = async (query, heading, ideaPath) => {
    await clearWork(page);
    inputSequence.push('pointer: Clear selection');
    await selectWork(page, ideaPath);
    inputSequence.push(`pointer: Filter work ${query}, click ${ideaPath}`);
    await until(() => evaluate(page, `document.querySelector('#dude-panel-context h1')?.textContent
      .replace(/\\s+/g, ' ').trim() === ${JSON.stringify(heading)}`), `${heading} selected`);
    const selected = (await awaitSelectedProjection(
      canvasUrl,
      ideaPath,
      `${heading} installed projection`,
    )).projection;
    await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Tasks'))`);
    await click(page, `[...document.querySelectorAll('[aria-label="Task view"] button')].find(b => b.textContent.trim() === 'Checklist')`);
    const expectedTaskKeys = selected.taskDetails?.items?.map((task) => task.taskKey) ?? [];
    await until(() => evaluate(page, `!document.body.innerText.includes('Reading repository state')
      && JSON.stringify([...document.querySelectorAll('[data-task-key]')]
        .map((node) => node.dataset.taskKey)) === ${JSON.stringify(JSON.stringify(expectedTaskKeys))}`),
    `${heading} rendered projection`);
    return selected;
  };

  const initialIndex = await readWorkIndex(canvasUrl);
  const indexText = JSON.stringify(initialIndex);
  assert.equal(indexText.includes(bodyMarker), false,
    'unselected work-index inventory carries no 062 full task body');
  assert.equal(indexText.includes(acceptanceMarker), false,
    'unselected work-index inventory carries no 062 acceptance body');
  assert.ok(initialIndex.items.some((item) => item.ideaPath === WORKSPACE_052.ideaPath));
  assert.ok(initialIndex.items.some((item) => item.ideaPath === WORKSPACE_062.ideaPath));
  assert.ok(initialIndex.items.some((item) => item.ideaPath === TASK_CONTROL.ideaPath));

  let projection062 = await selectProjectedWork(
    '062',
    '062 Dude Canvas Workspace Integration',
    WORKSPACE_062.ideaPath,
  );
  assert.deepEqual(projection062.tasks, {
    total: 5,
    open: 5,
    inProgress: 0,
    blocked: 0,
    done: 0,
  });
  assert.equal(projection062.taskDetails.coverage.state, 'available');
  assert.equal(projection062.taskDetails.resultCoverage, 'not-exposed');
  assert.deepEqual(
    projection062.taskDetails.items.map((task) => task.taskKey),
    WORKSPACE_062.taskKeys,
  );
  assert.ok(projection062.taskDetails.items.every((task) => task.state === 'todo'));
  assert.ok(projection062.taskDetails.items.every((task) => (
    task.source.path === WORKSPACE_062.tasksPath
      && task.source.contentIdentity === fixture.records['062'].fixtureTasksRevision
  )));
  assert.equal(
    projection062.taskDetails.items.find((task) => task.taskKey === WORKSPACE_062.selectedTaskKey)
      ?.instruction.text,
    expected062,
  );
  assert.equal(JSON.stringify(projection062).includes(expected052), false,
    'selected 062 projection carries no 052 full body');
  assert.deepEqual(await evaluate(page, `[...document.querySelectorAll('[data-task-key]')]
    .map((node) => node.dataset.taskKey)`), WORKSPACE_062.taskKeys);
  assert.equal(await evaluate(page, `[...document.querySelectorAll('[aria-label="Filter tasks by status"] button')].find(b => b.textContent.startsWith('All'))?.getAttribute('aria-pressed')`), 'true');

  await evaluate(page, `document.querySelector('[data-task-key="${WORKSPACE_062.selectedTaskKey}"]').focus()`);
  await pressKey(page, 'Enter');
  inputSequence.push(`keyboard: ${WORKSPACE_062.selectedTaskKey}, Enter`);
  await until(() => evaluate(page, `document.querySelector(
    '[data-task-detail="${WORKSPACE_062.selectedTaskKey}"]'
  ) === document.activeElement`), 'installed 062 task inspector focus');
  assert.equal(await evaluate(page, `document.querySelector(
    '[data-task-instruction="${WORKSPACE_062.selectedTaskKey}"]'
  ).textContent`), expected062);
  const detail062 = await evaluate(page, `document.querySelector(
    '[data-task-detail="${WORKSPACE_062.selectedTaskKey}"]'
  ).innerText`);
  assert.ok(detail062.includes('T004@d062f4a7'));
  assert.equal(await evaluate(page, `[...document.querySelectorAll('button')].some((node) =>
    ['Run','Retry','Mark done','Edit task'].includes(node.innerText.trim()))`), false);

  await click(page, `[...document.querySelectorAll('[aria-label="Filter tasks by status"] button')].find(b => b.textContent.startsWith('Done'))`);
  inputSequence.push('pointer: Tasks Done filter');
  assert.deepEqual(await evaluate(page, `[...document.querySelectorAll('[data-task-key]')]
    .map((node) => node.dataset.taskKey)`), []);
  await click(page, `[...document.querySelectorAll('[aria-label="Filter tasks by status"] button')].find(b => b.textContent.startsWith('All'))`);

  await clickRailTab(page, 'new');
  await fill(page, field('Describe the work'), draft);
  inputSequence.push('pointer/text: New work draft, then return');
  await click(page, button('Cancel'));
  assert.equal(await evaluate(page, `document.querySelector('#dude-panel-context h1')?.textContent
    .replace(/\\s+/g, ' ').trim()`), '062 Dude Canvas Workspace Integration');

  const controlProjection = await selectProjectedWork(
    '063',
    '063 Installed task coverage controls',
    TASK_CONTROL.ideaPath,
  );
  assert.deepEqual(controlProjection.tasks, {
    total: 3,
    open: 2,
    inProgress: 0,
    blocked: 1,
    done: 0,
  });
  await click(page, `document.querySelector('[data-task-key="${TASK_CONTROL.blockedTaskKey}"]')`);
  inputSequence.push(`pointer: ${TASK_CONTROL.blockedTaskKey}`);
  const blockedDetail = await evaluate(page, `document.querySelector(
    '[data-task-detail="${TASK_CONTROL.blockedTaskKey}"]'
  ).innerText`);
  assert.ok(blockedDetail.includes('external-dependency: controlled installed blocker'));
  assert.equal(await evaluate(page, `document.querySelector(
    '[data-task-instruction="${TASK_CONTROL.blockedTaskKey}"]'
  ).textContent`), fixture.records.controlled.instructions[TASK_CONTROL.blockedTaskKey]);

  const projection052 = await selectProjectedWork('052', '052 Dude Canvas UI', WORKSPACE_052.ideaPath);
  assert.deepEqual(projection052.tasks, {
    total: 13,
    open: 0,
    inProgress: 0,
    blocked: 0,
    done: 13,
  });
  assert.equal(projection052.taskDetails.resultCoverage, 'not-exposed');
  assert.equal(projection052.taskDetails.items.length, 13);
  assert.ok(projection052.taskDetails.items.every((task) => task.state === 'done'));
  assert.equal(projection052.taskDetails.items.some((task) => (
    task.taskKey === WORKSPACE_052.archivedTaskKey
  )), false);
  assert.equal(JSON.stringify(projection052).includes(bodyMarker), false,
    'selected 052 projection carries no 062 full body');
  await click(page, `[...document.querySelectorAll('[aria-label="Filter tasks by status"] button')].find(b => b.textContent.startsWith('Done'))`);
  assert.deepEqual(await evaluate(page, `[...document.querySelectorAll('[data-task-key]')]
    .map((node) => node.dataset.taskKey)`), fixture.records['052'].canonicalTaskKeys);
  await click(page, `document.querySelector('[data-task-key="${WORKSPACE_052.selectedTaskKey}"]')`);
  inputSequence.push(`pointer: 052 Done filter and ${WORKSPACE_052.selectedTaskKey}`);
  assert.equal(await evaluate(page, `document.querySelector(
    '[data-task-instruction="${WORKSPACE_052.selectedTaskKey}"]'
  ).textContent`), expected052);

  projection062 = await selectProjectedWork(
    '062',
    '062 Dude Canvas Workspace Integration',
    WORKSPACE_062.ideaPath,
  );
  assert.equal(await evaluate(page, `[...document.querySelectorAll('[aria-label="Filter tasks by status"] button')].find(b => b.textContent.startsWith('All'))?.getAttribute('aria-pressed')`), 'true', 'Clear reset the prior 052 Done filter');
  await click(page, `document.querySelector('[data-task-key="${WORKSPACE_062.selectedTaskKey}"]')`);

  let pausedIndex = null;
  const stopIntercepting = page.on('Fetch.requestPaused', (event) => {
    if (new URL(event.request.url).pathname === '/api/work-index') pausedIndex = event;
  });
  try {
    await page.send('Fetch.enable', {
      patterns: [{ urlPattern: '*/api/work-index', requestStage: 'Response' }],
    });
    await click(page, `document.querySelector('[aria-label="Refresh"]')`);
    inputSequence.push('pointer: Refresh with mismatched task source identity');
    const paused = await until(() => pausedIndex, 'installed mismatched work-index response');
    const responseBody = await page.send('Fetch.getResponseBody', { requestId: paused.requestId });
    const value = JSON.parse(responseBody.base64Encoded
      ? Buffer.from(responseBody.body, 'base64').toString('utf8')
      : responseBody.body);
    const row = value.items.find((item) => item.ideaPath === WORKSPACE_062.ideaPath);
    const taskSource = row.sources.find((source) => source.path === WORKSPACE_062.tasksPath);
    assert.equal(taskSource.contentIdentity, fixture.records['062'].fixtureTasksRevision);
    taskSource.contentIdentity = `sha256:${'f'.repeat(64)}`;
    await page.send('Fetch.fulfillRequest', {
      requestId: paused.requestId,
      responseCode: paused.responseStatusCode,
      responseHeaders: (paused.responseHeaders ?? []).filter((header) => (
        !['content-length', 'transfer-encoding'].includes(header.name.toLowerCase())
      )),
      body: Buffer.from(JSON.stringify(value)).toString('base64'),
    });
  } finally {
    stopIntercepting();
    await page.send('Fetch.disable');
  }
  await until(() => evaluate(page, `document.querySelectorAll('[data-task-key]').length === 0`), 'mismatched source withholds task rows');
  assert.equal(await evaluate(page, `document.body.innerText.includes(${JSON.stringify(bodyMarker)})`), false);
  await click(page, `document.querySelector('[aria-label="Refresh"]')`);
  inputSequence.push('pointer: Refresh restored agreeing source');
  await until(() => evaluate(page, `document.querySelectorAll('[data-task-key]').length === 5`), 'agreeing source restored tasks');
  await click(page, `document.querySelector('[data-task-key="${WORKSPACE_062.selectedTaskKey}"]')`);
  await visible(page, bodyMarker);

  assert.equal(Math.round(await evaluate(page, `document.querySelector('nav[aria-label="Canvas"]').parentElement.getBoundingClientRect().width`)), 224);
  await installedViewport(page, 719, 'light');
  await click(page, `document.querySelector('[aria-label="Open navigation"]')`);
  inputSequence.push('pointer/keyboard: open 719px Navigation drawer, Escape');
  await until(() => evaluate(page, `Boolean(document.querySelector('[role="dialog"][aria-label="Navigation"]'))`),
    'installed narrow navigation overlay');
  audits.push(await auditInstalledWorkspace(
    page,
    'installed-workspace-navigation-overlay-719-light',
    ['Close navigation'],
  ));
  await pressKey(page, 'Escape');
  await until(() => evaluate(page, `!document.querySelector('[role="dialog"][aria-label="Navigation"]')`),
    'installed narrow navigation Escape dismissal');
  assert.equal(await evaluate(page, `document.activeElement?.getAttribute('aria-label')`),
    'Open navigation');

  for (const theme of /** @type {const} */ (['light', 'dark'])) {
    for (const width of [360, 768, 1440, 1920]) {
      await installedViewport(page, width, theme);
      const detail = await until(() => evaluate(page, `(() => {
        const node = document.querySelector('[data-task-detail="${WORKSPACE_062.selectedTaskKey}"]');
        if (!node) return null;
        return {
          instruction: node.querySelector('[data-task-instruction]')?.textContent,
          title: document.querySelector('#dude-panel-context h1')?.textContent.replace(/\\s+/g, ' ').trim(),
        };
      })()`), `installed ${width}px ${theme} task detail`);
      assert.equal(detail.instruction, expected062);
      assert.equal(detail.title, '062 Dude Canvas Workspace Integration');
      audits.push(await auditInstalledWorkspace(
        page,
        `installed-workspace-task-${width}-${theme}`,
        ['Close task detail'],
      ));
    }
  }
  await installedViewport(page, 768, 'light');
  await page.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 });
  assert.equal(await until(() => evaluate(page, `visualViewport?.scale === 2
    ? visualViewport.scale : null`), 'installed 200 percent page scale'), 2);
  audits.push(await auditInstalledWorkspace(page, 'installed-workspace-task-768-light-page-scale-200', ['Close task detail']));
  await page.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
  await installedViewport(page, 1440, 'light');

  await clickRailTab(page, 'new');
  assert.equal(await evaluate(page, `${field('Describe the work')}.value`), draft);
  await click(page, button('Cancel'));
  assert.equal(await evaluate(page, `Boolean(document.querySelector(
    '[data-task-detail="${WORKSPACE_062.selectedTaskKey}"]'
  ))`), true, 'task detail survives ordinary New work return');
  assert.equal(await evaluate(page, `[...document.querySelectorAll('[aria-label="Filter tasks by status"] button')].find(b => b.textContent.startsWith('All'))?.getAttribute('aria-pressed')`), 'true');

  const finalProjection = await readCanvasProjection(canvasUrl);
  assert.equal(finalProjection.projection?.selected?.ideaPath, WORKSPACE_062.ideaPath);
  assert.equal(
    finalProjection.projection?.taskDetails?.items?.find((task) => (
      task.taskKey === WORKSPACE_062.selectedTaskKey
    ))?.instruction?.text,
    expected062,
  );
  return {
    status: 'installed-task-walkthrough-ready-for-review',
    sourceBacked: true,
    sourceAcquisition: fixture.sourceAcquisition,
    selectedIdeaPath: WORKSPACE_062.ideaPath,
    selectedTaskKey: WORKSPACE_062.selectedTaskKey,
    fixtureRevisions: {
      '062': fixture.records['062'].fixtureTasksRevision,
      '052': fixture.records['052'].fixtureTasksRevision,
      controlled: fixture.records.controlled.fixtureTasksRevision,
    },
    planned062: {
      taskKeys: WORKSPACE_062.taskKeys,
      phaseTotals: Array(5).fill('0 of 1 tasks complete'),
      resultCoverage: projection062.taskDetails.resultCoverage,
      fullBodySha256: sha256(expected062),
      bodyMarker,
      acceptanceMarker,
    },
    done052: {
      taskKeys: fixture.records['052'].canonicalTaskKeys,
      selectedTaskKey: WORKSPACE_052.selectedTaskKey,
      selectedBodySha256: sha256(expected052),
      archivedTaskExcluded: WORKSPACE_052.archivedTaskKey,
    },
    distinctions: {
      ready: TASK_CONTROL.readyTaskKey,
      dependencyWaiting: TASK_CONTROL.waitingTaskKey,
      explicitlyBlocked: TASK_CONTROL.blockedTaskKey,
      blocker: 'external-dependency: controlled installed blocker',
    },
    inventory: {
      records: initialIndex.items.length,
      unselectedFullBodies: false,
      selectedMixedSourceBodies: false,
    },
    errorTransition: {
      mismatchedSourceWithheld: true,
      agreeingSourceRestored: true,
    },
    navigation: {
      desktopRail: 224,
      narrowModalBelow: 1080,
      pageScale: 2,
      nativeZoomClaimed: false,
    },
    independentDraft: { sha256: sha256(draft), retained: true, submitted: false },
    inputSequence,
    audits,
  };
}

/**
 * Re-enter installed Now after the complete Review sequence and prove task
 * context and the independent draft were not retargeted or discarded.
 * @param {Cdp} page
 * @param {string} canvasUrl
 * @param {Awaited<ReturnType<typeof driveInstalledTaskWalkthrough>>} walkthrough
 * @param {ReturnType<typeof seedWorkspaceTaskFixtures>} fixture
 */
async function verifyInstalledTaskReturn(page, canvasUrl, walkthrough, fixture) {
  await visible(page, walkthrough.planned062.bodyMarker);
  assert.equal(await evaluate(page, `Boolean(document.querySelector(
    '[data-task-detail="${WORKSPACE_062.selectedTaskKey}"]'
  ))`), true);
  assert.equal(await evaluate(page, `[...document.querySelectorAll('[aria-label="Filter tasks by status"] button')].find(b => b.textContent.startsWith('All'))?.getAttribute('aria-pressed')`), 'true');
  const projection = await readCanvasProjection(canvasUrl);
  assert.equal(projection.projection?.selected?.ideaPath, WORKSPACE_062.ideaPath);
  assert.equal(
    projection.projection?.taskDetails?.items?.find((task) => (
      task.taskKey === WORKSPACE_062.selectedTaskKey
    ))?.instruction?.text,
    fixture.records['062'].selectedTaskInstruction,
  );
  await clickRailTab(page, 'new');
  const draft = await evaluate(page, `${field('Describe the work')}.value`);
  assert.equal(sha256(draft), walkthrough.independentDraft.sha256);
  await click(page, button('Cancel'));
  const audit = await auditInstalledWorkspace(
    page,
    'installed-workspace-return-after-review',
    ['Close task detail'],
  );
  return {
    selectedIdeaPath: projection.projection.selected.ideaPath,
    selectedTaskKey: WORKSPACE_062.selectedTaskKey,
    detailRetained: true,
    filterRetained: 'all',
    draftRetained: true,
    audit,
  };
}

const SAVED_MARKUP_DESCRIPTION =
  'Markup is already saved. Your work is kept as you go, so there is nothing waiting to save.';

/** @param {Cdp} page @param {string} label */
function awaitSavedMarkup(page, label) {
  return until(() => evaluate(page, `(() => {
    const node = ${button('Save markup')};
    if (!node?.matches('[aria-disabled="true"]')) return false;
    return (node.getAttribute('aria-describedby') || '').split(/\\s+/).filter(Boolean)
      .map(id => document.getElementById(id)?.textContent.replace(/\\s+/g, ' ').trim() || '')
      .filter(Boolean).join(' ') === ${JSON.stringify(SAVED_MARKUP_DESCRIPTION)};
  })()`), label);
}

/**
 * 100: Review opens in Play, where the mock takes the input. Pause locks the
 * screen that is shown, and only then do the tools mark it.
 * @param {Cdp} page @param {string} label
 */
async function reviewPlays(page, label) {
  await until(() => evaluate(page, `document.querySelector('[data-review-workspace]')?.dataset.reviewMode === 'play'
    && document.querySelector('[data-review-tools] [aria-keyshortcuts="P"]')?.getAttribute('aria-disabled') !== 'true'`), label, 45_000);
}
async function pauseReview(page, label) {
  await reviewPlays(page, label);
  await click(page, button('Pause & capture this screen'));
  await until(() => evaluate(page, `Boolean(document.querySelector('[data-review-tools] [aria-label="Box (B)"]:not([aria-disabled="true"])'))`), `${label}: locked`, 45_000);
}

/** @param {{left:number,top:number,right:number,bottom:number}} a @param {typeof a} b */
function sameBox(a, b, tolerance = 0.5) {
  return Boolean(a && b) && ['left', 'top', 'right', 'bottom']
    .every((edge) => Math.abs(a[edge] - b[edge]) <= tolerance);
}

/**
 * Bounded installed proof of the current Review gesture, driven with real
 * browser input against the engine this installed Canvas actually served.
 *
 * With a drawing tool armed, the already-selected mark keeps its handles for
 * resizing and its border for moving, two unmoved border presses open its
 * comment through the existing Comments path, and every other press still
 * draws. The out-and-back drag is the decisive history check: its geometry ends
 * equal to its origin, so no history entry may be recorded and the pending redo
 * must survive. The round's own two annotations and their exact saved
 * coordinates are restored through the existing Undo control before the caller
 * continues, so nothing here changes what is sent.
 *
 * @param {Cdp} page @param {string} root @param {string} version
 */
async function driveArmedManipulation(page, root, version) {
  const reviews = path.join(root, ...path.posix.dirname(SPEC_PATH).split('/'), 'reviews');
  const submissions = fs.existsSync(reviews)
    ? fs.readdirSync(reviews).filter((name) => (
      fs.existsSync(path.join(reviews, name, 'working.json'))
    ))
    : [];
  assert.equal(submissions.length, 1,
    'the armed gesture proof reads exactly one installed working state');
  const workingPath = path.join(reviews, submissions[0], 'working.json');
  const workingState = () => {
    const { snapshots, ...state } = JSON.parse(fs.readFileSync(workingPath, 'utf8')).state;
    return { ...state, annotations: snapshots[0].annotations };
  };
  const tool = (label) => `document.querySelector('[data-review-tools] [aria-label=${
    JSON.stringify(label)}]')`;
  const overlayTool = () => evaluate(page,
    `document.querySelector('.dude-review-overlay')?.dataset.tool ?? null`);
  const overlayAction = () => evaluate(page, `(() => {
    const overlay = document.querySelector('.dude-review-overlay');
    return {action:overlay.dataset.action ?? null, cursor:getComputedStyle(overlay).cursor};
  })()`);
  const annotationCount = () => evaluate(page,
    `document.querySelectorAll('.dude-review-overlay g[data-annotation]').length`);
  // Read the mark where it is painted, so every press lands on what a reviewer
  // actually sees rather than on recomputed coordinates.
  const paintedBox = (id = null) => evaluate(page, `(() => {
    const wanted = ${JSON.stringify(id)};
    const groups = [...document.querySelectorAll('.dude-review-overlay g[data-annotation]')]
      .filter((node) => node.querySelector('rect'));
    const group = wanted ? groups.find((node) => node.dataset.annotation === wanted) : groups[0];
    if (!group) return null;
    const rect = group.querySelector('rect');
    const box = rect.getBBox();
    const ctm = rect.getScreenCTM();
    const at = (x, y) => {
      const point = new DOMPoint(x, y).matrixTransform(ctm);
      return {x:point.x, y:point.y};
    };
    const topLeft = at(box.x, box.y), bottomRight = at(box.x + box.width, box.y + box.height);
    return {id:group.dataset.annotation, left:topLeft.x, top:topLeft.y,
      right:bottomRight.x, bottom:bottomRight.y};
  })()`);
  const paintedHandle = (name) => evaluate(page, `(() => {
    const node = document.querySelector('.dude-review-overlay [data-handle=${name}]');
    if (!node) return null;
    const box = node.getBBox();
    const point = new DOMPoint(box.x + box.width / 2, box.y + box.height / 2)
      .matrixTransform(node.getScreenCTM());
    return {x:point.x, y:point.y};
  })()`);
  const commentsOpen = () => evaluate(page,
    `Boolean(document.querySelector('[aria-label="Close comments"]'))`);
  const markedRow = () => evaluate(page,
    `document.querySelector('[data-annotation-id]:has(> [aria-current="true"])')?.dataset.annotationId ?? null`);
  const focusedComment = () => evaluate(page, `(() => {
    const node = ${field('Comment (optional)')};
    return Boolean(node) && !node.disabled && document.activeElement === node;
  })()`);
  const historyControls = () => evaluate(page, `(() => {
    const usable = (label) => {
      const node = document.querySelector('[aria-label="' + label + '"]');
      return node ? !node.matches(':disabled,[aria-disabled="true"]') : null;
    };
    return {undo:usable('Undo on this screen'), redo:usable('Redo on this screen')};
  })()`);
  const round = (point) => ({ x: Math.round(point.x), y: Math.round(point.y) });
  // Every press is proved to land on the annotation overlay first, so no
  // assertion rests on a guess about where the palette or the mock's own
  // content sits.
  const overlayPoint = async (target, label) => {
    const point = round(target);
    assert.equal(await evaluate(page, `Boolean(document.elementFromPoint(${point.x}, ${point.y})
      ?.closest('.dude-review-overlay'))`), true, `${label} must land on the reviewed overlay`);
    return point;
  };
  const clickUndo = () => click(page, `document.querySelector('[aria-label="Undo on this screen"]')`);

  await click(page, tool('Select (V)'));
  await until(async () => await overlayTool() === 'select', 'installed Select tool armed');
  const origin = await paintedBox();
  assert.ok(origin, 'the installed round drew one rectangular mark to manipulate');
  assert.ok(origin.right - origin.left >= 160 && origin.bottom - origin.top >= 120,
    `the mark must hold an interior drawing away from its border: ${JSON.stringify(origin)}`);
  await pressPointer(page, await overlayPoint({
    x: (origin.left + origin.right) / 2, y: (origin.top + origin.bottom) / 2,
  }, 'the selecting press'));
  await until(() => workingState().selectedId === origin.id,
    'the installed working state records the pressed mark as selected');
  const saved = workingState();
  assert.equal(saved.annotations.length, 2, 'the armed proof starts from this round\'s own two marks');
  await click(page, tool('Box (B)'));
  await until(async () => await overlayTool() === 'box',
    'installed Box tool armed over the selected mark');

  // The hover cursor answers to the same classification the next press uses, so
  // it is read from real pointer movement over the served overlay.
  const hoverCursor = async (target, expected, label) => {
    const point = await overlayPoint(target, label);
    let observed = null;
    await until(async () => {
      await movePointer(page, point);
      observed = await overlayAction();
      return observed.action === expected.action && observed.cursor === expected.cursor;
    }, label);
    return observed;
  };
  const cornerHandle = await until(() => paintedHandle('nw'),
    'the selected mark keeps a painted corner handle while the drawing tool is armed');
  const cursors = {
    border: await hoverCursor(
      { x: origin.left, y: (origin.top + origin.bottom) / 2 },
      { action: 'move', cursor: 'move' },
      'a move cursor on the armed selected border',
    ),
    corner: await hoverCursor(
      cornerHandle,
      { action: 'nwse-resize', cursor: 'nwse-resize' },
      'a diagonal resize cursor on the armed selected corner handle',
    ),
    interior: await hoverCursor(
      { x: (origin.left + origin.right) / 2, y: (origin.top + origin.bottom) / 2 },
      { action: null, cursor: 'crosshair' },
      'the drawing cursor inside the selected mark',
    ),
  };
  assert.equal(await annotationCount(), 2, 'hovering the armed affordances draws nothing');
  assert.ok(sameBox(await paintedBox(origin.id), origin), 'and changes no geometry');

  const borderPoint = await overlayPoint(
    { x: origin.left, y: (origin.top + origin.bottom) / 2 }, 'the armed border move');
  await dragPointer(page, [borderPoint, await overlayPoint(
    { x: borderPoint.x + 30, y: borderPoint.y }, 'the armed border move release')]);
  const moved = await until(async () => {
    const next = await paintedBox(origin.id);
    return next && Math.abs(next.left - (origin.left + 30)) <= 1.5
      && Math.abs(next.right - (origin.right + 30)) <= 1.5
      && Math.abs(next.top - origin.top) <= 1.5 && Math.abs(next.bottom - origin.bottom) <= 1.5
      ? next : null;
  }, 'the armed border drag moves the whole selected mark');
  assert.equal(await annotationCount(), 2, 'the armed border move draws nothing');
  assert.equal(await overlayTool(), 'box', 'and leaves the drawing tool armed');

  const cornerPoint = await overlayPoint(await until(() => paintedHandle('nw'),
    'the moved mark repaints its corner handle before the armed resize'), 'the armed handle resize');
  const resizeTo = await overlayPoint(
    { x: cornerPoint.x - 16, y: cornerPoint.y - 12 }, 'the armed handle resize release');
  await dragPointer(page, [cornerPoint, resizeTo]);
  const resized = await until(async () => {
    const next = await paintedBox(origin.id);
    return next && Math.abs(next.left - resizeTo.x) <= 1.5 && Math.abs(next.top - resizeTo.y) <= 1.5
      && Math.abs(next.right - moved.right) <= 0.5 && Math.abs(next.bottom - moved.bottom) <= 0.5
      ? next : null;
  }, 'the armed handle drag resizes that same mark from its pressed corner');
  assert.equal(await annotationCount(), 2, 'the armed handle resize draws nothing');
  assert.equal(await overlayTool(), 'box', 'and leaves the drawing tool armed');

  const commentPoint = await overlayPoint(
    { x: resized.left, y: (resized.top + resized.bottom) / 2 }, 'the armed border comment gesture');
  await pressPointer(page, commentPoint, 2);
  await until(async () => await commentsOpen() && await focusedComment(),
    'two unmoved presses on the armed border open that mark\'s focused comment field');
  assert.equal(await markedRow(), origin.id, 'the opened comment belongs to the pressed mark');
  assert.equal(await annotationCount(), 2, 'the armed border gesture draws nothing');
  assert.equal(await overlayTool(), 'box', 'the drawing tool is still armed');
  await click(page, `document.querySelector('[aria-label="Close comments"]')`);
  await until(async () => !(await commentsOpen()),
    'installed Comments closed after the armed border gesture');
  // Comments may slide the locked screen aside to show the mark, and puts it back when it closes.
  await until(async () => sameBox(await paintedBox(origin.id), resized),
    'the comment gesture leaves the mark where it was painted');

  await dragPointer(page, [
    await overlayPoint({ x: resized.left + 40, y: resized.top + 40 }, 'the interior drawing'),
    await overlayPoint({ x: resized.left + 120, y: resized.top + 90 },
      'the interior drawing release'),
  ]);
  const drawnWhileArmed = await until(async () => {
    const count = await annotationCount();
    return count === 3 ? count : null;
  }, 'a press inside the selected mark, away from its border, still draws');
  assert.ok(sameBox(await paintedBox(origin.id), resized),
    'drawing inside the selected mark leaves that mark unchanged');
  assert.equal(await commentsOpen(), false, 'the interior drawing opens no comment');

  // Out and back: the drag ends exactly where it started, so the engine records
  // no geometry history and the redo entry left by this undo must survive it.
  await clickUndo();
  await until(async () => await annotationCount() === 2,
    'Undo removes the mark drawn inside the selection');
  const beforeOutAndBack = await until(async () => {
    const controls = await historyControls();
    return controls.undo && controls.redo ? controls : null;
  }, 'installed Undo and Redo settle before the out-and-back drag');
  await click(page, tool('Select (V)'));
  await until(async () => await overlayTool() === 'select',
    'installed Select tool armed to reselect the mark after Undo');
  await pressPointer(page, await overlayPoint({
    x: (resized.left + resized.right) / 2, y: (resized.top + resized.bottom) / 2,
  }, 'the reselecting press'));
  await until(() => workingState().selectedId === origin.id,
    'the restored mark is selected again before the out-and-back drag');
  await click(page, tool('Box (B)'));
  await until(async () => await overlayTool() === 'box',
    'installed Box tool re-armed for the out-and-back drag');
  const outAndBack = await overlayPoint(
    { x: resized.left, y: (resized.top + resized.bottom) / 2 }, 'the out-and-back drag');
  await dragPointer(page, [
    outAndBack,
    await overlayPoint({ x: outAndBack.x + 40, y: outAndBack.y + 25 }, 'the out-and-back excursion'),
    outAndBack,
  ]);
  assert.ok(sameBox(await paintedBox(origin.id), resized),
    'the out-and-back armed drag returns the mark to its origin');
  assert.equal(await commentsOpen(), false, 'and opens no comment');
  const afterOutAndBack = await until(async () => {
    const controls = await historyControls();
    return controls.undo ? controls : null;
  }, 'installed history controls settle after the out-and-back drag');
  assert.deepEqual(afterOutAndBack, { undo: true, redo: true },
    'a net-equal out-and-back records no history entry, so the pending redo survives');

  await clickUndo();
  await until(async () => {
    const next = await paintedBox(origin.id);
    return sameBox(next, moved);
  }, 'Undo reverts the armed resize');
  await clickUndo();
  await until(async () => {
    const next = await paintedBox(origin.id);
    return sameBox(next, origin);
  }, 'Undo reverts the armed move');
  const restored = await until(() => {
    const state = workingState();
    return state.annotations.length === 2
      && JSON.stringify(state.annotations) === JSON.stringify(saved.annotations) ? state : null;
  }, `installed Review ${version} markup restored to its own saved annotations`);
  await awaitSavedMarkup(page, `installed Review ${version} saved after the armed gesture proof`);
  return {
    annotationId: origin.id,
    cursors,
    origin,
    moved,
    resized,
    beforeOutAndBack,
    afterOutAndBack,
    drawnWhileArmed,
    restoredAnnotations: restored.annotations.length,
    restoredSelectedId: restored.selectedId,
    tool: await overlayTool(),
  };
}

/**
 * @param {Cdp} page
 * @param {string} version
 * @param {string} prompt
 * @param {string|null} [gestureRoot]
 * @param {string|null} [expectedBrowsingNumber]
 * @param {{fixture:ReturnType<typeof seedTaskWalkthrough>,draft:string,selectedTaskKey:string}|null} [walkthrough]
 */
async function driveReviewRound(
  page,
  version,
  prompt,
  gestureRoot = null,
  expectedBrowsingNumber = null,
  walkthrough = null,
) {
  if (!walkthrough) {
    await visible(page, prompt);
    await click(page, `[...document.querySelectorAll('button')].find((node) =>
      node.innerText.includes(${JSON.stringify(prompt)}) && node.getClientRects().length)`);
  }
  await visible(page, prompt);
  if (expectedBrowsingNumber) {
    assert.equal(await evaluate(page, `document.querySelector('header [aria-label^="Find work"]')
      ?.getAttribute('aria-label')?.includes(${JSON.stringify(expectedBrowsingNumber)})`), true,
    `installed Review ${version} keeps the independent browsing selection`);
    assert.equal(await evaluate(page, `document.querySelector('[aria-label="Request scope"]')
      ?.textContent.includes(${JSON.stringify(SPEC_PATH)})`), true,
    `installed Review ${version} names its actual request scope`);
  }
  assert.equal(await evaluate(page, `Boolean(document.querySelector('.dude-review-overlay')?.getClientRects().length)`), false,
    'opening a response never enters Review automatically');
  await click(page, button('Open in Review'));
  await pauseReview(page, `installed Review ${version} mounted`);
  await openReviewDetails(page);
  await choose(page, 'Choose an element', `Revision ${version} review target.`);
  await click(page, button('Add comment'));
  const comment = `  Installed ${version}\u00a0annotation\n\nKeep \`literal\` wording.  `;
  await fill(page, field('Comment (optional)'), comment);
  await fill(page, field('Suggested replacement text'), `Replacement for installed ${version}.`);
  await fill(page, field('Suggested style change'), 'Keep this target visually prominent.');
  await click(page, `document.querySelector('[aria-label="Close comments"]')`);
  await click(page, `document.querySelector('[aria-label="Box (B)"]')`);
  await openReviewDetails(page);
  await click(page, button('Add at center'));
  const saveTarget = await until(() => evaluate(page, `(() => {
    const node = ${button('Save markup')};
    if (!node) return null;
    const rect = node.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    const description = (node.getAttribute('aria-describedby') || '').split(/\\s+/).filter(Boolean)
      .map(id => document.getElementById(id)?.textContent.replace(/\\s+/g, ' ').trim() || '')
      .filter(Boolean).join(' ') || null;
    const result = {
      x:rect.left + rect.width / 2,
      y:rect.top + rect.height / 2,
      hit:Boolean(hit && (hit === node || node.contains(hit))),
      ariaDisabled:node.getAttribute('aria-disabled'),
      title:node.getAttribute('title'),
      description,
    };
    return result.ariaDisabled !== 'true'
      || description === 'Markup is already saved. Your work is kept as you go, so there is nothing waiting to save.'
      ? result : null;
  })()`), `installed Review ${version} annotation completion`);
  assert.ok(saveTarget?.hit, 'Save markup remains pointer-reachable while autosave settles');
  if (saveTarget.ariaDisabled === 'true') {
    assert.equal(saveTarget.title, null, 'inactive Save markup has no conflicting native title');
    assert.equal(
      saveTarget.description,
      'Markup is already saved. Your work is kept as you go, so there is nothing waiting to save.',
      'an already-complete autosave is the only described disabled state accepted here',
    );
  } else {
    await click(page, button('Save markup'));
  }
  await until(() => evaluate(page, `(() => {
    const node = ${button('Save markup')};
    if (!node?.matches('[aria-disabled="true"]')) return false;
    return (node.getAttribute('aria-describedby') || '').split(/\\s+/).filter(Boolean)
      .map(id => document.getElementById(id)?.textContent.replace(/\\s+/g, ' ').trim() || '')
      .filter(Boolean).join(' ')
      === 'Markup is already saved. Your work is kept as you go, so there is nothing waiting to save.';
  })()`), `installed Review ${version} saved markup`);
  if (saveTarget.ariaDisabled !== 'true') {
    // The press leaves the pointer on Save markup, whose described tip then
    // opens over the palette below it. Rest the pointer on the request heading,
    // as a reviewer's would leave, and prove the tip closes before the next control.
    const rest = await evaluate(page, `(() => {
      const node = document.querySelector('[data-review-workspace] h1');
      const rect = node?.getBoundingClientRect();
      const x = rect && rect.left + rect.width / 2, y = rect && rect.top + rect.height / 2;
      return node && document.elementFromPoint(x, y) === node ? {x, y} : null;
    })()`);
    assert.ok(rest, 'the Review request heading is a pointer-reachable resting place');
    await movePointer(page, rest);
    await until(() => evaluate(page, `(() => {
      const ids = (${button('Save markup')}?.getAttribute('aria-describedby') || '')
        .split(/\\s+/).filter(Boolean);
      return ids.length > 0
        && ids.every(id => {
          const tip = document.getElementById(id);
          return !tip || tip.classList.contains('dude-visually-hidden') || !tip.getClientRects().length;
        })
        && [...document.querySelectorAll('[role="tooltip"]')].every(tip => !tip.getClientRects().length);
    })()`), `installed Review ${version} Save markup tip closed`);
  }
  const detailsDismissal = await closeReviewDetails(page);
  // Save is disabled-focusable after autosave. Its focused ScreenTip can
  // overlap Select; use the user's Escape dismissal, not a forced DOM click.
  const tooltipBefore = await evaluate(page, `[...document.querySelectorAll('[role="tooltip"]')]
    .filter(node => node.getClientRects().length).map(node => node.textContent)`);
  await pressKey(page, 'Escape');
  note('review-palette-entry', { version, detailsDismissal, tooltipBefore });
  const armedManipulation = gestureRoot
    ? await driveArmedManipulation(page, gestureRoot, version)
    : null;
  const workspaceReturn = walkthrough
    ? await driveReviewContinuity(page, walkthrough.fixture, walkthrough.draft, walkthrough.selectedTaskKey) : null;
  const beforeReturn = {
    comments: await evaluate(page, `[...document.querySelectorAll('button')]
      .find((node) => /^Comments \\(2\\)$/.test(node.innerText.trim()))?.innerText.trim()`),
    frame: await evaluate(page, `({
      width:document.querySelector('.dude-review-frame')?.clientWidth,
      height:document.querySelector('.dude-review-frame')?.clientHeight
    })`),
  };
  assert.equal(beforeReturn.comments, 'Comments (2)');
  await click(page, button('Back'));
  // Pressing Back focuses it first; the product returns focus in its next
  // effect, so read that settled focus rather than the press itself.
  const returnFocus = await until(() => evaluate(page, `(() => {
    const text = document.activeElement?.innerText.trim()
      || document.activeElement?.getAttribute('aria-label') || null;
    return ['Open in Review', 'Inbox'].includes(text) ? text : null;
  })()`), `installed Review ${version} return focus`);
  assert.ok(['Open in Review', 'Inbox'].includes(returnFocus));
  await click(page, button('Open in Review'));
  await visible(page, 'Comments (2)');
  const afterReturn = {
    frame: await evaluate(page, `({
      width:document.querySelector('.dude-review-frame')?.clientWidth,
      height:document.querySelector('.dude-review-frame')?.clientHeight
    })`),
    browsing: expectedBrowsingNumber ? true : null,
  };
  assert.deepEqual(afterReturn.frame, beforeReturn.frame,
    `installed Review ${version} keeps its pinned frame across return`);
  if (expectedBrowsingNumber) assert.equal(afterReturn.browsing, true);
  const workingScreenshot = await screenshot(page, `installed-review-${version.toLowerCase()}-working`);
  const respondBefore = await evaluate(page, `performance.getEntriesByType('resource')
    .filter((entry) => entry.name.endsWith('/api/needs-you/respond')).length`);
  // Send names its screens and asks once.
  await click(page, button('Send annotations'));
  const confirm = `[...document.querySelectorAll('[role="alertdialog"] button')].find((node) => node.innerText.trim() === 'Send annotations')`;
  await until(() => evaluate(page, `Boolean(${confirm})`), `installed Review ${version} Send question`);
  await evaluate(page, `(() => { const node = ${confirm}; node.click(); node.click(); })()`);
  const respondAfter = await until(() => evaluate(page, `(() => {
    const count = performance.getEntriesByType('resource')
      .filter((entry) => entry.name.endsWith('/api/needs-you/respond')).length;
    return count > ${respondBefore} ? count : null;
  })()`), `installed Review ${version} response request`);
  assert.equal(respondAfter, respondBefore + 1,
    'double activation still issues exactly one response request');
  return {
    version,
    comment,
    detailsDismissal,
    armedManipulation,
    workspaceReturn,
    beforeReturn,
    afterReturn,
    returnFocus,
    workingScreenshot,
    respondBefore,
    respondAfter,
  };
}

/** @param {Cdp} page @param {string|null} [expectedBrowsingNumber] */
async function driveApproval(page, expectedBrowsingNumber = null) {
  const prompt = 'Approve exact installed revision C';
  await visible(page, prompt);
  await click(page, `[...document.querySelectorAll('button')].find((node) =>
    node.innerText.includes(${JSON.stringify(prompt)}) && node.getClientRects().length)`);
  if (expectedBrowsingNumber) {
    assert.equal(await evaluate(page, `document.querySelector('header [aria-label^="Find work"]')
      ?.getAttribute('aria-label')?.includes(${JSON.stringify(expectedBrowsingNumber)})`), true,
    'installed approval keeps the independent browsing selection');
    assert.equal(await evaluate(page, `document.querySelector('[aria-label="Request scope"]')
      ?.textContent.includes(${JSON.stringify(SPEC_PATH)})`), true,
    'installed approval names its actual request scope');
  }
  assert.equal(await evaluate(page, `${field('I approve the exact revision I reviewed.')}.getAttribute('aria-checked') === 'true'`), false);
  assert.equal(await evaluate(page, `${button('Approve this revision')}.disabled`), true);
  await click(page, button('Open in Review'));
  await reviewPlays(page, 'installed revision C viewed');
  await click(page, button('Back'));
  assert.equal(await evaluate(page, `${field('I approve the exact revision I reviewed.')}.getAttribute('aria-checked') === 'true'`), false);
  await click(page, field('I approve the exact revision I reviewed.'));
  await click(page, button('Approve this revision'));
  await visible(page, 'Awaiting acknowledgment');
  await visible(page, 'The owner confirmed application');
  return { screenshot: await screenshot(page, 'installed-review-c-approved') };
}

/* =====================================================================================
 * 072 Canvas bundle update, installed-host acceptance (T003).
 *
 * The real Dude extension, loaded by the installed CLI in a disposable consumer, replaces
 * its own deployed files through the Canvas update route. The upstream is an ordinary
 * tagged Git repository built from the current workspace bytes with the release builder,
 * so the consumer's release already carries the update capability and the engine's staging
 * contract. v1.1.0 is a real change: five files of the running extension, including the
 * update controller and its action child, replaced; one skill added; one removed; and the
 * version bumped. Nothing here contacts a network or writes this checkout.
 * ================================================================================== */
const UPGRADE_FROM = 'v1.0.0';
const UPGRADE_TO = 'v1.1.0';
/** The next release, whose bundle check waits for the driver (see UPGRADE_HELD_LINT). */
const UPGRADE_HELD_TO = 'v1.2.0';
/** The release after it, whose bundle check also finds one new failure once it is in place. */
const UPGRADE_BROKEN_TO = 'v1.3.0';
const UPGRADE_MANIFEST = '.dude/metadata/bundle-manifest.md';
const UPGRADE_LOG = '.dude/metadata/upgrade-log.md';
const UPGRADE_ENTRY = '.github/extensions/dude/extension.mjs';
const UPGRADE_CONTROLLER = '.github/extensions/dude/lib/bundle-upgrade.mjs';
const UPGRADE_CHILD = '.github/extensions/dude/lib/upgrade-action.mjs';
const UPGRADE_BUNDLE = '.github/extensions/dude/ui/assets/app.js';
const UPGRADE_NOTICE = '.github/extensions/dude/ui/review/NOTICE.txt';
const UPGRADE_ADDED = '.github/skills/dude-fixture-added/SKILL.md';
const UPGRADE_RETIRED = '.github/skills/dude-retired/SKILL.md';
const UPGRADE_LINT = '.github/skills/dude-lint/lint.mjs';
const UPGRADE_LINT_REAL = '.github/skills/dude-lint/lint-real.mjs';
const UPGRADE_BROKEN_SKILL = '.github/skills/dude-broken/SKILL.md';
/** What a process that loads the replaced entry module leaves in its temporary folder. */
const UPGRADE_LOADED_MARKER = 'dude-release-loaded.txt';
/** The files of the running extension that v1.1.0 replaces, controller and child included. */
const UPGRADE_REPLACED = Object.freeze([
  UPGRADE_ENTRY, UPGRADE_CONTROLLER, UPGRADE_CHILD, UPGRADE_BUNDLE, UPGRADE_NOTICE,
]);
/** Every interface asset an old server serves until its write gate closes. */
const UPGRADE_ASSET_ROUTES = Object.freeze([
  '/assets/app.css', '/assets/app.js', '/assets/app.js.LEGAL.txt', '/assets/pele.js', '/assets/viewer.js',
  '/review/engine.mjs', '/review/geometry.mjs',
  '/review/shapes.mjs', '/review/inspector.mjs', '/review/panel.mjs', '/review/capture.mjs',
  '/review/bridge.mjs', '/review/image-editor.mjs', '/review/styles.css', '/review/NOTICE.txt',
]);
/** Every workspace-changing POST an old server refuses at its write gate, before it reads a body. */
const UPGRADE_GATED_POSTS = Object.freeze([
  '/api/packs/action', '/api/packs/sources', '/api/imports/request', '/api/needs-you/respond',
  '/api/needs-you/capture-receipt', '/api/needs-you/capture', '/api/needs-you/review/open',
  '/api/needs-you/review/save', '/api/needs-you/review/seal',
]);
const UPGRADE_BROKEN_FILE = '---\nname: "dude-wrong"\ndescription: "Use when testing a fixture failure."\n---\n\n# Broken\n';
const UPGRADE_RETIRED_FILE = '---\nname: "dude-retired"\ndescription: "Use when testing a retired fixture skill."\n---\n\n# Retired\n';
const UPGRADE_ADDED_FILE = '---\nname: "dude-fixture-added"\ndescription: "Use when testing an added fixture skill."\n---\n\n# Added\n';
/**
 * A release whose bundle check waits for the driver, then runs the unchanged check and reports exactly
 * what it reports. Each run marks beside the consumer that it is waiting and goes only when the driver
 * lets that run go, for at most 60 seconds. The file the update adds tells the run after writing from
 * the one before. Only the wait is the fixture's: the verdict stays the real linter's, which is what
 * makes the moment after every file is written, and before the check decides, a window the driver can
 * act in rather than race.
 */
const UPGRADE_HELD_LINT = `#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(process.argv[2] || '.');
const run = fs.existsSync(path.join(root, ${JSON.stringify(UPGRADE_ADDED)})) ? 'after' : 'before';
const marker = (name) => path.join(path.dirname(root), path.basename(root) + '.' + run + '-' + name);
fs.writeFileSync(marker('waiting'), '');
for (let waited = 0; waited < 60000 && !fs.existsSync(marker('go')); waited += 20) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
}
const real = spawnSync(process.execPath, [fileURLToPath(new URL('./lint-real.mjs', import.meta.url)), ...process.argv.slice(2)], {
  encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024,
});
process.stdout.write(real.stdout);
process.stderr.write(real.stderr);
process.exit(real.status ?? 1);
`;

/** @param {string} cwd @param {...string} args */
function upgradeGit(cwd, ...args) {
  const result = command('git', args, { cwd, windowsHide: true, timeout: 120_000 });
  assert.equal(result.exitCode, 0, `git ${args.join(' ')} in ${cwd}\n${result.stdout}${result.stderr}`);
  // Only the end is trimmed: a status line's first column may be a space.
  return result.stdout.trimEnd();
}

/** A new repository on main with its own identity and no line-ending conversion. @param {string} root */
function upgradeRepository(root) {
  upgradeGit(path.dirname(root), 'init', '-q', '-b', 'main', root);
  for (const [name, value] of [['user.name', 'Update Fixture'], ['user.email', 'update-fixture@example.invalid'],
    ['core.autocrlf', 'false'], ['commit.gpgsign', 'false']]) upgradeGit(root, 'config', name, value);
}

/** @param {string} root @param {string} message */
function upgradeCommit(root, message) {
  upgradeGit(root, 'add', '-A');
  upgradeGit(root, 'commit', '-q', '-m', message);
}

/** Rewrite only the manifest's fenced JSON payload. @param {string} root @param {Record<string, string>} payload */
function upgradeManifest(root, payload) {
  const file = path.join(root, ...UPGRADE_MANIFEST.split('/'));
  const current = fs.readFileSync(file, 'utf8');
  const next = current.replace(/```json\r?\n[\s\S]*?\r?\n```/,
    () => `\`\`\`json\n${JSON.stringify(payload, null, 2)}\n\`\`\``);
  assert.notEqual(next, current);
  fs.writeFileSync(file, next);
}

/**
 * The fixture's appendix to each file v1.1.0 replaces, in that file's own syntax. Only the entry module
 * changes what a process does: one that loads it says so in its temporary folder, so a new session shows
 * that it loaded the replaced module and the old one, which never reloads it, shows that it did not.
 * @param {string} relative
 */
function upgradeAppendix(relative) {
  if (relative === UPGRADE_ENTRY) {
    return [
      '',
      `// Dude ${UPGRADE_TO} release fixture: this entry module was replaced while ${UPGRADE_FROM} was loaded.`,
      `// A process that loads it says so in its temporary folder, which no ${UPGRADE_FROM} process does.`,
      '{',
      "  const [{ writeFileSync }, { join }, { tmpdir }] = await Promise.all([import('node:fs'), import('node:path'), import('node:os')]);",
      `  writeFileSync(join(tmpdir(), '${UPGRADE_LOADED_MARKER}'), '${UPGRADE_TO}\\n');`,
      '}',
      '',
    ].join('\n');
  }
  return relative.endsWith('.txt') ? `\nDude ${UPGRADE_TO} release fixture\n`
    : relative.endsWith('.js') ? `\n/* Dude ${UPGRADE_TO} release fixture */\n`
      : `\n// Dude ${UPGRADE_TO} release fixture: replaced while ${UPGRADE_FROM} was loaded.\n`;
}

/**
 * The change set the engine must report for a consumer on v1.0.0 that updates to `tag`, written by
 * hand from what the fixture changes, never read back from the product, in the engine's order.
 * @param {string} tag
 */
function expectedUpgradeChanges(tag) {
  /** @type {{ path: string, group: string, pack: null, op: string }[]} */
  const changes = [
    { path: UPGRADE_MANIFEST, group: 'metadata', pack: null, op: 'replace' },
    { path: UPGRADE_LOG, group: 'metadata', pack: null, op: 'add' },
    ...UPGRADE_REPLACED.map((relative) => ({ path: relative, group: 'core', pack: null, op: 'replace' })),
    { path: UPGRADE_ADDED, group: 'core', pack: null, op: 'add' },
    { path: UPGRADE_RETIRED, group: 'core', pack: null, op: 'remove' },
  ];
  if (tag !== UPGRADE_TO) {
    changes.push({ path: UPGRADE_LINT, group: 'core', pack: null, op: 'replace' },
      { path: UPGRADE_LINT_REAL, group: 'core', pack: null, op: 'add' });
  }
  if (tag === UPGRADE_BROKEN_TO) changes.push({ path: UPGRADE_BROKEN_SKILL, group: 'core', pack: null, op: 'add' });
  return changes.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/**
 * The ordinary tagged upstream and the consumer template, built once from the current source.
 * v1.0.0 is the finished release plus one retired fixture skill; a consumer on it runs the new
 * extension. v1.1.0, an annotated tag, is the real change and the version bump. The two later
 * releases are published only when a case needs them (`publishUpgradeRelease`), after the cases
 * that must see v1.1.0 as the latest. The template carries what an update must never touch: an
 * uncommitted edit, a staged file, an untracked file, and a defined workflow record.
 * @param {string} base a short folder under this run
 */
function buildUpgradeFixture(base) {
  fs.mkdirSync(base, { recursive: true });
  const upstream = path.join(base, 'up');
  const source = pathToFileURL(upstream).href;
  buildRelease({ repoRoot: ROOT, outDir: upstream, ref: UPGRADE_FROM });
  const canonical = parseManifestDocument(
    fs.readFileSync(path.join(upstream, ...UPGRADE_MANIFEST.split('/'))), 'upgrade fixture manifest').data;
  write(upstream, UPGRADE_RETIRED, UPGRADE_RETIRED_FILE);
  upgradeRepository(upstream);
  upgradeCommit(upstream, `release ${UPGRADE_FROM}`);
  upgradeGit(upstream, 'tag', UPGRADE_FROM);

  const template = path.join(base, 'tpl');
  fs.cpSync(upstream, template, {
    recursive: true,
    filter: (from) => path.relative(upstream, from).split(path.sep)[0] !== '.git',
  });
  upgradeManifest(template, { source_repo: source, source_ref: 'latest', installed_ref: UPGRADE_FROM });
  write(template, 'README.md', '# Consumer project\n');
  write(template, 'src/app.js', 'export const answer = 42;\n');
  write(template, '.dude/ideas/001-consumer-notes.md', [
    '---', 'title: Consumer notes', 'slug: consumer-notes', 'status: defined',
    'spec_path: .dude/specs/001-consumer-notes/spec.md', '---', '',
    '## Idea', '', 'Keep one workflow record the update must not touch.', '',
    '## Coordinator Log', '', '- 2026-10-01T00:00:00Z - Synthetic consumer workflow fixture created.', '',
  ].join('\n'));
  write(template, '.dude/specs/001-consumer-notes/spec.md', '# Consumer notes\n');
  write(template, '.dude/specs/001-consumer-notes/tasks.md', [
    '<!-- audit log: .dude/ideas/001-consumer-notes.md#coordinator-log -->', '# Tasks', '',
    '- [~] T001@c0ffee01 [P] [Shared] Consumer workflow task the update must not touch.', '',
  ].join('\n'));
  upgradeRepository(template);
  upgradeCommit(template, `consumer on ${UPGRADE_FROM}`);
  write(template, 'src/app.js', 'export const answer = 43; // uncommitted local edit\n');
  write(template, 'staged-notes.md', 'staged before the update\n');
  upgradeGit(template, 'add', 'staged-notes.md');
  write(template, 'scratch/todo.txt', 'untracked local file\n');
  const lint = command(process.execPath, [path.join(template, '.github/skills/dude-lint/lint.mjs'), template],
    { windowsHide: true });
  assert.equal(lint.exitCode, 0, `the consumer must start lint-clean:\n${lint.stdout}`);

  for (const relative of UPGRADE_REPLACED) {
    write(upstream, relative, Buffer.concat([fs.readFileSync(path.join(upstream, ...relative.split('/'))),
      Buffer.from(upgradeAppendix(relative))]));
  }
  write(upstream, UPGRADE_ADDED, UPGRADE_ADDED_FILE);
  fs.rmSync(path.join(upstream, ...path.posix.dirname(UPGRADE_RETIRED).split('/')), { recursive: true });
  upgradeManifest(upstream, { ...canonical, installed_ref: UPGRADE_TO });
  upgradeCommit(upstream, `release ${UPGRADE_TO}`);
  upgradeGit(upstream, 'tag', '-a', UPGRADE_TO, '-m', `Release ${UPGRADE_TO}`);

  /** @param {string[]} files the target's bytes, by SHA-256 */
  const hashes = (files) => Object.fromEntries(files.map((relative) => [
    relative, sha256(fs.readFileSync(path.join(upstream, ...relative.split('/')))),
  ]));
  const fixture = {
    base, upstream, source, template, canonical,
    /** The target's bytes for every file it writes, by release tag. */
    targets: { [UPGRADE_TO]: hashes([...UPGRADE_REPLACED, UPGRADE_ADDED]) },
    published: /** @type {string[]} */ ([UPGRADE_FROM, UPGRADE_TO]),
    tags: upgradeGit(upstream, 'tag', '--list').split('\n'),
  };
  return fixture;
}

/**
 * Publish the next release into the upstream: v1.2.0 holds its bundle check (the real one, behind the
 * wait), and v1.3.0 adds one skill the real check fails. Each is one commit past the one before.
 * @param {ReturnType<typeof buildUpgradeFixture>} fixture
 * @param {string} tag
 */
function publishUpgradeRelease(fixture, tag) {
  assert.ok([UPGRADE_HELD_TO, UPGRADE_BROKEN_TO].includes(tag));
  if (tag === UPGRADE_BROKEN_TO && !fixture.published.includes(UPGRADE_HELD_TO)) publishUpgradeRelease(fixture, UPGRADE_HELD_TO);
  assert.equal(fixture.published.includes(tag), false, `${tag} is published once`);
  const { upstream } = fixture;
  if (tag === UPGRADE_HELD_TO) {
    fs.renameSync(path.join(upstream, ...UPGRADE_LINT.split('/')), path.join(upstream, ...UPGRADE_LINT_REAL.split('/')));
    write(upstream, UPGRADE_LINT, UPGRADE_HELD_LINT);
  } else {
    write(upstream, UPGRADE_BROKEN_SKILL, UPGRADE_BROKEN_FILE);
  }
  upgradeManifest(upstream, { ...fixture.canonical, installed_ref: tag });
  upgradeCommit(upstream, `release ${tag}`);
  upgradeGit(upstream, 'tag', tag);
  fixture.published.push(tag);
  fixture.tags = upgradeGit(upstream, 'tag', '--list').split('\n');
  const files = [...UPGRADE_REPLACED, UPGRADE_ADDED, UPGRADE_LINT, UPGRADE_LINT_REAL,
    ...(tag === UPGRADE_BROKEN_TO ? [UPGRADE_BROKEN_SKILL] : [])];
  fixture.targets[tag] = Object.fromEntries(files.map((relative) => [
    relative, sha256(fs.readFileSync(path.join(upstream, ...relative.split('/')))),
  ]));
}

/** One disposable consumer: a copy of the template, uncommitted and staged state included. @param {ReturnType<typeof buildUpgradeFixture>} fixture @param {string} name */
function newUpgradeConsumer(fixture, name) {
  const root = path.join(fixture.base, name);
  fs.cpSync(fixture.template, root, { recursive: true });
  return root;
}

/** Every regular file below a consumer except Git's own folder, by relative path with its SHA-256. @param {string} root */
function upgradeTree(root) {
  /** @type {Record<string, string>} */
  const files = {};
  const visit = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!(directory === root && entry.name === '.git')) visit(absolute);
      } else if (entry.isFile()) files[path.relative(root, absolute).split(path.sep).join('/')] = hashFile(absolute);
    }
  };
  visit(root);
  return files;
}

/**
 * What an update changed between two trees, by the exact paths.
 * @param {Record<string, string>} before @param {Record<string, string>} after
 */
function upgradeDelta(before, after) {
  const paths = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  return {
    added: paths.filter((relative) => before[relative] === undefined),
    removed: paths.filter((relative) => after[relative] === undefined),
    changed: paths.filter((relative) => before[relative] !== undefined && after[relative] !== undefined
      && before[relative] !== after[relative]),
  };
}

/**
 * HEAD, branch, index content and staged paths: what an update must never move. The index is
 * compared by `ls-files -s`, not by its file, which a status read may rewrite without changing it.
 * @param {string} root
 */
function upgradeGitState(root) {
  return {
    head: upgradeGit(root, 'rev-parse', 'HEAD'),
    branch: upgradeGit(root, 'symbolic-ref', '--short', 'HEAD'),
    index: sha256(upgradeGit(root, 'ls-files', '-s')),
    staged: upgradeGit(root, 'diff', '--cached', '--name-only').split('\n').filter(Boolean),
    status: upgradeGit(root, '--no-optional-locks', 'status', '--porcelain=v1', '--untracked-files=all')
      .split('\n').map((line) => line.trimEnd()).filter(Boolean).sort(),
  };
}

/** A model that nobody may call: an update starts no agent turn, so any request is recorded as the failure. @param {string} label */
function createSilentModel(label) {
  const state = { requests: 0, modelError: /** @type {string|null} */ (null) };
  const server = http.createServer((req, res) => {
    state.requests += 1;
    state.modelError = `the ${label} host asked the model for a turn, which an update never does`;
    note(`${label}-model-refusal`, { error: state.modelError });
    req.resume();
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: `Bounded 072 ${label} fixture has no turn` } }));
  });
  server.requestTimeout = 10_000;
  server.headersTimeout = 10_000;
  return { server, state };
}

/**
 * Every process on the machine with its parent and full command line, from the OS table: CIM on
 * Windows, `ps` elsewhere.
 * @returns {{ pid: number, ppid: number, name: string, commandLine: string }[]}
 */
function listProcesses() {
  if (WINDOWS) {
    const result = windowsQuery('Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine '
      + '| ConvertTo-Json -Compress');
    assert.ok(result.exitCode === 0 && !result.error, `Windows process table unavailable: ${result.error ?? result.stderr}`);
    const rows = JSON.parse(result.stdout || '[]');
    return (Array.isArray(rows) ? rows : [rows]).map((row) => ({
      pid: Number(row.ProcessId), ppid: Number(row.ParentProcessId), name: String(row.Name ?? ''),
      commandLine: String(row.CommandLine ?? ''),
    }));
  }
  const result = command('/bin/ps', ['-axo', 'pid=,ppid=,command=']);
  assert.equal(result.exitCode, 0, `process table unavailable: ${result.error ?? result.stderr}`);
  return result.stdout.split('\n').map((line) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line)).filter(Boolean)
    .map((match) => ({ pid: Number(match[1]), ppid: Number(match[2]), name: path.basename(match[3].split(' ')[0]), commandLine: match[3] }));
}

/**
 * The processes whose command line names one of these folders, in either slash form: whatever this
 * run started under them, such as a host, the update child, Git, a browser, or a lock holder.
 * @param {string[]} folders
 */
function ownedProcesses(folders) {
  const normal = (value) => value.replaceAll('\\', '/').toLowerCase();
  const names = folders.map(normal);
  return listProcesses()
    .filter((row) => row.pid !== process.pid && names.some((folder) => normal(row.commandLine).includes(folder)))
    .map(({ pid, ppid, name, commandLine }) => ({ pid, ppid, name, commandLine: commandLine.slice(0, 300) }));
}

/**
 * Wait for every process named under these folders to stop; what remains after the window is a leftover.
 * @param {string[]} folders @param {number} [ms]
 */
async function leftoverProcesses(folders, ms = 20_000) {
  const end = Date.now() + ms;
  for (;;) {
    const left = ownedProcesses(folders);
    if (left.length === 0 || Date.now() >= end) return left;
    await delay(500);
  }
}

/**
 * The newest stable release an upstream lists, by Git's own protocol and the shared release rule: the
 * oracle for the release check, which does not use the product.
 * @param {string} source
 */
function upgradeLatestRelease(source) {
  const listed = command('git', ['ls-remote', '--tags', '--', source], {
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    windowsHide: true,
  });
  assert.equal(listed.exitCode, 0, `git ls-remote could not list ${source}: ${listed.error ?? listed.stderr}`);
  /** @type {Set<string>} */
  const tags = new Set();
  for (const line of listed.stdout.split(/\r?\n/)) {
    const match = /^[0-9a-f]{40}\trefs\/tags\/([^^\s]+)(?:\^\{\})?$/.exec(line);
    if (match) tags.add(match[1]);
  }
  const tag = pickLatestReleaseTag([...tags]);
  assert.ok(tag, `${source} lists no stable release tag`);
  return tag;
}

/** Added, replaced and removed counts by group, from a change list. @param {{ group: string, op: string }[]} changes */
function upgradeCounts(changes) {
  const counts = {
    core: { added: 0, replaced: 0, removed: 0 },
    metadata: { added: 0, replaced: 0, removed: 0 },
    packs: {},
  };
  for (const change of changes) {
    counts[/** @type {'core' | 'metadata'} */ (change.group)][
      /** @type {'added' | 'replaced' | 'removed'} */ ({ add: 'added', replace: 'replaced', remove: 'removed' }[change.op])
    ] += 1;
  }
  return counts;
}

/** The update state, as the browser reads it. @param {string} canvasUrl */
async function readUpdates(canvasUrl) {
  const response = await fetch(new URL('/api/updates', canvasUrl), { signal: AbortSignal.timeout(10_000) });
  assert.equal(response.status, 200, `GET /api/updates answered ${response.status}`);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  return response.json();
}

/** One closed update action, from the Canvas's own origin. @param {string} canvasUrl @param {unknown} body */
const postUpdate = (canvasUrl, body) => postCanvas(canvasUrl, '/api/updates/action', body);

/**
 * @param {string} canvasUrl @param {(state: any) => boolean} predicate @param {string} label @param {number} [ms]
 */
function untilUpdates(canvasUrl, predicate, label, ms = 120_000) {
  return until(async () => {
    const state = await readUpdates(canvasUrl);
    return predicate(state) ? state : null;
  }, label, ms);
}

/**
 * The gate and phase the server reported, in order, as the real page was told them: the page's own reads of
 * the update state and its answer to OK, which the product makes on its `updates` events and at OK and never
 * on a timer. One read of the driver's own, before OK, starts the list. It is made by listening, never by
 * polling: every state read opens the bundle manifest, a Windows rename over a file that is open fails with
 * EPERM, and the update replaces that very file at its start and puts it back at its end, so a poll could turn
 * a clean update into a restored one. The page's reads fall at OK and at each phase change, which no rename
 * waits for. Every use ends in a `finally`, which puts the page's `fetch` back.
 * @param {Cdp} page @param {string} canvasUrl
 */
async function watchUpdatePhases(page, canvasUrl) {
  /** @type {{ gate: string, phase: string | null, installedRef: string | null }[]} */
  const seen = [];
  /** @param {{ gate: string, phase: string | null, installedRef: string | null }} row */
  const add = (row) => {
    const last = seen.at(-1);
    if (!last || last.gate !== row.gate || last.phase !== row.phase) seen.push(row);
  };
  const before = await readUpdates(canvasUrl);
  add({ gate: before.gate, phase: before.update?.phase ?? null, installedRef: before.installation.installedRef });
  // Each answer is copied as it arrives; an older answer never replaces a newer one, as the page itself decides.
  await evaluate(page, `(() => {
    if (window.__upgradeFetch) return;
    window.__upgradeFetch = window.fetch;
    window.__upgradeStates = [];
    let calls = 0, adopted = 0;
    window.fetch = (input, init) => {
      const turn = ++calls;
      const answer = window.__upgradeFetch.call(window, input, init);
      answer.then((response) => {
        try {
          const path = new URL(typeof input === 'string' ? input : input.url, location.href).pathname;
          if (path !== '/api/updates' && path !== '/api/updates/action') return;
          response.clone().json().then((state) => {
            if (typeof state?.gate !== 'string' || turn < adopted) return;
            adopted = turn;
            window.__upgradeStates.push({ gate: state.gate, phase: state.update?.phase ?? null,
              installedRef: state.installation?.installedRef ?? null });
          }, () => {});
        } catch { /* an answer that cannot be copied is not an observation */ }
      }, () => {});
      return answer;
    };
  })()`);
  let stopped = false;
  return {
    seen,
    keys: () => seen.map((row) => `${row.gate}/${row.phase}`),
    /** Puts the page's fetch back and takes what the page was told; calling it again is harmless. */
    stop: async () => {
      if (stopped) return;
      stopped = true;
      try {
        const told = await evaluate(page, `(() => {
          if (window.__upgradeFetch) { window.fetch = window.__upgradeFetch; delete window.__upgradeFetch; }
          return window.__upgradeStates ?? [];
        })()`);
        for (const row of told) add(row);
      } catch {
        // A page that is gone has told all it will.
      }
    },
  };
}

/**
 * A disposable consumer on its own installed host, which never has an agent turn: the model server
 * refuses every request and counts it. `root` is a new copy of the template unless a consumer that an
 * earlier session updated is given, as the next session of the same project.
 * @param {ReturnType<typeof buildUpgradeFixture>} fixture
 * @param {string} name
 * @param {string} [root]
 */
async function startUpgradeSession(fixture, name, root = newUpgradeConsumer(fixture, name)) {
  const model = createSilentModel(name);
  modelServers.push(model.server);
  const modelUrl = await listen(model.server);
  const data = path.join(RUN, `${name}-runtime`);
  const before = { tree: upgradeTree(root), git: upgradeGitState(root) };
  const host = await createInstalledHost({ root, data, modelUrl, caseName: name, ownedTemporary: true });
  hosts.push(host);
  // The folder the product writes its update roots and a loaded module's marker to is the one the probes read.
  const temporary = hostTemporary(data);
  assert.deepEqual([host.record.childEnvironment.TEMP, host.record.childEnvironment.TMP, host.record.childEnvironment.TMPDIR],
    [temporary, temporary, temporary], `${name}: the host's temporary folder is its own`);
  return {
    name, root, data, model, host, before,
    canvasUrl: host.record.canvas.url,
    extension: { ...host.record.extension, process: host.record.extensionProcess },
    startedAt: Date.now(),
  };
}

/** @param {Awaited<ReturnType<typeof startUpgradeSession>>} session */
async function closeUpgradeSession(session) {
  await closeInstalledHost(session.host);
  await closeServer(session.model.server);
}

/**
 * Whether the extension this session started is still the very process that runs: its entry in the
 * host's own list, and its process by pid and parent, and by start time where the OS table gives one
 * (Windows does; elsewhere both are absent and equal). An update never restarts it.
 * @param {Awaited<ReturnType<typeof startUpgradeSession>>} session
 */
async function observeExtension(session) {
  const listing = await session.host.session.rpc.extensions.list();
  const entry = listing.extensions.find((/** @type {any} */ candidate) => candidate.id === 'project:dude');
  const live = entry?.pid ? processRow(entry.pid) : null;
  const first = session.extension.process;
  return {
    status: entry?.status ?? null,
    pid: entry?.pid ?? null,
    sameProcess: Boolean(live && live.pid === first.pid && live.ppid === first.ppid && live.started === first.started),
    process: live,
  };
}

/** The update's own temporary roots in a host's own temporary folder: a preparation's, then an application's. @param {{ data: string }} session */
function upgradeRoots(session) {
  return fs.readdirSync(hostTemporary(session.data)).filter((name) => /^dude-(?:cu|up)-/.test(name)).sort();
}

/** Where this host's Canvas would save a preference, which a check must never create. @param {{ host: { record: any } }} session */
function upgradePreferenceFile(session) {
  return path.join(session.host.record.childEnvironment.COPILOT_HOME, 'extensions', 'dude', 'artifacts', 'canvas-preferences.json');
}

/**
 * An update is no agent turn: the model was never called, the session received no message and ran no
 * tool, and Needs you holds no request, capture or import.
 * @param {Awaited<ReturnType<typeof startUpgradeSession>>} session
 */
async function observeNoAgentTurn(session) {
  const events = { ...session.host.record.events };
  assert.deepEqual([session.model.state.requests, session.model.state.modelError], [0, null],
    `${session.name}: the model was never called`);
  const turns = UPGRADE_TURN_EVENTS.filter((type) => (events[type] ?? 0) > 0);
  assert.deepEqual(turns, [], `${session.name}: the session ran no turn`);
  const toolPermissions = session.host.record.permissions.filter((entry) => entry.kind !== 'extension-launch');
  assert.equal(toolPermissions.length, 0, `${session.name}: no tool asked for permission`);
  assert.ok(session.host.record.permissions.every((entry) => entry.kind === 'extension-launch' && entry.toolName === null),
    `${session.name}: only the host extension launch asked for permission`);
  const feed = await readNeedsYou(session.canvasUrl);
  assert.deepEqual([feed.requests.length, feed.captures.length, feed.importRequests?.length ?? 0], [0, 0, 0],
    `${session.name}: Needs you holds nothing`);
  return { modelRequests: session.model.state.requests, events, needsYou: { requests: 0, captures: 0, importRequests: 0 } };
}

/** The session events that only an agent turn, a message or a tool produces. */
const UPGRADE_TURN_EVENTS = Object.freeze([
  'user.message', 'assistant.turn_start', 'assistant.message', 'assistant.message_delta', 'assistant.turn_end',
  'tool.execution_start', 'tool.user_requested',
]);

/**
 * The inert server page an old Canvas gives a reload once an update is applying or has written.
 * @param {string} canvasUrl
 */
async function readInertPage(canvasUrl) {
  const response = await fetch(new URL('/', canvasUrl), { signal: AbortSignal.timeout(10_000) });
  const text = await response.text();
  return {
    status: response.status,
    cacheControl: response.headers.get('cache-control'),
    contentType: response.headers.get('content-type'),
    csp: response.headers.get('content-security-policy'),
    title: /<h1 id="handoff-title">([^<]*)<\/h1>/.exec(text)?.[1] ?? null,
    scripts: (text.match(/<script/gi) ?? []).length,
    namesBundle: /app\.js|\/assets\//i.test(text),
    text,
  };
}

/** The bytes an old server serves for each of its interface routes. @param {string} canvasUrl */
async function readServedAssets(canvasUrl) {
  /** @type {Record<string, { status: number, bytes: number, sha256: string }>} */
  const served = {};
  for (const route of UPGRADE_ASSET_ROUTES) {
    const response = await fetch(new URL(route, canvasUrl), { signal: AbortSignal.timeout(10_000) });
    const bytes = Buffer.from(await response.arrayBuffer());
    served[route] = { status: response.status, bytes: bytes.length, sha256: sha256(bytes) };
  }
  return served;
}

/**
 * The old server at its write gate. From the moment OK is admitted, every interface asset the update may
 * be replacing is a 404 and no replacement byte is served, every workspace-changing POST is refused
 * before it reads a body, and every further update action is refused. Reads that change nothing, such as
 * the update state, are still served. Refusals name the gate: `update_in_progress` while the update
 * applies, `new_session_required` once it has written.
 * @param {string} canvasUrl
 * @param {{ refusal: 'update_in_progress' | 'new_session_required', replaced?: Record<string, string> }} options
 */
async function observeOldServerGate(canvasUrl, { refusal, replaced = {} }) {
  const served = await readServedAssets(canvasUrl);
  const replacements = new Set(Object.values(replaced));
  for (const route of UPGRADE_ASSET_ROUTES) {
    assert.equal(served[route].status, 404, `${route} is not served at the write gate`);
    assert.equal(replacements.has(served[route].sha256), false, `${route} serves no replacement byte`);
  }
  const body = await (await fetch(new URL(UPGRADE_ASSET_ROUTES[0], canvasUrl), { signal: AbortSignal.timeout(10_000) })).json();
  assert.deepEqual(body, { error: 'Not found.' });
  /** @type {Record<string, { status: number, body: unknown }>} */
  const posts = {};
  for (const route of UPGRADE_GATED_POSTS) {
    posts[route] = await postCanvas(canvasUrl, route, {});
    assert.deepEqual(posts[route], { status: 409, body: { error: refusal } }, `${route} is refused at the write gate`);
  }
  /** @type {Record<string, { status: number, body: unknown }>} */
  const actions = {};
  for (const request of [{ op: 'check' }, { op: 'preview', includePacks: true }, { op: 'apply', id: '0'.repeat(32) }]) {
    actions[request.op] = await postUpdate(canvasUrl, request);
    assert.deepEqual(actions[request.op], { status: 409, body: { error: refusal } }, `${request.op} is refused at the write gate`);
  }
  actions.cancel = await postUpdate(canvasUrl, { op: 'cancel' });
  assert.deepEqual(actions.cancel, { status: 409, body: { error: 'too_late' } }, 'nothing cancels a write');
  const read = await readUpdates(canvasUrl);
  return { assetsServed: served, posts, actions, stateStillServed: read.gate };
}

/** What the Needs you notice says. @param {Cdp} page */
function upgradeNotice(page) {
  return evaluate(page, `(() => {
    const bar = document.querySelector('[data-update-notice]');
    if (!bar) return null;
    const words = (name) => (bar.getAttribute(name) ?? '').split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
    return { name: words('aria-labelledby'), description: words('aria-describedby'),
      buttons: [...bar.querySelectorAll('button')].map((node) => node.textContent) };
  })()`);
}

/** What About's Updates section and its facts say. @param {Cdp} page */
function upgradeAbout(page) {
  return evaluate(page, `(() => {
    const section = document.querySelector('[data-about-panel]:not([hidden]) [data-about-updates]');
    if (!section) return null;
    return {
      tone: section.querySelector('[data-update-status]')?.getAttribute('data-update-status'),
      line: section.querySelector('[data-update-line]')?.textContent,
      detail: section.querySelector('[data-update-detail]')?.textContent ?? null,
      time: section.querySelector('[data-update-detail] time')?.getAttribute('datetime') ?? null,
      actions: [...section.querySelectorAll('[data-update-actions] button')].map((node) => node.textContent),
      rows: [...document.querySelectorAll('[data-about-facts] > div')].map((row) => [
        row.querySelector('dt').textContent, row.querySelector('dd').textContent.replace(/\\s+/g, ' ').trim()]),
      footer: document.querySelector('footer[aria-label="Workspace status"] > span:last-child')?.textContent.trim(),
    };
  })()`);
}

/** What the update dialog shows, says, and offers. @param {Cdp} page */
function upgradeDialog(page) {
  return evaluate(page, `(() => {
    const dialog = document.querySelector('[data-update-dialog]');
    if (!dialog?.open) return null;
    const body = dialog.querySelector('[data-update-body]'), primary = dialog.querySelector('[data-update-primary]');
    const files = dialog.querySelector('[data-update-files]');
    return {
      phase: dialog.getAttribute('data-update-phase'), modal: dialog.matches(':modal'),
      name: document.getElementById(dialog.getAttribute('aria-labelledby'))?.textContent, busy: body?.getAttribute('aria-busy'),
      version: dialog.querySelector('[data-update-version]')?.textContent.replace(/\\s+/g, ' ').trim() ?? null,
      counts: [...dialog.querySelectorAll('[data-update-counts]')].map((section) => ({ heading: section.querySelector('h3').textContent,
        rows: [...section.querySelectorAll('dt')].map((term) => [term.textContent, term.nextElementSibling.textContent]) })),
      bars: [...body.querySelectorAll('[data-dude-notice]')].map((bar) => ({ title: bar.querySelector('[data-dude-notice-title]')?.textContent,
        lines: [...bar.querySelectorAll('[data-dude-notice-body] > div > *')].map((line) => line.tagName === 'UL'
          ? [...line.querySelectorAll('li')].map((item) => item.textContent) : line.textContent) })),
      details: [...body.querySelectorAll('details:not([data-update-files])')].map((node) => ({
        summary: node.querySelector('summary').textContent, text: node.querySelector('p')?.textContent })),
      files: files ? { summary: files.querySelector('summary').textContent,
        rows: [...files.querySelectorAll('li')].map((item) => [item.children[0].textContent, item.querySelector('code').textContent]) } : null,
      text: body?.innerText, cancel: dialog.querySelector('[data-update-cancel]')?.textContent ?? null,
      primary: primary ? { text: primary.textContent, disabled: primary.disabled } : null,
      closeDisabled: dialog.querySelector('[data-update-close]')?.disabled ?? null,
      live: dialog.querySelector('[data-update-live]')?.textContent,
    };
  })()`);
}

/** @param {Cdp} page @param {string} phase @param {number} [ms] */
function untilUpgradePhase(page, phase, ms = 120_000) {
  return until(async () => {
    const dialog = await upgradeDialog(page);
    return dialog?.phase === phase ? dialog : null;
  }, `the update dialog in ${phase}`, ms);
}

/** Inbox, where the notice sits under the page title. @param {Cdp} page */
async function openUpgradeNeedsYou(page) {
  await clickRailTab(page, 'needs');
}

/**
 * Settings > About with its Updates section settled: the facts and this session's check have both read.
 * @param {Cdp} page
 */
async function openUpgradeAbout(page) {
  await clickRailTab(page, 'settings');
  await click(page, `document.querySelector('[data-settings-section="about"]')`);
  await until(() => evaluate(page, `document.querySelector('[data-about-facts]')?.getAttribute('aria-busy') === 'false'`),
    'the About facts', 15_000);
  return until(async () => {
    const about = await upgradeAbout(page);
    return about && about.tone !== 'busy' ? about : null;
  }, 'settled About updates', 15_000);
}

/**
 * Record each phase the dialog shows, with whether it offered Cancel, from inside the page, so a phase
 * that lasts a fraction of a second is still seen. Returns the reader.
 * @param {Cdp} page
 */
async function recordUpgradePhases(page) {
  await evaluate(page, `(() => {
    window.__upgradeShown = [];
    const note = () => {
      const dialog = document.querySelector('[data-update-dialog]');
      const phase = dialog?.open ? dialog.getAttribute('data-update-phase') : null;
      if (window.__upgradeShown.at(-1)?.phase === phase) return;
      window.__upgradeShown.push({ phase, live: dialog?.querySelector('[data-update-live]')?.textContent ?? null,
        cancel: Boolean(dialog?.querySelector('[data-update-cancel]')),
        closeDisabled: dialog?.querySelector('[data-update-close]')?.disabled ?? null,
        primary: dialog?.querySelector('[data-update-primary]')?.textContent ?? null });
    };
    new MutationObserver(note).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
    note();
  })()`);
  return () => evaluate(page, 'window.__upgradeShown.filter((entry) => entry.phase)');
}

/**
 * What this page sent to the Canvas's update route, which Canvas request left the origin, and what threw.
 * @param {Cdp} page @param {string} canvasUrl
 */
function watchUpgradeRequests(page, canvasUrl) {
  const origin = new URL(canvasUrl).origin;
  /** @type {any[]} */
  const actions = [], errors = [];
  /** @type {string[]} */
  const foreign = [];
  const stops = [
    page.on('Network.requestWillBeSent', (event) => {
      let url;
      try { url = new URL(event.request.url); } catch { return; }
      if (url.origin === origin) {
        if (url.pathname === '/api/updates/action' && event.request.method === 'POST') actions.push(JSON.parse(event.request.postData));
      } else if (/^https?:$/.test(url.protocol) && !['127.0.0.1', 'localhost'].includes(url.hostname)) {
        foreign.push(event.request.url);
      }
    }),
    page.on('Runtime.exceptionThrown', (event) => errors.push(event)),
  ];
  return { actions, foreign, errors, stop: () => { for (const stop of stops) stop(); } };
}

/**
 * The held bundle check's markers beside one consumer (see UPGRADE_HELD_LINT): whether the run before or
 * after writing is waiting, and letting each go.
 * @param {string} root
 */
function heldUpgradeCheck(root) {
  /** @param {'before' | 'after'} run @param {string} name */
  const marker = (run, name) => path.join(path.dirname(root), `${path.basename(root)}.${run}-${name}`);
  return {
    /** @param {'before' | 'after'} run */
    waiting: (run) => fs.existsSync(marker(run, 'waiting')),
    /** @param {'before' | 'after'} run */
    go: (run) => fs.writeFileSync(marker(run, 'go'), ''),
    release() {
      for (const run of /** @type {const} */ (['before', 'after'])) fs.writeFileSync(marker(run, 'go'), '');
    },
  };
}

/**
 * A Windows process that holds one file open so that nothing can replace, rename or delete it while it is
 * held: .NET's FileShare.Read, which is how an indexer or a scanner holds a file and what Node never does,
 * because libuv shares every mode. It starts first and locks on command, so a lock lands within
 * milliseconds. The driver owns it and confirms that it stopped.
 */
function startLockHolder() {
  assert.ok(WINDOWS_POWERSHELL, 'a lock holder runs only on Windows');
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "[Console]::Out.WriteLine('ready'); [Console]::Out.Flush()",
    '$path = [Console]::In.ReadLine()',
    '$stream = [System.IO.File]::Open($path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::Read)',
    "[Console]::Out.WriteLine('locked'); [Console]::Out.Flush()",
    '$null = [Console]::In.ReadLine()',
    '$stream.Dispose()',
    "[Console]::Out.WriteLine('released'); [Console]::Out.Flush()",
  ].join('; ');
  const child = spawn(WINDOWS_POWERSHELL, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
    { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += `[stderr] ${chunk}`; });
  const closed = new Promise((resolve) => child.once('close', resolve));
  /** @param {string} word */
  const said = async (word) => {
    try {
      await until(() => output.includes(word), `the lock holder said ${word}`, 30_000);
    } catch (error) {
      throw new Error(`${safeError(error)}\nthe lock holder's output: ${output}`);
    }
  };
  return {
    pid: /** @type {number} */ (child.pid),
    ready: said('ready'),
    /** @param {string} file */
    async lock(file) {
      child.stdin.write(`${file}\n`);
      await said('locked');
    },
    async release() {
      if (child.exitCode === null) {
        child.stdin.write('release\n');
        await Promise.race([closed, delay(10_000)]);
      }
    },
    /** Whatever happened, no holder outlives its case. */
    async stop() {
      if (child.exitCode === null && child.signalCode === null) child.kill();
      await Promise.race([closed, delay(10_000)]);
      return { exitCode: child.exitCode, signal: child.signalCode, running: child.exitCode === null && child.signalCode === null };
    },
  };
}

/**
 * The first half of every failure case: the session's own check finds the release, the notice names it, and
 * the one dialog opens, prepares through the real extension, and shows the reviewed result.
 * @param {Cdp} page
 * @param {ReturnType<typeof buildUpgradeFixture>} fixture
 * @param {Awaited<ReturnType<typeof startUpgradeSession>>} session
 * @param {string} tag
 */
async function openUpgradePreview(page, fixture, session, tag) {
  assert.equal(upgradeLatestRelease(fixture.source), tag, 'Git itself names the newer release');
  const checked = await untilUpdates(session.canvasUrl, (state) => state.check !== null, 'the session-start check', 60_000);
  assert.deepEqual({ ...checked.check, checkedAt: null }, {
    status: 'update_available', installedRef: UPGRADE_FROM, availableRef: tag, releaseUrl: null, checkedAt: null, message: null,
  });
  await navigate(page, session.canvasUrl, 1440);
  await openUpgradeNeedsYou(page);
  const notice = await until(() => upgradeNotice(page), 'the update notice');
  assert.deepEqual(notice, { name: `Dude ${tag} is available`, description: `You have ${UPGRADE_FROM}.`, buttons: ['Review update', 'Later'] });
  await click(page, `document.querySelector('[data-update-review]')`);
  const ready = await untilUpgradePhase(page, 'ready', 180_000);
  const preview = (await readUpdates(session.canvasUrl)).update;
  const expected = expectedUpgradeChanges(tag);
  assert.deepEqual({ ...preview, id: null }, {
    phase: 'ready', includePacks: true, packChoice: null, id: null, fromRef: UPGRADE_FROM, toRef: tag, releaseUrl: null,
    branch: 'main', counts: upgradeCounts(expected), changes: expected, dirtyPaths: [],
    packs: { eligible: [], affected: [], unchanged: [], notSelected: [] },
  }, 'the reviewed result is exactly the change the fixture made');
  assert.equal(ready.files.summary, `Show files (${expected.length})`);
  assert.deepEqual(upgradeTree(session.root), session.before.tree, 'preparing changed no file');
  return { checked, ready, preview, expected };
}

/**
 * After an outcome that wrote, nothing runs again by itself: after a wait, the update state and the
 * project are exactly what they were, no update or check process runs, and no update root exists.
 * @param {Awaited<ReturnType<typeof startUpgradeSession>>} session
 * @param {any} state @param {Record<string, string>} tree @param {number} [ms]
 */
async function observeNoReplay(session, state, tree, ms = 4_000) {
  await delay(ms);
  assert.deepEqual(await readUpdates(session.canvasUrl), state, 'the update state did not change by itself');
  assert.deepEqual(upgradeTree(session.root), tree, 'the project did not change by itself');
  const running = ownedProcesses([session.root]).filter((row) => /upgrade-action\.mjs|dude-lint|lint(?:-real)?\.mjs/i.test(row.commandLine));
  assert.deepEqual(running, [], 'no update or check process runs after the outcome');
  assert.deepEqual(upgradeRoots(session), [], 'no update root remains');
  return { waitedMs: ms, updateProcesses: running.length };
}

/**
 * US1 and US5 in the installed host: the session-start check and its notice, About's status, one dialog,
 * Cancel before writing, one OK, the self-replacement, the old server's write gate, and a new session
 * that reads the installed target. The consumer updates from v1.0.0 to v1.1.0 through the real loaded
 * extension, which runs its own update controller, whose child replaces the controller and itself.
 * `evidence` is the manifest's own record of the case, filled as it goes so a failure keeps what it saw.
 * @param {ReturnType<typeof buildUpgradeFixture>} fixture
 * @param {Cdp} page
 * @param {string[]} cliVersions
 * @param {Record<string, any>} evidence
 */
async function runUpgradeSelfUpdate(fixture, page, cliVersions, evidence) {
  const started = Date.now();
  const session = await startUpgradeSession(fixture, 'upgrade-self');
  const { root, canvasUrl } = session;
  const expected = expectedUpgradeChanges(UPGRADE_TO);
  const target = fixture.targets[UPGRADE_TO];
  const trace = watchUpgradeRequests(page, canvasUrl);
  Object.assign(evidence, { session: session.name, root, data: session.data, extension: session.extension });
  /** @param {string} relative */
  const onDisk = (relative) => path.join(root, ...relative.split('/'));

  // What the old server serves before anything changes: exactly its deployed files.
  const servedBefore = await readServedAssets(canvasUrl);
  for (const route of UPGRADE_ASSET_ROUTES) {
    assert.equal(servedBefore[route].status, 200, `${route} is served before OK`);
    assert.equal(servedBefore[route].sha256, session.before.tree[`.github/extensions/dude/ui${route}`],
      `${route} is the deployed file`);
  }
  evidence.servedBefore = servedBefore;

  // (a) The session-start check, which the extension ran by itself once the session joined: the real
  // engine listed the real upstream's tags. Git's own protocol names the release it must have found.
  assert.equal(upgradeLatestRelease(fixture.source), UPGRADE_TO, 'Git itself names the newer release');
  const checked = await untilUpdates(canvasUrl, (state) => state.check !== null, 'the session-start check', 60_000);
  assert.deepEqual(checked.installation, { channel: 'latest', installedRef: UPGRADE_FROM, sourceRef: 'latest' });
  assert.equal(checked.runningRef, UPGRADE_FROM);
  assert.match(checked.check.checkedAt, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  assert.deepEqual({ ...checked.check, checkedAt: null }, {
    status: 'update_available', installedRef: UPGRADE_FROM, availableRef: UPGRADE_TO, releaseUrl: null, checkedAt: null, message: null,
  });
  assert.deepEqual(checked.notice, { installedRef: UPGRADE_FROM, availableRef: UPGRADE_TO, releaseUrl: null });
  assert.deepEqual([checked.checking, checked.update, checked.gate, checked.kept], [false, null, 'open', []]);
  assert.deepEqual(upgradeTree(root), session.before.tree, 'the session-start check changed no file');
  assert.equal(fs.existsSync(upgradePreferenceFile(session)), false, 'the check saved no preference');
  assert.deepEqual(upgradeRoots(session), [], 'the check made no temporary folder');
  evidence.check = checked;

  // The notice, under the Needs you title, and About's status: both come from that one check.
  await navigate(page, canvasUrl, 1440);
  await openUpgradeNeedsYou(page);
  const notice = await until(() => upgradeNotice(page), 'the update notice');
  assert.deepEqual(notice, {
    name: `Dude ${UPGRADE_TO} is available`, description: `You have ${UPGRADE_FROM}.`, buttons: ['Review update', 'Later'],
  });
  evidence.notice = { ...notice, screenshot: await screenshot(page, 'bundle-upgrade-notice') };
  const about = await openUpgradeAbout(page);
  assert.deepEqual({ tone: about.tone, line: about.line, time: about.time, actions: about.actions, footer: about.footer }, {
    tone: 'available', line: `Dude ${UPGRADE_TO} is available.`, time: checked.check.checkedAt,
    actions: [`Update to ${UPGRADE_TO}`, 'Check for updates'], footer: `About · Installed ${UPGRADE_FROM}`,
  });
  assert.deepEqual(about.rows, [['Dude version', UPGRADE_FROM], ['Author', 'Enrique Gonzalez'],
    ['Repository', INSTALLED_SOURCE_REPO], ['Update channel', 'Latest release']]);
  for (const version of cliVersions.filter(Boolean)) {
    assert.equal(JSON.stringify(about).includes(version), false, `About must not substitute installed CLI version ${version} for the recorded Dude release`);
  }
  evidence.about = { ...about, screenshot: await screenshot(page, 'bundle-upgrade-about') };
  await openUpgradeNeedsYou(page);
  await until(() => upgradeNotice(page), 'the notice again after About');

  // (b) One dialog: it opens at once, preparing, and the real extension's update child prepares in its own
  // temporary root. The project does not change while it prepares.
  const phasesShown = await recordUpgradePhases(page);
  await click(page, `document.querySelector('[data-update-review]')`);
  const preparing = await until(() => upgradeDialog(page), 'the update dialog');
  assert.deepEqual({ phase: preparing.phase, modal: preparing.modal, name: preparing.name, busy: preparing.busy,
    cancel: preparing.cancel, primary: preparing.primary },
  { phase: 'preparing', modal: true, name: 'Update Dude', busy: 'true', cancel: 'Cancel', primary: null });
  assert.match(preparing.text, /Nothing in your project changes until you select OK\./);
  const children = [];
  for (let attempt = 0; attempt < 8 && children.length === 0; attempt += 1) {
    if ((await upgradeDialog(page))?.phase !== 'preparing') break;
    children.push(...ownedProcesses([root]).filter((row) => /upgrade-action\.mjs/.test(row.commandLine)));
  }
  assert.equal(children.length > 0, true, 'the extension started an update child to prepare');
  assert.equal(children[0].ppid, session.extension.pid, 'the extension itself started the update child');
  evidence.preparing = { dialog: preparing, child: children[0] };
  const ready = await untilUpgradePhase(page, 'ready', 180_000);
  const preview = (await readUpdates(canvasUrl)).update;
  assert.match(preview.id, /^[0-9a-f]{32}$/);
  assert.deepEqual({ ...preview, id: null }, {
    phase: 'ready', includePacks: true, packChoice: null, id: null, fromRef: UPGRADE_FROM, toRef: UPGRADE_TO, releaseUrl: null,
    branch: 'main', counts: upgradeCounts(expected), changes: expected, dirtyPaths: [],
    packs: { eligible: [], affected: [], unchanged: [], notSelected: [] },
  }, 'the reviewed result is exactly the change the fixture made');
  assert.equal(ready.version, `${UPGRADE_FROM} to ${UPGRADE_TO}`);
  assert.deepEqual(ready.counts, [{ heading: 'Changes', rows: [
    ['Dude core', '1 added, 5 replaced, 1 removed'], ['Metadata', '1 added, 1 replaced']] }]);
  const words = { add: 'Added', replace: 'Replaced', remove: 'Removed' };
  assert.deepEqual(ready.files.rows.map((row) => `${row[0]} ${row[1]}`).sort(),
    expected.map((change) => `${words[/** @type {'add'|'replace'|'remove'} */ (change.op)]} ${change.path}`).sort());
  assert.equal(ready.files.summary, `Show files (${expected.length})`);
  assert.deepEqual(ready.primary, { text: 'OK', disabled: false });
  assert.match(ready.text, new RegExp(`Changes stay uncommitted on main\\. Start a new session afterward to use ${UPGRADE_TO.replace(/\./g, '\\.')}\\.`));
  assert.deepEqual(upgradeTree(root), session.before.tree, 'preparing changed no file');
  assert.deepEqual(upgradeGitState(root), session.before.git, 'preparing moved nothing in Git');
  assert.equal(upgradeRoots(session).length, 1, 'only the live preview keeps a root');
  evidence.firstPreview = { id: preview.id, dialog: ready, screenshot: await screenshot(page, 'bundle-upgrade-ready') };

  // (e) Cancel before writing changes nothing: the preparation is discarded, its root removed, and the
  // notice stays.
  await click(page, `document.querySelector('[data-update-cancel]')`);
  await until(async () => !(await upgradeDialog(page)), 'the dialog closed by Cancel');
  const cancelled = await untilUpdates(canvasUrl, (state) => state.update === null, 'the cancelled preview discarded');
  await until(() => upgradeRoots(session).length === 0, 'the cancelled preview\'s root removed', 30_000);
  assert.deepEqual(upgradeTree(root), session.before.tree, 'Cancel changed no file');
  assert.deepEqual(upgradeGitState(root), session.before.git, 'Cancel moved nothing in Git');
  assert.deepEqual([cancelled.gate, cancelled.kept, cancelled.notice === null], ['open', [], false], 'Cancel keeps the notice');
  assert.equal((await postUpdate(canvasUrl, { op: 'apply', id: preview.id })).body.error, 'stale', 'a cancelled result never applies');
  evidence.cancel = { actions: [...trace.actions], state: cancelled };

  // The same dialog prepares again and the reviewed result is the same change under a new ID.
  await click(page, `document.querySelector('[data-update-review]')`);
  await untilUpgradePhase(page, 'ready', 180_000);
  const second = (await readUpdates(canvasUrl)).update;
  assert.notEqual(second.id, preview.id, 'a new preparation has its own ID');
  assert.deepEqual(second.changes, expected);

  // (b)+(c)+(d) One OK. Applying, then Checking when the target engine says its check after writing has
  // started, then the outcome; the server's own phases are read beside the dialog's.
  const phases = await watchUpdatePhases(page, canvasUrl);
  let success;
  try {
    await click(page, `document.querySelector('[data-update-primary]')`);
    success = await untilUpgradePhase(page, 'success', 180_000);
  } finally {
    // However the wait ends, the watcher stops; left running, it would keep the driver alive after its cleanup.
    await phases.stop();
  }
  const shown = await phasesShown();
  assert.deepEqual(trace.actions.map((action) => action.op), ['preview', 'cancel', 'preview', 'apply'], 'one OK');
  const applying = shown.find((entry) => entry.phase === 'applying');
  assert.deepEqual({ cancel: applying.cancel, closeDisabled: applying.closeDisabled, primary: applying.primary },
    { cancel: false, closeDisabled: true, primary: null }, 'Applying offers no Cancel, no Close and no OK');
  const afterReady = shown.map((entry) => entry.phase).slice(shown.map((entry) => entry.phase).lastIndexOf('ready') + 1);
  assert.deepEqual(afterReady, afterReady.includes('checking') ? ['applying', 'checking', 'success'] : ['applying', 'success'],
    'the dialog moves forward only, from OK to the outcome');
  const keys = phases.keys();
  assert.deepEqual(keys, ['open/ready', 'applying/applying', ...keys.includes('applying/checking') ? ['applying/checking'] : [], 'closed/applied'],
    'the server went from Applying to the outcome, and the gate closed with it');
  assert.deepEqual({ bars: success.bars, counts: success.counts, primary: success.primary?.text, cancel: success.cancel, live: success.live }, {
    bars: [{ title: `Dude ${UPGRADE_TO} is installed`,
      lines: [`This session still runs ${UPGRADE_FROM}. Start a new session to use ${UPGRADE_TO}.`] }],
    counts: [{ heading: 'Changes applied', rows: [['Dude core', '1 added, 5 replaced, 1 removed'], ['Metadata', '1 added, 1 replaced']] }],
    primary: 'Done', cancel: null, live: `Dude ${UPGRADE_TO} is installed. Start a new session to use it.`,
  });
  assert.match(success.text, /Changes are uncommitted on main\. Review and commit them when you're ready\./);
  evidence.apply = {
    uiPhases: shown, serverPhases: phases.seen, actions: [...trace.actions], dialog: success,
    checkingShownInDialog: afterReady.includes('checking'), checkingSeenByServer: keys.includes('applying/checking'),
    screenshot: await screenshot(page, 'bundle-upgrade-success'),
  };
  const done = await readUpdates(canvasUrl);
  assert.deepEqual(done.installation, { channel: 'latest', installedRef: UPGRADE_TO, sourceRef: 'latest' }, 'the version installed on disk');
  assert.equal(done.runningRef, UPGRADE_FROM, 'the session still runs the version it started with');
  assert.deepEqual([done.gate, done.notice, done.kept, done.update.phase, done.update.existingFailures, done.update.cleanup],
    ['closed', null, [], 'applied', [], null]);

  // The exact applied files: the reviewed change set, the target's own bytes, and nothing else; HEAD, the
  // branch, the index and the staged file are what they were; unrelated and workflow files are byte-identical.
  const after = upgradeTree(root);
  const delta = upgradeDelta(session.before.tree, after);
  assert.deepEqual(delta, {
    added: [UPGRADE_LOG, UPGRADE_ADDED].sort(), removed: [UPGRADE_RETIRED], changed: [UPGRADE_MANIFEST, ...UPGRADE_REPLACED].sort(),
  }, 'exactly the reviewed files changed');
  for (const [relative, hash] of Object.entries(target)) assert.equal(after[relative], hash, `${relative} is the target's bytes`);
  assert.deepEqual(parseManifestDocument(fs.readFileSync(onDisk(UPGRADE_MANIFEST)), 'updated manifest').data,
    { source_repo: fixture.source, source_ref: 'latest', installed_ref: UPGRADE_TO });
  const log = fs.readFileSync(onDisk(UPGRADE_LOG), 'utf8');
  for (const line of [`- from: ${UPGRADE_FROM}`, `- to: ${UPGRADE_TO}`, '- ref: latest', '- notes: left uncommitted on main']) {
    assert.equal(log.includes(line), true, `the upgrade log records ${line}`);
  }
  const gitAfter = upgradeGitState(root);
  assert.deepEqual({ ...gitAfter, status: null }, { ...session.before.git, status: null }, 'HEAD, branch, index and staging are unchanged');
  assert.deepEqual(gitAfter.status, [...session.before.git.status,
    `?? ${UPGRADE_LOG}`, `?? ${UPGRADE_ADDED}`, ` D ${UPGRADE_RETIRED}`, ` M ${UPGRADE_MANIFEST}`,
    ...UPGRADE_REPLACED.map((relative) => ` M ${relative}`)].sort(), 'the changes are uncommitted on main');
  const preserved = ['README.md', 'src/app.js', 'staged-notes.md', 'scratch/todo.txt', '.dude/ideas/001-consumer-notes.md',
    '.dude/specs/001-consumer-notes/spec.md', '.dude/specs/001-consumer-notes/tasks.md'];
  for (const relative of preserved) assert.equal(after[relative], session.before.tree[relative], `${relative} is byte-identical`);
  evidence.disk = { delta, git: gitAfter, preserved, targetHashes: target };

  // (c) Self-replacement: the old extension, still loaded, replaced its own deployed files, including the
  // controller and the child it runs. It is still the very process it was, and it has not reloaded anything.
  const extension = await observeExtension(session);
  assert.deepEqual({ status: extension.status, sameProcess: extension.sameProcess }, { status: 'running', sameProcess: true },
    'the update neither restarted nor stopped the extension');
  assert.equal(fs.existsSync(path.join(hostTemporary(session.data), UPGRADE_LOADED_MARKER)), false, 'the old process never loaded the replaced entry module');
  assert.equal(fs.readFileSync(onDisk(UPGRADE_ENTRY), 'utf8').includes(UPGRADE_LOADED_MARKER), true, 'the replaced entry module is on disk');
  evidence.selfReplacement = {
    replaced: UPGRADE_REPLACED.map((relative) => ({ path: relative, before: session.before.tree[relative], after: after[relative] })),
    extension, markerBeforeNewSession: false,
  };

  // (d) The old server at its write gate: no interface asset, no replacement byte, no workspace change.
  const gate = await observeOldServerGate(canvasUrl, { refusal: 'new_session_required', replaced: target });
  assert.deepEqual(upgradeTree(root), after, 'the refused requests wrote nothing');
  const page1 = await readInertPage(canvasUrl);
  assert.deepEqual({ status: page1.status, cacheControl: page1.cacheControl, scripts: page1.scripts, namesBundle: page1.namesBundle,
    title: page1.title, csp: page1.csp }, {
    status: 200, cacheControl: 'no-store', scripts: 0, namesBundle: false, title: `Start a new session to use Dude ${UPGRADE_TO}`,
    csp: "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
  });
  assert.match(page1.text, new RegExp(`Dude ${UPGRADE_TO.replace(/\./g, '\\.')} is installed in this project, but this session still runs ${UPGRADE_FROM.replace(/\./g, '\\.')}\\.`));
  assert.match(page1.text, /The changes are uncommitted on <code>main<\/code>\./);
  const other = await session.host.session.rpc.canvas.open({
    extensionId: 'project:dude', canvasId: 'dude', instanceId: `upgrade-self-other-${randomUUID()}`,
  });
  const otherPage = await readInertPage(other.url);
  assert.deepEqual([otherPage.status, otherPage.title, otherPage.scripts], [200, page1.title, 0], 'another Canvas of the process is gated too');
  assert.equal((await fetch(new URL('/assets/app.css', other.url))).status, 404);
  assert.equal((await fetch(new URL('/assets/app.js', other.url))).status, 404);
  await session.host.session.rpc.canvas.close({ instanceId: other.instanceId });
  evidence.gate = { ...gate, inertPage: { ...page1, text: undefined, words: page1.text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() },
    otherCanvas: { title: otherPage.title, assetStatus: 404 } };

  // Done leads to the in-app handoff; a reload gets the same words from the server, with no application.
  await click(page, `document.querySelector('[data-update-primary]')`);
  const handoff = await until(() => evaluate(page, `(() => {
    const main = document.querySelector('[data-update-handoff]');
    return main && { phase: main.getAttribute('data-update-handoff'),
      name: document.getElementById(main.getAttribute('aria-labelledby'))?.textContent, text: main.innerText,
      controls: main.querySelectorAll('button, a, input, [tabindex="0"]').length };
  })()`), 'the in-app handoff');
  assert.deepEqual({ phase: handoff.phase, name: handoff.name, controls: handoff.controls },
    { phase: 'applied', name: `Start a new session to use Dude ${UPGRADE_TO}`, controls: 0 });
  evidence.handoff = { ...handoff, screenshot: await screenshot(page, 'bundle-upgrade-handoff') };
  await page.send('Page.navigate', { url: canvasUrl });
  await until(() => evaluate(page, `document.querySelector('h1')?.textContent === ${JSON.stringify(`Start a new session to use Dude ${UPGRADE_TO}`)}`),
    'the inert page after a reload');
  assert.deepEqual(await evaluate(page, `({ scripts: document.scripts.length, controls: document.querySelectorAll('button, a, input').length })`),
    { scripts: 0, controls: 0 });
  evidence.reload = { screenshot: await screenshot(page, 'bundle-upgrade-reload') };

  // Zero agent turns, no Needs you request, nothing outside Canvas, every update root gone.
  assert.deepEqual(trace.foreign, [], 'the update reached nothing outside the Canvas origin');
  assert.deepEqual(trace.errors, [], 'the Canvas threw no exception');
  trace.stop();
  evidence.noAgentTurn = await observeNoAgentTurn(session);
  await until(() => upgradeRoots(session).length === 0, 'every update root removed', 30_000);
  evidence.roots = upgradeRoots(session);
  assert.deepEqual(upgradeTree(root), after, 'nothing changed after the outcome');
  const finalExtension = await observeExtension(session);
  assert.equal(finalExtension.sameProcess, true, 'the old extension still runs when the session ends');
  evidence.sessionRecord = { sessionId: session.host.record.sessionId, extensionAtEnd: finalExtension };
  await page.send('Page.navigate', { url: 'about:blank' });
  await closeUpgradeSession(session);

  // (h) A NEW session on the same project reads the installed target: the version on disk is the version
  // that runs, the check against the same upstream finds nothing newer, and the replaced entry module is
  // the one this process loaded.
  const next = await startUpgradeSession(fixture, 'upgrade-next', root);
  const fresh = await untilUpdates(next.canvasUrl, (state) => state.check !== null, 'the next session\'s check', 60_000);
  assert.deepEqual(fresh.installation, { channel: 'latest', installedRef: UPGRADE_TO, sourceRef: 'latest' });
  assert.equal(fresh.runningRef, UPGRADE_TO, 'the new session runs the version installed on disk');
  assert.deepEqual({ ...fresh.check, checkedAt: null }, {
    status: 'up_to_date', installedRef: UPGRADE_TO, availableRef: UPGRADE_TO, releaseUrl: null, checkedAt: null, message: null,
  });
  assert.deepEqual([fresh.notice, fresh.update, fresh.gate, fresh.kept], [null, null, 'open', []]);
  const marker = await until(() => {
    const file = path.join(hostTemporary(next.data), UPGRADE_LOADED_MARKER);
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  }, 'the replaced entry module loaded by the new session', 30_000);
  assert.equal(marker, `${UPGRADE_TO}\n`);
  const servedNext = await readServedAssets(next.canvasUrl);
  assert.equal(servedNext['/assets/app.js'].sha256, target[UPGRADE_BUNDLE], 'the new session serves the replacement interface');
  assert.notEqual(servedNext['/assets/app.js'].sha256, servedBefore['/assets/app.js'].sha256);
  assert.deepEqual((await readAbout(next.canvasUrl)).body, { installedRef: UPGRADE_TO, sourceRef: 'latest', baseRelease: null });
  const nextTrace = watchUpgradeRequests(page, next.canvasUrl);
  await navigate(page, next.canvasUrl, 1440);
  const nextAbout = await openUpgradeAbout(page);
  assert.deepEqual({ tone: nextAbout.tone, line: nextAbout.line, time: nextAbout.time, footer: nextAbout.footer, actions: nextAbout.actions },
    { tone: 'current', line: 'Dude is up to date.', time: fresh.check.checkedAt, footer: `About · Installed ${UPGRADE_TO}`, actions: ['Check for updates'] });
  assert.deepEqual(nextAbout.rows[0], ['Dude version', UPGRADE_TO]);
  await openUpgradeNeedsYou(page);
  assert.equal(await upgradeNotice(page), null, 'an up-to-date session has no notice');
  assert.deepEqual(nextTrace.errors, []);
  nextTrace.stop();
  evidence.nextSession = {
    session: next.name, sessionId: next.host.record.sessionId, state: fresh, marker, servedAppSha256: servedNext['/assets/app.js'].sha256,
    about: { ...nextAbout, screenshot: await screenshot(page, 'bundle-upgrade-next-session') },
    noAgentTurn: await observeNoAgentTurn(next), extension: next.extension,
  };
  assert.deepEqual(upgradeTree(root), after, 'the new session changed no file');
  await page.send('Page.navigate', { url: 'about:blank' });
  await closeUpgradeSession(next);
  evidence.elapsedMs = Date.now() - started;
}

/**
 * A permission failure on a file the update replaces (US4): the file is read-only by the time OK is
 * confirmed, Windows refuses the replacement, and the update ends as Files restored, the project exactly as
 * it was, with nothing replayed. Windows only: a POSIX file's own mode does not stop a rename over it.
 * @param {ReturnType<typeof buildUpgradeFixture>} fixture
 * @param {Cdp} page
 * @param {Record<string, any>} evidence
 */
async function runUpgradePermissionFailure(fixture, page, evidence) {
  if (!WINDOWS) {
    Object.assign(evidence, { applicable: false, reason: `A read-only file blocks a replacement only on Windows; not run on ${process.platform}.` });
    return;
  }
  const started = Date.now();
  const session = await startUpgradeSession(fixture, 'upgrade-permission');
  const { root, canvasUrl } = session;
  const trace = watchUpgradeRequests(page, canvasUrl);
  const file = path.join(root, ...UPGRADE_NOTICE.split('/'));
  Object.assign(evidence, { applicable: true, session: session.name, root, data: session.data, extension: session.extension });
  try {
    const { ready, preview } = await openUpgradePreview(page, fixture, session, UPGRADE_TO);
    evidence.preview = { id: preview.id, dialog: ready };
    // The permission failure arrives between the preview and OK: the file the update replaces is read-only,
    // and Windows refuses to write it or to rename another file over it.
    fs.chmodSync(file, 0o444);
    assert.throws(() => fs.closeSync(fs.openSync(file, 'r+')), { code: 'EPERM' }, 'Windows refuses a write to the read-only file');
    evidence.permission = { file: UPGRADE_NOTICE, attribute: 'read-only', writeOpen: 'EPERM' };
    const phasesShown = await recordUpgradePhases(page);
    const phases = await watchUpdatePhases(page, canvasUrl);
    let restored;
    try {
      await click(page, `document.querySelector('[data-update-primary]')`);
      restored = await untilUpgradePhase(page, 'restored', 180_000);
    } finally {
      await phases.stop();
    }
    const shown = await phasesShown();
    assert.deepEqual(trace.actions.map((action) => action.op), ['preview', 'apply'], 'one OK');
    assert.deepEqual(phases.keys(), ['open/ready', 'applying/applying', 'closed/restored']);
    assert.deepEqual(shown.map((entry) => entry.phase).slice(-3), ['ready', 'applying', 'restored']);
    const state = await readUpdates(canvasUrl);
    const destination = path.join(fs.realpathSync.native(root), ...UPGRADE_NOTICE.split('/'));
    assert.equal(state.update.phase, 'restored');
    assert.match(state.update.message, /^EPERM: operation not permitted, rename /);
    assert.equal(state.update.message.endsWith(`-> '${destination}'`), true, 'the failure names the file Windows refused');
    assert.deepEqual([state.update.newFailures, state.update.cleanup, state.gate, state.notice], [[], null, 'closed', null]);
    assert.deepEqual([state.installation.installedRef, state.runningRef], [UPGRADE_FROM, UPGRADE_FROM], 'the disk still has the old version');
    assert.deepEqual({ bars: restored.bars, details: restored.details, cancel: restored.cancel, primary: restored.primary }, {
      bars: [{ title: 'Update failed', lines: ["Files restored. The update didn't finish, so Dude put the previous files back.",
        'Start a new session to keep using Canvas.'] }],
      details: [{ summary: 'Error message', text: state.update.message }], cancel: 'Close', primary: null,
    });
    evidence.outcome = { state, dialog: restored, uiPhases: shown, serverPhases: phases.seen, screenshot: await screenshot(page, 'bundle-upgrade-permission-restored') };
    // Honest: every file is exactly as it was, nothing is left behind, and the read-only file is untouched.
    assert.deepEqual(upgradeTree(root), session.before.tree, 'Files restored: every byte is as it was, and no temporary file remains');
    assert.deepEqual(upgradeGitState(root), session.before.git, 'Git did not move');
    assert.equal(fs.statSync(file).mode & 0o222, 0, 'the read-only file is still read-only');
    evidence.restoration = { delta: upgradeDelta(session.before.tree, upgradeTree(root)), git: upgradeGitState(root) };
    evidence.gate = await observeOldServerGate(canvasUrl, { refusal: 'new_session_required', replaced: fixture.targets[UPGRADE_TO] });
    const inert = await readInertPage(canvasUrl);
    assert.deepEqual([inert.status, inert.title, inert.scripts, inert.namesBundle], [200, 'Start a new session to keep using Canvas', 0, false]);
    assert.match(inert.text, /The update didn't finish, and Dude restored your files\. Canvas stops in a session once an update starts writing files\./);
    // Nothing runs again by itself, and asking again is refused.
    evidence.noReplay = await observeNoReplay(session, await readUpdates(canvasUrl), upgradeTree(root));
    await click(page, `document.querySelector('[data-update-cancel]')`);
    const handoff = await until(() => evaluate(page, `(() => {
      const main = document.querySelector('[data-update-handoff]');
      return main && { phase: main.getAttribute('data-update-handoff'),
        name: document.getElementById(main.getAttribute('aria-labelledby'))?.textContent,
        controls: main.querySelectorAll('button, a, input, [tabindex="0"]').length };
    })()`), 'the in-app handoff');
    assert.deepEqual(handoff, { phase: 'restored', name: 'Start a new session to keep using Canvas', controls: 0 });
    assert.deepEqual(trace.foreign, []);
    assert.deepEqual(trace.errors, []);
    evidence.noAgentTurn = await observeNoAgentTurn(session);
    const extension = await observeExtension(session);
    assert.deepEqual({ status: extension.status, sameProcess: extension.sameProcess }, { status: 'running', sameProcess: true });
    evidence.extensionAtEnd = extension;
  } finally {
    trace.stop();
    try { fs.chmodSync(file, 0o666); } catch { /* The case failed before it made the file read-only. */ }
  }
  await page.send('Page.navigate', { url: 'about:blank' });
  await closeUpgradeSession(session);
  evidence.elapsedMs = Date.now() - started;
}

/**
 * Closing the browser after OK cancels nothing (US5). The target's bundle check is held twice: before writing,
 * where the update child is already running and every file is still the old one, and after writing, where the
 * update is mid-flight with every file written and that same child still running its old script from memory.
 * The case then closes the browser and the Canvas that started it; the update finishes by itself, and nothing
 * else could have stopped it.
 * @param {ReturnType<typeof buildUpgradeFixture>} fixture
 * @param {Record<string, any>} evidence
 */
async function runUpgradeBrowserClosure(fixture, evidence) {
  const started = Date.now();
  publishUpgradeRelease(fixture, UPGRADE_HELD_TO);
  const session = await startUpgradeSession(fixture, 'upgrade-close');
  const { root } = session;
  const held = heldUpgradeCheck(root);
  const expected = expectedUpgradeChanges(UPGRADE_HELD_TO);
  const target = fixture.targets[UPGRADE_HELD_TO];
  Object.assign(evidence, { session: session.name, root, data: session.data, extension: session.extension });
  const own = await startBrowser();
  let stopped = false;
  try {
    const trace = watchUpgradeRequests(own.page, session.canvasUrl);
    const { preview } = await openUpgradePreview(own.page, fixture, session, UPGRADE_HELD_TO);
    evidence.preview = { id: preview.id, changes: expected.length };
    const phasesShown = await recordUpgradePhases(own.page);
    const childFile = path.join(root, ...UPGRADE_CHILD.split('/'));
    const updateChildren = () => ownedProcesses([root]).filter((row) => /upgrade-action\.mjs/.test(row.commandLine));
    await click(own.page, `document.querySelector('[data-update-primary]')`);
    // The target's check before writing waits first. The update child is running by then, and every file the
    // update replaces, its own script included, is still the old one: the child is seen alive before that
    // script is replaced, which no clock or OS start time is needed to show.
    await until(() => held.waiting('before'), 'the held bundle check before writing', 120_000);
    const running = await until(() => {
      const rows = updateChildren();
      return rows.length === 1 ? rows : null;
    }, 'one update child applies', 30_000);
    assert.equal(running[0].ppid, session.extension.pid, 'the extension itself started the update child');
    for (const relative of UPGRADE_REPLACED) {
      assert.equal(sha256(fs.readFileSync(path.join(root, ...relative.split('/')))), session.before.tree[relative],
        `${relative} is still the old file while the check before writing waits`);
    }
    held.go('before');
    // Every file is written, and the target's check after writing waits: the update is mid-flight.
    await until(() => held.waiting('after'), 'the held bundle check after writing', 120_000);
    const checking = await untilUpdates(session.canvasUrl, (state) => state.update?.phase === 'checking', 'the server in Checking', 30_000);
    const dialog = await untilUpgradePhase(own.page, 'checking', 30_000);
    assert.deepEqual({ cancel: dialog.cancel, closeDisabled: dialog.closeDisabled, primary: dialog.primary, live: dialog.live },
      { cancel: null, closeDisabled: true, primary: null, live: 'Checking the updated files.' }, 'Checking offers no Cancel, no Close and no OK');
    assert.deepEqual((await phasesShown()).map((entry) => entry.phase).slice(-3), ['ready', 'applying', 'checking']);
    assert.deepEqual(trace.actions.map((action) => action.op), ['preview', 'apply'], 'one OK');
    const written = upgradeDelta(session.before.tree, upgradeTree(root));
    assert.deepEqual(written, {
      added: [UPGRADE_LOG, UPGRADE_ADDED, UPGRADE_LINT_REAL].sort(), removed: [UPGRADE_RETIRED],
      changed: [UPGRADE_MANIFEST, ...UPGRADE_REPLACED, UPGRADE_LINT].sort(),
    }, 'every reviewed file is already written while the check waits');
    // The same child is still running, with its old script in memory, while that very file on disk is now the
    // target's: it was alive before the replacement and is alive after it.
    const apply = updateChildren();
    assert.deepEqual(apply.map((row) => row.pid), [running[0].pid], 'the one update child is the one seen before writing');
    assert.equal(apply[0].ppid, session.extension.pid, 'the extension itself started the update child');
    assert.equal(sha256(fs.readFileSync(childFile)), target[UPGRADE_CHILD], 'the child\'s own script on disk is now the target\'s');
    evidence.midFlight = {
      state: checking, dialog, delta: written, applyChild: apply[0], childScript: UPGRADE_CHILD,
      childBeforeWriting: { process: running[0], scriptSha256: session.before.tree[UPGRADE_CHILD] },
      childMidFlight: { process: apply[0], scriptSha256: target[UPGRADE_CHILD] },
      screenshot: await screenshot(own.page, 'bundle-upgrade-closure-checking'),
    };
    assert.deepEqual([trace.foreign, trace.errors], [[], []], 'the Canvas reached nothing outside its origin and threw nothing');
    trace.stop();
    // Close the browser.
    const browserPid = own.browser.pid;
    own.page.close();
    await stopBrowser(own.browser);
    stopped = true;
    assert.equal(browserPid ? processRow(browserPid) : null, null, 'the owned browser stopped');
    assert.deepEqual(await leftoverProcesses([own.profile], 15_000), [], 'no process of the closed browser remains');
    // Close the Canvas that started the update, and open another: the only way to read the state again.
    const reopened = await reopenInstalledCanvas(session.host);
    session.canvasUrl = `${new URL(reopened.url).origin}/`;
    const during = await readUpdates(session.canvasUrl);
    assert.deepEqual([during.gate, during.update.phase], ['applying', 'checking'], 'closing the browser and the Canvas cancelled nothing');
    const gateWhileApplying = await observeOldServerGate(session.canvasUrl, { refusal: 'update_in_progress', replaced: target });
    const working = await readInertPage(session.canvasUrl);
    assert.deepEqual([working.status, working.title, working.scripts], [200, 'Dude is updating this project', 0],
      'a reload while it applies gets the inert page');
    evidence.afterClosure = { state: during, gate: gateWhileApplying, inertPage: working.title };
    // Now let the check go: the update finishes by itself.
    held.go('after');
    const done = await untilUpdates(session.canvasUrl, (state) => state.update && !['applying', 'checking'].includes(state.update.phase),
      'the update to end', 120_000);
    assert.equal(done.update.phase, 'applied', JSON.stringify(done.update));
    assert.deepEqual([done.gate, done.update.existingFailures, done.update.cleanup, done.kept, done.runningRef, done.installation.installedRef],
      ['closed', [], null, [], UPGRADE_FROM, UPGRADE_HELD_TO], 'finished, with the target on disk and the old version running');
    const after = upgradeTree(root);
    assert.deepEqual(upgradeDelta(session.before.tree, after), {
      added: [UPGRADE_LOG, UPGRADE_ADDED, UPGRADE_LINT_REAL].sort(), removed: [UPGRADE_RETIRED],
      changed: [UPGRADE_MANIFEST, ...UPGRADE_REPLACED, UPGRADE_LINT].sort(),
    }, 'exactly the reviewed files');
    for (const [relative, hash] of Object.entries(target)) assert.equal(after[relative], hash, `${relative} is the target's bytes`);
    const gitAfter = upgradeGitState(root);
    assert.deepEqual({ ...gitAfter, status: null }, { ...session.before.git, status: null }, 'HEAD, branch, index and staging are unchanged');
    evidence.outcome = { state: done, git: gitAfter };
    evidence.gate = await observeOldServerGate(session.canvasUrl, { refusal: 'new_session_required', replaced: target });
    // A reload, from a browser that did not exist when the update started. It stops before the Canvas
    // closes: a page that loads only a document leaves the browser holding a connection it never used,
    // which keeps the server from closing until the browser itself goes.
    const later = await startBrowser();
    try {
      await later.page.send('Page.navigate', { url: session.canvasUrl });
      await until(() => evaluate(later.page, `document.querySelector('h1')?.textContent === ${JSON.stringify(`Start a new session to use Dude ${UPGRADE_HELD_TO}`)}`),
        'the inert page in a later browser');
      evidence.inertPage = { screenshot: await screenshot(later.page, 'bundle-upgrade-closure-reload') };
    } finally {
      later.page.close();
      await stopBrowser(later.browser);
    }
    assert.deepEqual(await leftoverProcesses([later.profile], 15_000), [], 'no process of the later browser remains');
    evidence.noAgentTurn = await observeNoAgentTurn(session);
    const extension = await observeExtension(session);
    assert.deepEqual({ status: extension.status, sameProcess: extension.sameProcess }, { status: 'running', sameProcess: true });
    evidence.extensionAtEnd = extension;
    await until(() => upgradeRoots(session).length === 0, 'every update root removed', 30_000);
  } finally {
    held.release();
    if (!stopped) {
      own.page.close();
      await stopBrowser(own.browser);
    }
  }
  await closeUpgradeSession(session);
  evidence.elapsedMs = Date.now() - started;
}

/**
 * A held lock on a file the update has written (US4): the target's check after writing fails, the update
 * restores every file it can, a process that holds one file open stops Windows from restoring it, and the
 * update says exactly that, Restoration unconfirmed with the path, and repeats nothing. Windows only.
 * @param {ReturnType<typeof buildUpgradeFixture>} fixture
 * @param {Cdp} page
 * @param {Record<string, any>} evidence
 */
async function runUpgradeHeldLock(fixture, page, evidence) {
  if (!WINDOWS) {
    Object.assign(evidence, { applicable: false, reason: `A held share-mode lock is a Windows file behavior; not run on ${process.platform}.` });
    return;
  }
  const started = Date.now();
  publishUpgradeRelease(fixture, UPGRADE_BROKEN_TO);
  const session = await startUpgradeSession(fixture, 'upgrade-lock');
  const { root, canvasUrl } = session;
  const held = heldUpgradeCheck(root);
  held.go('before');
  const holder = startLockHolder();
  const trace = watchUpgradeRequests(page, canvasUrl);
  const file = path.join(root, ...UPGRADE_NOTICE.split('/'));
  const target = fixture.targets[UPGRADE_BROKEN_TO];
  Object.assign(evidence, { applicable: true, session: session.name, root, data: session.data, extension: session.extension, file: UPGRADE_NOTICE });
  try {
    const { ready, preview } = await openUpgradePreview(page, fixture, session, UPGRADE_BROKEN_TO);
    evidence.preview = { id: preview.id, dialog: ready };
    await holder.ready;
    const phasesShown = await recordUpgradePhases(page);
    const phases = await watchUpdatePhases(page, canvasUrl);
    let unconfirmed;
    try {
      await click(page, `document.querySelector('[data-update-primary]')`);
      // Every file is written, the target's check waits, and the check will find the broken skill.
      await until(() => held.waiting('after'), 'the held bundle check after writing', 120_000);
      await untilUpdates(canvasUrl, (state) => state.update?.phase === 'checking', 'the server in Checking', 30_000);
      await untilUpgradePhase(page, 'checking', 30_000);
      const written = upgradeDelta(session.before.tree, upgradeTree(root));
      assert.deepEqual(written, {
        added: [UPGRADE_LOG, UPGRADE_ADDED, UPGRADE_LINT_REAL, UPGRADE_BROKEN_SKILL].sort(), removed: [UPGRADE_RETIRED],
        changed: [UPGRADE_MANIFEST, ...UPGRADE_REPLACED, UPGRADE_LINT].sort(),
      }, 'every reviewed file is written while the check waits');
      // Another process now holds one written file open without sharing writes or deletes: Windows refuses a
      // write, a rename over it and a delete, and still lets it be read.
      await holder.lock(file);
      assert.throws(() => fs.closeSync(fs.openSync(file, 'r+')), { code: 'EBUSY' }, 'Windows refuses a write to the held file');
      assert.equal(sha256(fs.readFileSync(file)), target[UPGRADE_NOTICE], 'the held file is readable and holds the new bytes');
      evidence.lock = { file: UPGRADE_NOTICE, holderPid: holder.pid, writeOpen: 'EBUSY', heldDuring: 'Checking, after every file was written',
        screenshot: await screenshot(page, 'bundle-upgrade-lock-checking') };
      held.go('after');
      unconfirmed = await untilUpgradePhase(page, 'unconfirmed', 180_000);
    } finally {
      await phases.stop();
    }
    const shown = await phasesShown();
    assert.deepEqual(trace.actions.map((action) => action.op), ['preview', 'apply'], 'one OK');
    assert.deepEqual(phases.keys(), ['open/ready', 'applying/applying', 'applying/checking', 'closed/restoration_unconfirmed']);
    assert.deepEqual(shown.map((entry) => entry.phase).slice(-4), ['ready', 'applying', 'checking', 'unconfirmed']);
    const state = await readUpdates(canvasUrl);
    assert.equal(state.update.phase, 'restoration_unconfirmed');
    assert.deepEqual(state.update.paths, [UPGRADE_NOTICE], 'exactly the held file is unconfirmed');
    assert.equal(state.update.message, 'the update introduced 1 new bundle check failure(s)');
    assert.equal(state.update.newFailures.length, 1);
    assert.match(state.update.newFailures[0], /dude-broken.*dude-wrong|dude-wrong.*dude-broken/);
    assert.deepEqual([state.gate, state.notice, state.update.cleanup], ['closed', null, null]);
    assert.deepEqual([state.installation.installedRef, state.runningRef], [UPGRADE_FROM, UPGRADE_FROM], 'every record but the held file went back');
    assert.deepEqual({ bars: unconfirmed.bars, details: unconfirmed.details, cancel: unconfirmed.cancel, primary: unconfirmed.primary }, {
      bars: [{ title: 'Update failed', lines: ["Restoration unconfirmed. Dude couldn't confirm that these files were put back:", [UPGRADE_NOTICE],
        "Inspect them before you start a new session, for example with git status. Dude won't repeat the update on its own."] }],
      details: [{ summary: 'Error message', text: [state.update.message, ...state.update.newFailures].join('\n') }],
      cancel: 'Close', primary: null,
    });
    evidence.outcome = { state, dialog: unconfirmed, uiPhases: shown, serverPhases: phases.seen,
      screenshot: await screenshot(page, 'bundle-upgrade-lock-unconfirmed') };
    // Honest: the report names the one file that was not put back, and that file really is not. Every other
    // file is exactly as it was, and no temporary file remains.
    const tree = upgradeTree(root);
    assert.deepEqual(upgradeDelta(session.before.tree, tree), { added: [], removed: [], changed: [UPGRADE_NOTICE] },
      'only the unconfirmed file differs from the project before the update');
    assert.equal(tree[UPGRADE_NOTICE], target[UPGRADE_NOTICE], 'the unconfirmed file still holds the update\'s bytes');
    const git = upgradeGitState(root);
    assert.deepEqual({ ...git, status: null }, { ...session.before.git, status: null });
    assert.deepEqual(git.status, [...session.before.git.status, ` M ${UPGRADE_NOTICE}`].sort(), 'git status shows only that file');
    evidence.restoration = { delta: upgradeDelta(session.before.tree, tree), git };
    evidence.gate = await observeOldServerGate(canvasUrl, { refusal: 'new_session_required', replaced: target });
    const inert = await readInertPage(canvasUrl);
    assert.deepEqual([inert.status, inert.title, inert.scripts], [200, 'Start a new session to keep using Canvas', 0]);
    assert.equal(inert.text.includes(`<li><code>${UPGRADE_NOTICE}</code></li>`), true, 'the inert page lists the path to inspect');
    assert.match(inert.text, /Inspect them before you start a new session, for example with git status\./);
    // The lock ends. Nothing restores, repeats or reports anything by itself.
    await holder.release();
    evidence.noReplay = await observeNoReplay(session, await readUpdates(canvasUrl), tree, 5_000);
    assert.equal(upgradeTree(root)[UPGRADE_NOTICE], target[UPGRADE_NOTICE], 'the released file was not restored by itself');
    assert.deepEqual(trace.foreign, []);
    assert.deepEqual(trace.errors, []);
    evidence.noAgentTurn = await observeNoAgentTurn(session);
    const extension = await observeExtension(session);
    assert.deepEqual({ status: extension.status, sameProcess: extension.sameProcess }, { status: 'running', sameProcess: true });
    evidence.extensionAtEnd = extension;
  } finally {
    held.release();
    trace.stop();
    evidence.holderStopped = await holder.stop();
  }
  assert.equal(evidence.holderStopped.running, false, 'the lock holder stopped');
  assert.equal(processRow(holder.pid), null, 'the lock holder is gone from the process table');
  await page.send('Page.navigate', { url: 'about:blank' });
  await closeUpgradeSession(session);
  evidence.elapsedMs = Date.now() - started;
}

/**
 * The 072 acceptance: one ordinary tagged upstream, then each case on its own disposable consumer and host.
 * The manifest holds the case from its start, so a failure keeps the evidence of everything before it.
 * @param {{ page: Cdp }} browserState
 * @param {string[]} cliVersions
 */
async function driveInstalledBundleUpgrade(browserState, cliVersions) {
  const started = Date.now();
  const fixture = buildUpgradeFixture(path.join(RUN, 'u'));
  /** @type {Record<string, any>} */
  const evidence = {
    task: 'T003@a87d52c6',
    fixture: { upstream: fixture.upstream, source: fixture.source, tags: fixture.tags, targets: fixture.targets },
    self: {}, permission: {}, closure: {}, lock: {},
  };
  manifest.upgradeCase = evidence;
  note('bundle-upgrade-fixture', { source: fixture.source, tags: fixture.tags });
  const { page } = browserState;
  // The cases that must see v1.1.0 as the newest release come first; the next two publish their own.
  await runUpgradeSelfUpdate(fixture, page, cliVersions, evidence.self);
  note('bundle-upgrade-self-update-passed', {
    sessionId: evidence.self.sessionRecord?.sessionId, nextSessionId: evidence.self.nextSession?.sessionId,
    checkingShownInDialog: evidence.self.apply?.checkingShownInDialog, elapsedMs: evidence.self.elapsedMs,
  });
  await runUpgradePermissionFailure(fixture, page, evidence.permission);
  note('bundle-upgrade-permission-passed', { applicable: evidence.permission.applicable, elapsedMs: evidence.permission.elapsedMs });
  await runUpgradeBrowserClosure(fixture, evidence.closure);
  note('bundle-upgrade-closure-passed', { sessionId: evidence.closure.session, elapsedMs: evidence.closure.elapsedMs });
  await runUpgradeHeldLock(fixture, page, evidence.lock);
  note('bundle-upgrade-lock-passed', { applicable: evidence.lock.applicable, elapsedMs: evidence.lock.elapsedMs });
  // Every process this case started under its own folders is gone. The trailing separator keeps this
  // run's other folders, such as the shared browser's profile, from matching by prefix.
  evidence.leftoverProcesses = await leftoverProcesses([`${fixture.base}${path.sep}`]);
  assert.deepEqual(evidence.leftoverProcesses, [], 'no process of the 072 case outlives it');
  evidence.fixture.tags = fixture.tags;
  evidence.fixture.targets = fixture.targets;
  evidence.elapsedMs = Date.now() - started;
  return evidence;
}

const workspaceSourcePreimages = workspaceSourceHashes();
const manifest = {
  task: 'T005@e062a5b8',
  retainedAcceptance: 'T012@a57c1212',
  startedAt: new Date().toISOString(),
  command: `node ${fileURLToPath(import.meta.url)}`,
  run: RUN,
  repoRoot: ROOT,
  node: process.version,
  platform: `${process.platform} ${process.arch}`,
  cli: CLI,
  cliRuntime: CLI_RUNTIME,
  sessionRuntime: SESSION_RUNTIME,
  cliDistDir: WINDOWS ? CLI_DIST_DIR : null,
  extensionHost: null,
  sdk: SDK,
  sdkSelection: process.env.DUDE_COPILOT_SDK ? 'DUDE_COPILOT_SDK' : `${process.platform} desktop app`,
  releaseSource: RELEASE_DIR ?? 'current source via buildRelease into owned fixtures',
  browser: BROWSER,
  installedCliVersion: null,
  identities: null,
  browserVersionCommand: null,
  approvedMockHashes: {},
  workspaceSourcePreimages,
  source: {},
  defaultSourceCase: null,
  blankCases: [],
  packCase: null,
  importCase: null,
  sourceCase: null,
  taskWalkthrough: null,
  reviewCase: null,
  installedControls: null,
  upgradeCase: null,
  desktopPanelCapability: null,
  cleanup: {},
  result: 'RUNNING',
};

let browserState;
/** @type {Awaited<ReturnType<typeof createInstalledHost>>[]} */
const hosts = [];
/** @type {http.Server[]} */
const modelServers = [];

try {
  assert.ok(SDK, 'Set DUDE_COPILOT_SDK to an existing SDK directory with real invocation cancellation.');
  const missingArtifacts = [CLI, CLI_RUNTIME, path.join(SDK, 'index.js'), BROWSER].filter((file) => !fs.existsSync(file));
  if (missingArtifacts.length) {
    throw new ExternalBlocker(`host: the installed artifacts are missing: ${missingArtifacts.join(', ')}`);
  }
  ({ CopilotClient, RuntimeConnection } = await import(pathToFileURL(path.join(SDK, 'index.js'))));
  manifest.installedIdentities = {
    cli: await fileIdentity(CLI),
    runtime: await fileIdentity(CLI_RUNTIME),
    sdk: await fileIdentity(path.join(SDK, 'index.js')),
    sdkExtension: await fileIdentity(path.join(SDK, 'extension.js')),
    sdkTypes: await fileIdentity(path.join(SDK, 'types.d.ts')),
    browser: await fileIdentity(BROWSER),
  };
  const cliVersion = command(CLI, ['--version']);
  assert.equal(cliVersion.exitCode, 0, cliVersion.stderr);
  const bundledLauncherVersion = command(CLI, ['--no-auto-update', '--version']);
  assert.equal(bundledLauncherVersion.exitCode, 0, bundledLauncherVersion.stderr);
  const runtimeVersion = command(process.execPath, [CLI_RUNTIME, '--no-auto-update', '--version']);
  assert.equal(runtimeVersion.exitCode, 0, runtimeVersion.stderr);
  manifest.installedCliVersion = {
    launcher: cliVersion.stdout.trim(),
    launcherWithUpdateResolutionDisabled: bundledLauncherVersion.stdout.trim(),
    resolvedRuntime: runtimeVersion.stdout.trim(),
  };
  // The actual installed artifacts this run used, by content and not only by path.
  manifest.identities = {
    sdk: {
      directory: SDK,
      indexJsSha256: hashFile(path.join(SDK, 'index.js')),
      extensionJsSha256: hashFile(path.join(SDK, 'extension.js')),
    },
    cli: { path: CLI, sha256: hashFile(CLI), version: manifest.installedCliVersion },
    runtime: { path: CLI_RUNTIME, sha256: hashFile(CLI_RUNTIME) },
    browser: { path: BROWSER, sha256: hashFile(BROWSER) },
    node: { path: process.execPath, version: process.version },
  };
  const appHelp = command(CLI, ['app', '--help']);
  assert.equal(appHelp.exitCode, 0, appHelp.stderr);
  // sdef and the app bundle exist only on macOS; elsewhere record why no probe ran.
  const appScripting = process.platform === 'darwin'
    ? command('/usr/bin/sdef', ['/Applications/GitHub Copilot.app'])
    : null;
  manifest.desktopPanelCapability = {
    appHelp: appHelp.stdout.trim(),
    scriptingDictionary: appScripting
      ? {
        attempted: true,
        exitCode: appScripting.exitCode,
        available: appScripting.exitCode === 0,
        diagnostic: appScripting.exitCode === 0 ? null : appScripting.error ?? appScripting.stderr.trim(),
      }
      : {
        attempted: false,
        applicable: false,
        exitCode: null,
        available: null,
        diagnostic: `Not applicable on ${process.platform}: /usr/bin/sdef and the macOS app bundle are Darwin-only; no scripting-dictionary probe ran and no evidence was recorded.`,
      },
    supportedIsolatedPanelAutomation: false,
    reason: 'This driver exercises the SDK canvas URL in owned Edge/CDP, not a native desktop panel. Actual SDK capabilities, canvas.open fields, and installed app help are recorded below; no isolated native-panel control has been established. An unavailable or failed scripting probe is not evidence that GUI support is absent. Attaching to the foreground app could disrupt the active parent session and is not attempted.',
    remainingSmoke: [
      'Open the Dude panel in the disposable installed workspace.',
      'Confirm usable current panel sizing, current light/dark theme, and keyboard focus entry.',
      'Open the visible bottom Settings destination; confirm the embedded panel keeps its left rail, toolbar, pager, and current-theme contrast without host-chrome clipping.',
      `Select ${PACK_NAME} under Available, choose Install, inspect the preview in the dialog, confirm with its one Install button, and confirm the success view; Show in Installed then selects the pack after the automatic reread.`,
      'Open Settings > Packs > Add/import, request one local skill import, consent in Needs you, and confirm Applied, then Show in Installed lists the new project skill; confirm the imported agent or skill needs a new session before the host loads it.',
      'Open Settings > Packs > Sources, add one local folder of packs, choose Show packs in Available, choose Install on its pack, check that the preview names the folder as a third-party source, confirm with one Install click, and confirm the success view; confirm the source row then shows the pack as installed from it and its Remove names that use.',
      'With the work finder set to Closed, enter Review design and return; confirm the Closed finder context remains.',
      'Reload once, then close and reopen the panel; confirm the current Canvas reconnects.',
    ],
  };
  if (!appScripting) {
    note('desktop-scripting-dictionary-not-applicable', {
      platform: process.platform,
      diagnostic: manifest.desktopPanelCapability.scriptingDictionary.diagnostic,
    });
  }
  // On Windows, read the executable's version resource instead of starting a
  // second browser instance for --version; CDP reports the running build below.
  manifest.browserVersionCommand = WINDOWS
    ? windowsQuery(`(Get-Item -LiteralPath '${BROWSER.replaceAll("'", "''")}').VersionInfo `
      + '| Select-Object ProductName,ProductVersion,FileVersion | ConvertTo-Json -Compress')
    : command(BROWSER, ['--version']);
  assert.equal(manifest.browserVersionCommand.exitCode, 0, manifest.browserVersionCommand.stderr);
  if (WINDOWS) {
    const browserVersions = JSON.parse(manifest.browserVersionCommand.stdout);
    assert.match(browserVersions.ProductVersion, /^\d+(?:\.\d+){3}$/,
      `browser executable has no version resource: ${BROWSER}`);
  }
  for (const [relative, expected] of Object.entries(APPROVED_HASHES)) {
    const actual = sha256(sourceBytes(relative));
    assert.equal(actual, expected, `approved mock changed: ${relative}`);
    manifest.approvedMockHashes[relative] = actual;
  }
  manifest.source = {
    css: { bytes: sourceBytes('src/extensions/dude/ui/assets/app.css').length, sha256: SOURCE_CSS_SHA256 },
    app: { bytes: sourceBytes('src/extensions/dude/ui/assets/app.js').length, sha256: SOURCE_APP_SHA256 },
    about: sha256(sourceBytes('src/extensions/dude/lib/about.mjs')),
    legal: {
      bytes: sourceBytes('src/extensions/dude/ui/assets/app.js.LEGAL.txt').length,
      sha256: SOURCE_LEGAL_SHA256,
    },
    pele: { bytes: sourceBytes('src/extensions/dude/ui/assets/pele.js').length, sha256: SOURCE_PELE_SHA256 },
    viewer: sha256(sourceBytes('src/extensions/dude/ui/assets/viewer.js')),
    review: Object.fromEntries(Object.entries(SOURCE_REVIEW_MODULES).map(([relative, expected]) => [
      relative,
      { bytes: sourceBytes(`src/extensions/dude/${relative}`).length, sha256: expected },
    ])),
    extension: sha256(sourceBytes('src/extensions/dude/extension.mjs')),
  };
  // Feature 082 T004 first: the run's only network case needs no browser.
  manifest.defaultSourceCase = await driveDefaultSourceDiscovery();
  note('default-source-case-passed', {
    tag: manifest.defaultSourceCase.release.tag,
    commit: manifest.defaultSourceCase.release.commit,
    packs: manifest.defaultSourceCase.packs.names,
    elapsedMs: manifest.defaultSourceCase.reload.elapsedMs,
    cleanup: manifest.defaultSourceCase.cleanup,
  });
  browserState = await startBrowser();
  manifest.uiBrowser = browserState.version;
  note('browser-ready', {
    browser: browserState.version.Browser,
    protocolVersion: browserState.version['Protocol-Version'],
  });

  for (const kind of ['blank-non-git', 'blank-git']) {
    const root = path.join(RUN, kind);
    const data = path.join(RUN, `${kind}-runtime`);
    const evidence = path.join(RUN, `${kind}-evidence`);
    fs.mkdirSync(evidence, { recursive: true });
    const release = installRelease(root);
    if (kind === 'blank-git') {
      const init = command('git', ['init', '--quiet', root]);
      assert.equal(init.exitCode, 0, init.stderr);
    }
    const blank = assertBlankInstall(root, kind);
    // The Git install is pre-seeded as a development install with a known
    // base; the non-Git install keeps the builder's release metadata.
    const development = kind === 'blank-git' ? seedDevelopmentInstall(root) : null;
    const parity = installedParity(root);
    const intent = blankIntent(kind);
    const slug = blankSlug(kind);
    // SC-008: blank-git captures a clearly described defect with Brainstorm with
    // Dude (quiet internal classification); blank-non-git captures a vague
    // description with Save for later (no classification recorded or displayed).
    const classified = kind === 'blank-git';
    const continuation = classified ? 'brainstorm' : 'capture_only';
    const model = createBlankModel({ root, kind, intent, slug, evidence, classified, continuation });
    modelServers.push(model.server);
    const modelUrl = await listen(model.server);
    const host = await createInstalledHost({ root, data, modelUrl, caseName: kind });
    hosts.push(host);
    manifest.activeCase = { kind, host: host.record, model: model.state };
    const idle = await host.session.sendAndWait({
      prompt: `T012 ${kind} bootstrap: return the deterministic idle marker.`,
    }, 30_000);
    assert.equal(idle?.data.content, 'T012_BLANK_HOST_IDLE');
    assert.equal(model.state.phase, 'idle');
    const browser = await driveBlankCapture(browserState.page, host.canvas.url, intent, model.state, development && {
      root,
      name: kind,
      cliVersions: Object.values(manifest.installedCliVersion),
      submit: classified,
      classified,
    });
    await until(() => model.state.phase === 'complete' || model.state.modelError,
      `${kind} owner acknowledgment`);
    if (model.state.modelError) throw new Error(model.state.modelError);
    const capture = model.state.capture;
    assert.ok(capture);
    const expectedCapture = captureFixture({ root, intent, slug, evidence, classified });
    const canonical = fs.readFileSync(path.join(root, ...capture.ideaPath.split('/')), 'utf8');
    const staged = fs.readFileSync(expectedCapture.stagePath, 'utf8');
    assert.equal(staged, expectedCapture.bytes.toString('utf8'));
    assert.equal(canonical, staged);
    assert.ok(canonical.includes(ownerText(intent)));
    assert.equal(fs.existsSync(path.join(root, '.dude/specs')), false);
    assert.equal(fs.existsSync(path.join(root, '.beads')), false);
    const snapshot = await (await fetch(new URL('/api/needs-you', host.canvas.url))).json();
    assert.equal(snapshot.captures.length, 1);
    assert.equal(snapshot.captures[0].saved, true);
    assert.equal(snapshot.captures[0].intent, intent);
    assert.equal(snapshot.capture.waitingRequests.length, 0);
    assert.equal(host.record.permissions.filter((entry) => entry.decision === 'reject').length, 0);
    assert.equal(host.record.agentAfterSelectionCheck.agent?.name, 'Dude');
    assert.equal(host.record.events['subagent.deselected'] ?? 0, 0);
    assert.equal(new Set(
      host.record.delegationEvents.map((event) => event.agentId).filter(Boolean),
    ).size, 1);
    assert.deepEqual(
      model.state.ownerExecution.specLeadToolCalls.map(({ tool }) => tool),
      ['view', 'create', 'view'],
    );
    assert.equal(model.state.ownerExecution.parentSkillCallId, `call_${kind}_dude_definition_skill`);
    assert.equal(model.state.ownerExecution.publisherCallId, `call_${kind}_publish_capture`);
    assert.equal(model.state.ownerExecution.canonicalReadCallId, `call_${kind}_read_canonical`);
    assert.equal(capture.publisherExitCode, 0);
    manifest.blankCases.push({
      kind,
      root,
      data,
      releaseFiles: release.files.length,
      blank,
      development,
      parity,
      intentSha256: sha256(intent),
      capture,
      provider: snapshot,
      host: host.record,
      model: model.state,
      browser,
      noSpecOrTasks: true,
      realModelReasoning: false,
      ownerRoute: `raw selected Dude delegated staging to the installed Spec Lead, invoked the shipped publisher through ${model.state.ownerExecution.publisherTool}, reread the canonical draft through view, then acknowledged; the model fixture made no file write`,
      fileLineEndings: process.platform === 'win32' ? 'CRLF from the installed create tool; receipt intent stays LF' : 'LF',
    });
    note('blank-case-passed', {
      kind,
      sessionId: host.record.sessionId,
      ideaPath: capture.ideaPath,
      canvas: host.canvas.url,
    });
    await closeInstalledHost(host);
    await closeServer(model.server);
  }

  const packRoot = path.join(RUN, 'pack-roundtrip');
  const packData = path.join(RUN, 'pack-roundtrip-runtime');
  const packRelease = installRelease(packRoot);
  const packParity = installedParity(packRoot);
  const installedPack = seedPackFixture(packRoot);
  const realHostPackProbe = WINDOWS ? await probeRealHostPackRead(packRoot) : null;
  const realHostPackStallProbe = WINDOWS ? await probeRealHostPackStall() : null;
  const packModel = createIdleModel('pack', 'T012_PACK_HOST_IDLE');
  modelServers.push(packModel.server);
  const packModelUrl = await listen(packModel.server);
  const packHost = await createInstalledHost({
    root: packRoot,
    data: packData,
    modelUrl: packModelUrl,
    caseName: 'pack-roundtrip',
  });
  hosts.push(packHost);
  const packIdle = await packHost.session.sendAndWait({
    prompt: 'T012 installed pack round trip bootstrap.',
  }, 30_000);
  assert.equal(packIdle?.data.content, 'T012_PACK_HOST_IDLE');
  assert.equal(packModel.state.requests, 1);
  // The installed extension's own pack reads, before Settings drives it. Phase B reads a catalog only on
  // explicit discovery (`?discover=1`): the plain read answers installed state and the saved sources and
  // acquires no catalog, so it needs no reader process, and only the discovery read exercises the
  // launcher's real extension runtime. The bound exceeds the reader's deadline plus stop window, so a
  // hung read fails.
  const hostPackReadOnce = (query) => readInstalledPacks(packHost.canvas.url, query, 15_000);
  const hostPackPlain = await hostPackReadOnce('');
  assertNoCatalogRead(hostPackPlain);
  const hostPackRead = { ...(await hostPackReadOnce('?discover=1')), extensionExecutable: packHost.record.extensionProcess.executable, plain: hostPackPlain };
  assert.deepEqual(hostPackRead.coverage.catalog, { state: 'current', reason: null, message: null },
    `installed-host catalog read: ${JSON.stringify(hostPackRead.coverage)}`);
  assert.equal(hostPackRead.origin, 'local');
  assert.deepEqual(hostPackRead.packs, [PACK_NAME]);
  note('installed-host-pack-read', hostPackRead);
  const packBrowser = await driveInstalledPackRoundTrip(
    browserState.page,
    packHost.canvas.url,
    installedPack,
    Object.values(manifest.installedCliVersion),
  );
  await until(async () => !(await packHost.session.rpc.metadata.isProcessing()).processing,
    'installed pack session idle', 30_000);
  assert.deepEqual([packModel.state.requests, packModel.state.modelError], [1, null],
    'the pack action asked the session nothing after its bootstrap turn');
  assert.equal(packHost.record.permissions.filter((entry) => entry.decision === 'reject').length, 0);
  assert.equal(packHost.record.agentAfterSelectionCheck.agent?.name, 'Dude');
  assert.equal(packHost.record.events['subagent.deselected'] ?? 0, 0);
  manifest.packCase = {
    root: packRoot,
    data: packData,
    releaseFiles: packRelease.files.length,
    parity: packParity,
    fixture: {
      name: PACK_NAME,
      manifest: PACK_MANIFEST_PATH,
      source: PACK_SOURCE_PATH,
      destination: PACK_DESTINATION,
      recordedSource: installedPack.source,
    },
    host: packHost.record,
    hostPackRead,
    realHostPackProbe,
    realHostPackStallProbe,
    model: packModel.state,
    browser: packBrowser,
    about: packBrowser.about,
    installedEntry: installedProfile(packRoot).value.installed[PACK_NAME],
    actualComposeApplication: true,
    automaticPackReread: true,
    realModelReasoning: false,
    desktopAppRendererObserved: false,
    ownerRoute: 'none: Settings ran the installed extension\'s pack action route, whose child process ran the installed Compose preview and then its one apply after one click, with no agent turn, Needs you request, or chat message',
  };
  note('pack-case-passed', {
    sessionId: packHost.record.sessionId,
    name: PACK_NAME,
    destination: PACK_DESTINATION,
    elapsedMs: packBrowser.elapsedMs,
    about: packBrowser.about.applied.api.body,
  });
  manifest.extensionHost = {
    // The OS process table names the extension's executable; the probe reports
    // execPath and Node version from inside that same executable.
    executable: packHost.record.extensionProcess.executable,
    execPath: realHostPackProbe?.result.execPath ?? null,
    node: realHostPackProbe?.result.node ?? null,
    nodeEvidence: realHostPackProbe
      ? 'in-process probe through the installed CLI extension launch contract'
      : `not collected on ${process.platform}; the launcher host is unverified here`,
  };
  await browserState.page.send('Page.navigate', { url: 'about:blank' });
  await closeInstalledHost(packHost);
  await closeServer(packModel.server);

  // 073 Add/import: the installed owner imports one local skill file and one local directory through
  // the shipped route and import skill, and Installed lists each result without Reload. Its own
  // release fixture and host start fresh, so the checked frontend and backend are the same bytes.
  const importRoot = path.join(RUN, 'import-roundtrip');
  const importData = path.join(RUN, 'import-roundtrip-runtime');
  const importRelease = buildRelease({
    repoRoot: ROOT,
    outDir: importRoot,
    ref: 'v0.0.0-t012',
  });
  const importParity = installedParity(importRoot);
  const importerPairs = importerParity(importRoot);
  const importSeed = seedImportFixture(importRoot);
  const { validateDirectoryImportResult } = await import(pathToFileURL(path.join(
    importRoot,
    '.github/skills/dude-bundle-import/lib/directory-import.mjs',
  )));
  const importModel = createImportModel(importSeed, { validateDirectoryImportResult });
  modelServers.push(importModel.server);
  const importModelUrl = await listen(importModel.server);
  const importHost = await createInstalledHost({
    root: importRoot,
    data: importData,
    modelUrl: importModelUrl,
    caseName: 'import-roundtrip',
    approve: importModel.approve,
  });
  hosts.push(importHost);
  const importIdle = await importHost.session.sendAndWait({
    prompt: 'T012 installed import round trip bootstrap.',
  }, 30_000);
  assert.equal(importIdle?.data.content, 'T012_IMPORT_HOST_IDLE');
  assert.equal(importModel.state.phase, 'idle');
  const importServed = await servedIdentity(importHost.canvas.url);
  const importBefore = workspaceFiles(importRoot);
  const importBrowser = await driveInstalledImportRoundTrip(
    browserState.page,
    importHost.canvas.url,
    importSeed,
    importModel,
  );
  await until(async () => !(await importHost.session.rpc.metadata.isProcessing()).processing,
    'installed import session idle', 30_000);
  assert.equal(importModel.state.phase, 'complete');
  assert.equal(importModel.state.imports.length, 2);
  assert.equal(importHost.record.permissions.filter((entry) => entry.decision === 'reject').length, 0);
  assert.equal(importHost.record.agentAfterSelectionCheck.agent?.name, 'Dude');
  assert.equal(importHost.record.events['subagent.deselected'] ?? 0, 0);
  // Every owner call that asks the host for permission was approved as made, and the workspace
  // changed by exactly the files the importer reported, nothing else.
  const approvedCalls = new Set(importHost.record.permissions.map((entry) => entry.toolCallId));
  assert.deepEqual(
    importModel.state.ownerToolCalls.filter((entry) => entry.tool !== 'skill' && !approvedCalls.has(entry.callId)),
    [],
  );
  const importAfter = workspaceFiles(importRoot);
  const importWritten = [...importSeed.file.written, ...importSeed.directory.written].sort();
  assert.deepEqual(
    Object.keys(importAfter).filter((relative) => importBefore[relative] === undefined).sort(),
    importWritten,
    'the workspace gained exactly the imported files',
  );
  assert.deepEqual(
    Object.keys(importBefore).filter((relative) => importAfter[relative] !== importBefore[relative]),
    [],
    'no existing workspace file changed or disappeared',
  );
  manifest.importCase = {
    root: importRoot,
    data: importData,
    releaseFiles: importRelease.files.length,
    parity: importParity,
    importerParity: importerPairs,
    served: importServed,
    sources: importSeed.sources,
    evidence: importSeed.evidence,
    handMadeRows: importSeed.fillNames.length,
    host: importHost.record,
    model: importModel.state,
    browser: importBrowser,
    workspaceDelta: {
      added: importWritten,
      destinations: Object.fromEntries(importWritten.map((relative) => [relative, importAfter[relative]])),
    },
    actualImporterApplication: true,
    testPerformedNoApplication: true,
    realModelReasoning: false,
    desktopAppRendererObserved: false,
    ownerRoute: 'selected installed Dude loaded dude-bundle-import, previewed each local source with the unchanged importer, published and had recognized the exact permission, rechecked the reviewed basis, ran apply or apply-directory once, verified lint and every written path, then acknowledged the separate import_result; the model fixture made no workspace write',
  };
  note('import-case-passed', {
    sessionId: importHost.record.sessionId,
    receipts: importBrowser.journeys.map((entry) => entry.receipt),
    keys: importBrowser.journeys.map((entry) => entry.key),
    written: importWritten.length,
  });
  await browserState.page.send('Page.navigate', { url: 'about:blank' });
  await closeInstalledHost(importHost);
  await closeServer(importModel.server);

  // 073 Phase B: Settings installs a pack from a source it added. The browser adds a
  // local folder as a pack source, shows its packs in Available, selects the source-qualified pack, and
  // installs it through the pack action dialog, whose preview names that folder as a third-party source; the
  // installed extension runs Compose with exactly that saved folder. The test saves and installs nothing after
  // seeding, and no network source is contacted. Its own release fixture and host start fresh.
  const sourceRoot = path.join(RUN, 'source-roundtrip');
  const sourceData = path.join(RUN, 'source-roundtrip-runtime');
  const sourceRelease = buildRelease({
    repoRoot: ROOT,
    outDir: sourceRoot,
    ref: 'v0.0.0-t012',
  });
  const sourceParity = installedParity(sourceRoot);
  const sourceSeed = seedSourceFixture(sourceRoot);
  const installedSources = await import(pathToFileURL(path.join(
    sourceRoot,
    '.github/skills/dude-engine/lib/pack-sources.mjs',
  )));
  const sourceModel = createIdleModel('source', 'T012_SOURCE_HOST_IDLE');
  modelServers.push(sourceModel.server);
  const sourceModelUrl = await listen(sourceModel.server);
  const sourceHost = await createInstalledHost({
    root: sourceRoot,
    data: sourceData,
    modelUrl: sourceModelUrl,
    caseName: 'source-roundtrip',
  });
  hosts.push(sourceHost);
  const sourceIdle = await sourceHost.session.sendAndWait({
    prompt: 'T012 installed source round trip bootstrap.',
  }, 30_000);
  assert.equal(sourceIdle?.data.content, 'T012_SOURCE_HOST_IDLE');
  assert.equal(sourceModel.state.requests, 1);
  const sourceServed = await servedIdentity(sourceHost.canvas.url);
  const sourceBrowser = await driveInstalledSourceRoundTrip(
    browserState.page,
    sourceHost.canvas.url,
    sourceSeed,
    installedSources,
  );
  await until(async () => !(await sourceHost.session.rpc.metadata.isProcessing()).processing,
    'installed source session idle', 30_000);
  assert.deepEqual([sourceModel.state.requests, sourceModel.state.modelError], [1, null],
    'the install asked the session nothing after its bootstrap turn');
  assert.equal(sourceHost.record.agentAfterSelectionCheck.agent?.name, 'Dude');
  assert.equal(sourceHost.record.events['subagent.deselected'] ?? 0, 0);
  manifest.sourceCase = {
    root: sourceRoot,
    data: sourceData,
    releaseFiles: sourceRelease.files.length,
    parity: sourceParity,
    served: sourceServed,
    team: sourceSeed.team,
    realTeam: sourceSeed.realTeam,
    host: sourceHost.record,
    model: sourceModel.state,
    browser: sourceBrowser,
    actualComposeApplication: true,
    testPerformedNoApplication: true,
    networkSourceContacted: false,
    realModelReasoning: false,
    desktopAppRendererObserved: false,
    ownerRoute: 'none: Settings saved the folder through the sources route, and the pack action dialog previewed the pack from exactly that saved folder as a third-party source and installed it after one click, with no agent turn, Needs you request, or chat message',
  };
  note('source-case-passed', {
    sessionId: sourceHost.record.sessionId,
    key: sourceBrowser.keys.teamKey,
    destination: PACK_DESTINATION,
  });
  await browserState.page.send('Page.navigate', { url: 'about:blank' });
  await closeInstalledHost(sourceHost);
  await closeServer(sourceModel.server);

  const root = path.join(RUN, 'review-git');
  const data = path.join(RUN, 'review-git-runtime');
  const evidence = path.join(RUN, 'review-evidence');
  fs.mkdirSync(evidence, { recursive: true });
  const release = installRelease(root);
  const init = command('git', ['init', '--quiet', root]);
  assert.equal(init.exitCode, 0, init.stderr);
  const parity = installedParity(root);
  createReviewOwner(root);
  const workspaceFixture = seedWorkspaceTaskFixtures(root);
  const { sourceAcquisition } = workspaceFixture;
  assert.ok(manifest.startedAt <= sourceAcquisition.startedAt
    && sourceAcquisition.startedAt <= sourceAcquisition.completedAt,
  `task snapshot source was read during this run: ${JSON.stringify({
    runStartedAt: manifest.startedAt,
    sourceAcquisition,
  })}`);
  const taskFixture = seedTaskWalkthrough(root, workspaceFixture);
  const taskEvidence = { fixture: taskFixture, projections: [], visual: [], taskInspectionCompleted: false };
  manifest.taskWalkthrough = { fixture: workspaceFixture, integrated: taskEvidence };
  const ownerModule = await import(pathToFileURL(path.join(
    root,
    '.github/skills/dude-engine/lib/feature.mjs',
  )));
  const owner = ownerModule.resolveFeatureOwner({ root, specPath: SPEC_PATH });
  assert.deepEqual(owner.diagnostics, []);
  assert.equal(owner.owner.ideaPath, IDEA_PATH);
  const model = createReviewModel(root, evidence);
  modelServers.push(model.server);
  const modelUrl = await listen(model.server);
  const host = await createInstalledHost({ root, data, modelUrl, caseName: 'review-git' });
  hosts.push(host);
  manifest.activeCase = { kind: 'review-git', host: host.record, model: model.state };
  manifest.desktopPanelCapability.sdkUiCanvases = host.record.capabilities.ui?.canvases ?? false;
  manifest.desktopPanelCapability.canvasOpenFields = Object.keys(host.canvas).sort();
  manifest.desktopPanelCapability.automatedRenderer = 'owned Edge/CDP URL renderer, not desktop app chrome';
  const network = [];
  const runtimeErrors = [];
  browserState.page.on('Network.requestWillBeSent', (event) => {
    if (event.request.url.startsWith(host.canvas.url)) {
      network.push({ method: event.request.method, path: new URL(event.request.url).pathname });
    }
  });
  browserState.page.on('Runtime.exceptionThrown', (event) => runtimeErrors.push(event));
  await navigate(browserState.page, host.canvas.url, 1440);
  const served = await servedIdentity(host.canvas.url);
  const initialMessageId = await host.session.send({
    prompt: 'T012 installed Review: publish revision A and follow the bounded A→B→C fixture sequence.',
  });
  assert.ok(initialMessageId);
  await until(() => model.state.phase === 'waiting-a' || model.state.modelError,
    'revision A installed waiter');
  if (model.state.modelError) throw new Error(model.state.modelError);
  await driveTaskWalkthrough(browserState.page, host, taskFixture, taskEvidence);
  await clearWork(browserState.page);
  const taskWalkthrough = await driveInstalledTaskWalkthrough(
    browserState.page,
    host.canvas.url,
    workspaceFixture,
    taskEvidence.newIdeaDraft,
  );
  await click(browserState.page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Overview'))`);
  await click(browserState.page, button('Review a mockup · blocking'));
  await clearWork(browserState.page);
  await selectWork(browserState.page, MIXED_IDEA_PATH);
  await awaitSelectedProjection(host.canvas.url, MIXED_IDEA_PATH, 'Review A independent browsing read');
  await inspectTask(browserState.page, taskFixture.records
    .find((record) => record.ideaPath === MIXED_IDEA_PATH).units
    .find((task) => task.taskKey === taskWalkthrough.selectedTaskKey));
  await clickRailTab(browserState.page, 'needs');
  const roundA = await driveReviewRound(
    browserState.page,
    'A',
    'Annotate exact installed revision A',
    root,
    '061',
    { fixture: taskFixture, draft: taskEvidence.newIdeaDraft, selectedTaskKey: taskWalkthrough.selectedTaskKey },
  );
  await awaitSelectedProjection(host.canvas.url, MIXED_IDEA_PATH, 'Review A independent browsing return');
  await until(() => model.state.phase === 'waiting-b' || model.state.modelError,
    'same owner revision B request', 45_000);
  if (model.state.modelError) throw new Error(model.state.modelError);
  await click(browserState.page, button('Back'));
  await click(browserState.page, `[...document.querySelectorAll('[aria-label="Message actions"] button')].find(node => node.innerText.trim() === 'Inbox')`);
  const roundB = await driveReviewRound(
    browserState.page,
    'B',
    'Annotate exact installed revision B',
    null,
    '061',
  );
  await awaitSelectedProjection(host.canvas.url, MIXED_IDEA_PATH, 'Review B independent browsing return');
  await until(() => model.state.phase === 'waiting-c' || model.state.modelError,
    'same owner revision C request', 45_000);
  if (model.state.modelError) throw new Error(model.state.modelError);
  await click(browserState.page, button('Back'));
  await click(browserState.page, `[...document.querySelectorAll('[aria-label="Message actions"] button')].find(node => node.innerText.trim() === 'Inbox')`);
  const approval = await driveApproval(browserState.page, '061');
  await until(() => model.state.phase === 'complete' || model.state.modelError,
    'current revision C owner approval acknowledgment', 45_000);
  if (model.state.modelError) throw new Error(model.state.modelError);
  await until(async () => !(await host.session.rpc.metadata.isProcessing()).processing,
    'installed Review session idle', 30_000);
  await clearWork(browserState.page);
  await selectWork(browserState.page, WORKSPACE_062.ideaPath);
  await awaitSelectedProjection(host.canvas.url, WORKSPACE_062.ideaPath, '062 task return restored read');
  await inspectTask(browserState.page, taskFixture.records
    .find((record) => record.ideaPath === WORKSPACE_062.ideaPath).units
    .find((task) => task.taskKey === taskWalkthrough.selectedTaskKey));
  const taskReturn = await verifyInstalledTaskReturn(
    browserState.page,
    host.canvas.url,
    taskWalkthrough,
    workspaceFixture,
  );
  const provider = await (await fetch(new URL('/api/needs-you', host.canvas.url))).json();
  assert.deepEqual(
    provider.requests.map((entry) => ({
      ref: entry.request.requestRef,
      phase: entry.phase,
      action: entry.responseAction,
    })),
    [
      { ref: 't012-preview-a', phase: 'applied', action: 'annotations' },
      { ref: 't012-preview-b', phase: 'applied', action: 'annotations' },
      { ref: 't012-preview-c', phase: 'applied', action: 'approve' },
    ],
  );
  assert.equal(model.state.rounds.length, 2);
  assert.equal(model.state.acknowledgments.length, 3);
  const offeredCanvasTools = model.state.offeredTools.filter((name) => /canvas/i.test(name));
  assert.deepEqual(offeredCanvasTools, []);
  manifest.desktopPanelCapability.selectedDudeCanvasTools = offeredCanvasTools;
  manifest.desktopPanelCapability.catalogConclusion =
    'The raw selected Dude catalog exposed no canvas renderer tools in this ui.canvases=false SDK host; no tool grant is recommended from this evidence.';
  assert.deepEqual(new Set(model.state.acknowledgments.map((entry) => entry.sessionId)),
    new Set([host.record.sessionId]));
  assert.equal(preview(root).artifact.revision, model.state.revisions.C.artifact.revision);
  assert.equal(
    fs.readFileSync(path.join(root, ...MOCK_PATH.split('/'))).equals(renderMock('C')),
    true,
  );
  assert.equal(host.record.agentAfterSelectionCheck.agent?.name, 'Dude');
  assert.equal(host.record.events['subagent.deselected'] ?? 0, 0);
  assert.equal(new Set(
    host.record.delegationEvents.map((event) => event.agentId).filter(Boolean),
  ).size, 2);
  assert.deepEqual(
    model.state.ownerExecution.map(({ owner: executionOwner, tool, callId }) => ({
      owner: executionOwner,
      tool,
      callId,
    })),
    [
      { owner: 'Dude', tool: 'skill', callId: 'call_t012_dude_skill_b' },
      { owner: 'Dude', tool: 'task', callId: 'call_t012_delegate_b' },
      { owner: 'Spec Lead', tool: 'view', callId: 'call_t012_spec_read_skill_b' },
      { owner: 'Spec Lead', tool: 'view', callId: 'call_t012_spec_view_a_for_b' },
      { owner: 'Spec Lead', tool: 'edit', callId: 'call_t012_spec_edit_b' },
      { owner: 'Spec Lead', tool: 'view', callId: 'call_t012_spec_read_b' },
      { owner: 'Dude', tool: 'skill', callId: 'call_t012_dude_skill_c' },
      { owner: 'Dude', tool: 'task', callId: 'call_t012_delegate_c' },
      { owner: 'Spec Lead', tool: 'view', callId: 'call_t012_spec_read_skill_c' },
      { owner: 'Spec Lead', tool: 'view', callId: 'call_t012_spec_view_b_for_c' },
      { owner: 'Spec Lead', tool: 'edit', callId: 'call_t012_spec_edit_c' },
      { owner: 'Spec Lead', tool: 'view', callId: 'call_t012_spec_read_c' },
    ],
  );
  for (const round of model.state.rounds) {
    assert.deepEqual(
      Object.fromEntries(
        ['working.json', 'report.md', 'snapshot-01.png', 'provenance.json']
          .map((name) => [name, sha256(fs.readFileSync(path.join(round.reviewDirectory, name)))]),
      ),
      round.filesBeforeSuccessor,
      `sealed revision ${round.version} was overwritten`,
    );
  }
  assert.equal(network.filter((entry) => entry.path === '/api/needs-you/respond').length, 3);
  assert.deepEqual(runtimeErrors, []);
  assert.equal(host.record.permissions.filter((entry) => entry.decision === 'reject').length, 0);
  const fixtureRecheck = {
    '062': revision(fs.readFileSync(path.join(root, ...WORKSPACE_062.tasksPath.split('/')))),
    '052': revision(fs.readFileSync(path.join(root, ...WORKSPACE_052.tasksPath.split('/')))),
    controlled: revision(fs.readFileSync(path.join(root, ...TASK_CONTROL.tasksPath.split('/')))),
    ideas: fs.readdirSync(path.join(root, '.dude', 'ideas')).sort(),
  };
  assert.deepEqual(fixtureRecheck, {
    '062': workspaceFixture.records['062'].fixtureTasksRevision,
    '052': workspaceFixture.records['052'].fixtureTasksRevision,
    controlled: workspaceFixture.records.controlled.fixtureTasksRevision,
    ideas: taskFixture.ideaFiles,
  }, 'installed task walkthrough changed no fixture task state or captured a draft');
  for (const expected of taskFixture.preserved) {
    assert.equal(sha256(fs.readFileSync(path.join(root, expected.path))), expected.sha256,
      `read-only walkthrough changed fixture ${expected.path}`);
  }
  taskEvidence.reviewReturn = roundA.workspaceReturn;
  taskEvidence.fixtureCanonicalTasksUnchanged = true;
  taskEvidence.completed = true;
  const finalScreenshot = await screenshot(browserState.page, 'installed-review-final');
  manifest.taskWalkthrough = {
    ...manifest.taskWalkthrough,
    browser: taskWalkthrough,
    returnAfterReview: taskReturn,
    fixtureRecheck,
    installedOwnerAcknowledgments: model.state.acknowledgments.map((entry) => ({
      version: entry.version,
      receiptId: entry.receiptId,
      currentRevision: entry.currentRevision,
    })),
    sourceMutation: false,
    fixtureTaskMutation: false,
    draftSubmission: false,
    installedBoundary: 'real SDK/CLI/extension host with owned Edge/CDP URL renderer',
  };
  manifest.reviewCase = {
    root,
    data,
    releaseFiles: release.files.length,
    parity,
    served,
    exactOwner: owner.owner,
    ownerDiagnostics: owner.diagnostics,
    initialMessageId,
    provider,
    host: host.record,
    model: model.state,
    rounds: [roundA, roundB],
    approval,
    taskWalkthrough: manifest.taskWalkthrough,
    finalScreenshot,
    network,
    runtimeErrors,
    actualImagesReachedOriginalWaiters: true,
    sameInstalledSession: host.record.sessionId,
    sameOwner: 'dude-spec-lead',
    currentRevision: model.state.revisions.C,
    realModelReasoning: false,
    armedManipulationEvidence: 'revision A drove the current gesture with real browser input on the served engine: armed-tool handle resize, border move, two unmoved border presses opening Comments, interior drawing, and a net-equal out-and-back that recorded no history; the round\'s own saved annotations were restored before sending',
    ownerRoute: 'selected installed Dude session projection published each waiter, delegated A→B and B→C to the installed Spec Lead through task, and acknowledged only after the owner view/edit/view result; the model fixture made no canonical write',
    desktopAppRendererObserved: false,
  };
  note('review-case-passed', {
    sessionId: host.record.sessionId,
    owner: IDEA_PATH,
    submissions: model.state.rounds.map((entry) => entry.submissionId),
    currentRevision: model.state.revisions.C.artifact.revision,
    taskWalkthrough: manifest.taskWalkthrough.browser.status,
    selectedTaskKey: manifest.taskWalkthrough.browser.selectedTaskKey,
  });
  await browserState.page.send('Page.navigate', { url: 'about:blank' });
  await closeInstalledHost(host);
  await closeServer(model.server);

  // Installed negative controls: exact permission, missing acknowledgment,
  // same-provider Canvas reopen, provider replacement, cancellation, outside
  // input, and uncertain capture without replay.
  const controlsRoot = path.join(RUN, 'installed-controls');
  const controlsRelease = installRelease(controlsRoot);
  const controlsParity = installedParity(controlsRoot);
  const controlsModel = createControlsModel();
  modelServers.push(controlsModel.server);
  const controlsModelUrl = await listen(controlsModel.server);

  const permissionHost = await createInstalledHost({
    root: controlsRoot,
    data: path.join(RUN, 'installed-controls-permission-runtime'),
    modelUrl: controlsModelUrl,
    caseName: 'controls-permission',
  });
  hosts.push(permissionHost);
  const permissionMessageId = await permissionHost.session.send({
    prompt: 'T012_PERMISSION_START',
  });
  const pendingPermission = await until(async () => {
    const current = await readNeedsYou(permissionHost.canvas.url);
    return current.requests.find((entry) => (
      entry.request.requestRef === 't012-permission' && entry.phase === 'pending'
    ));
  }, 'installed permission waiter');
  const wrongPermission = await postCanvas(
    permissionHost.canvas.url,
    '/api/needs-you/respond',
    {
      requestHandle: pendingPermission.requestHandle,
      revision: pendingPermission.request.revision,
      response: {
        class: 'permission',
        action: 'consent',
        operation: pendingPermission.request.fields.operation,
        targets: pendingPermission.request.fields.targets,
        confirmation: 'yes',
      },
    },
  );
  assert.equal(wrongPermission.status, 400);
  assert.equal(
    (await readNeedsYou(permissionHost.canvas.url)).requests[0].phase,
    'pending',
  );
  const exactPermission = await postCanvas(
    permissionHost.canvas.url,
    '/api/needs-you/respond',
    {
      requestHandle: pendingPermission.requestHandle,
      revision: pendingPermission.request.revision,
      response: {
        class: 'permission',
        action: 'consent',
        operation: pendingPermission.request.fields.operation,
        targets: pendingPermission.request.fields.targets,
        confirmation: pendingPermission.request.fields.confirmation,
      },
    },
  );
  assert.equal(exactPermission.status, 202);
  await until(() => controlsModel.state.permissionResult || controlsModel.state.modelError,
    'installed exact permission result');
  if (controlsModel.state.modelError) throw new Error(controlsModel.state.modelError);
  const missingAckBeforeReopen = await readNeedsYou(permissionHost.canvas.url);
  assert.equal(missingAckBeforeReopen.requests[0].phase, 'awaiting_acknowledgment');
  assert.equal(missingAckBeforeReopen.requests[0].receipt.acknowledgment, null);
  assert.equal(fs.existsSync(path.join(controlsRoot, 'fixture-marker')), false,
    'Canvas permission response executed no operation');
  const modelRequestsBeforeReopen = controlsModel.state.requests;
  await reopenInstalledCanvas(permissionHost);
  const missingAckAfterReopen = await readNeedsYou(permissionHost.canvas.url);
  assert.equal(missingAckAfterReopen.requests[0].phase, 'awaiting_acknowledgment');
  assert.equal(missingAckAfterReopen.requests[0].receipt.receiptId,
    missingAckBeforeReopen.requests[0].receipt.receiptId);
  assert.equal(controlsModel.state.requests, modelRequestsBeforeReopen,
    'Canvas reopen replayed no tool response');
  await closeInstalledHost(permissionHost);

  const cancellationHost = await createInstalledHost({
    root: controlsRoot,
    data: path.join(RUN, 'installed-controls-cancel-runtime'),
    modelUrl: controlsModelUrl,
    caseName: 'controls-cancel',
  });
  hosts.push(cancellationHost);
  const afterProviderReplacement = await readNeedsYou(cancellationHost.canvas.url);
  assert.equal(afterProviderReplacement.requests.length, 0,
    'new provider restored no old pending or awaiting request authority');
  const cancelMessageId = await cancellationHost.session.send({
    prompt: 'T012_CANCEL_START',
  });
  const pendingCancel = await until(async () => {
    const current = await readNeedsYou(cancellationHost.canvas.url);
    return current.requests.find((entry) => (
      entry.request.requestRef === 't012-cancel' && entry.phase === 'pending'
    ));
  }, 'installed cancellation waiter');
  await cancellationHost.session.abort();
  const cancelled = await until(async () => {
    const current = await readNeedsYou(cancellationHost.canvas.url);
    return current.requests.find((entry) => (
      entry.request.requestRef === 't012-cancel' && entry.phase === 'cancelled'
    ));
  }, 'installed cancellation result');
  const lateCancelResponse = await postCanvas(
    cancellationHost.canvas.url,
    '/api/needs-you/respond',
    {
      requestHandle: pendingCancel.requestHandle,
      revision: pendingCancel.request.revision,
      response: { class: 'fact', action: 'answer', text: 'late answer' },
    },
  );
  assert.equal(lateCancelResponse.status, 409);
  await closeInstalledHost(cancellationHost);

  const outsideHost = await createInstalledHost({
    root: controlsRoot,
    data: path.join(RUN, 'installed-controls-outside-runtime'),
    modelUrl: controlsModelUrl,
    caseName: 'controls-outside',
  });
  hosts.push(outsideHost);
  assert.equal((await readNeedsYou(outsideHost.canvas.url)).requests.length, 0);
  const outsideStartMessageId = await outsideHost.session.send({
    prompt: 'T012_OUTSIDE_START',
  });
  const pendingOutside = await until(async () => {
    const current = await readNeedsYou(outsideHost.canvas.url);
    return current.requests.find((entry) => (
      entry.request.requestRef === 't012-outside' && entry.phase === 'pending'
    ));
  }, 'installed outside-input waiter');
  const outsideMessageId = await outsideHost.session.send({
    prompt: 'T012_OUTSIDE_ANSWER literal foreground text.',
    mode: 'immediate',
  });
  await until(() => controlsModel.state.outsideResult || controlsModel.state.modelError,
    'installed outside-input typed nonanswer', 45_000);
  if (controlsModel.state.modelError) throw new Error(controlsModel.state.modelError);
  const outsideState = await readNeedsYou(outsideHost.canvas.url);
  const outsideRequest = outsideState.requests.find((entry) => (
    entry.request.requestRef === 't012-outside'
  ));
  assert.equal(outsideRequest.phase, 'outside_input_available');
  assert.equal(outsideRequest.receipt.recognizes, 'outside_answer');
  assert.equal(outsideRequest.receipt.acknowledgment, null);
  const lateOutsideResponse = await postCanvas(
    outsideHost.canvas.url,
    '/api/needs-you/respond',
    {
      requestHandle: pendingOutside.requestHandle,
      revision: pendingOutside.request.revision,
      response: { class: 'fact', action: 'answer', text: 'duplicate answer' },
    },
  );
  assert.equal(lateOutsideResponse.status, 409);
  await closeInstalledHost(outsideHost);
  await closeServer(controlsModel.server);

  const uncertainRoot = path.join(RUN, 'installed-uncertain-capture');
  const uncertainRelease = installRelease(uncertainRoot);
  const uncertainParity = installedParity(uncertainRoot);
  const uncertainModel = createUncertainCaptureModel();
  modelServers.push(uncertainModel.server);
  const uncertainModelUrl = await listen(uncertainModel.server);
  const uncertainHost = await createInstalledHost({
    root: uncertainRoot,
    data: path.join(RUN, 'installed-uncertain-capture-runtime'),
    modelUrl: uncertainModelUrl,
    caseName: 'uncertain-capture',
  });
  hosts.push(uncertainHost);
  const uncertainIdle = await uncertainHost.session.sendAndWait({
    prompt: 'T012 uncertain capture bootstrap.',
  }, 30_000);
  assert.equal(uncertainIdle?.data.content, 'T012_UNCERTAIN_CAPTURE_IDLE');
  const prepared = await postCanvas(
    uncertainHost.canvas.url,
    '/api/needs-you/capture-receipt',
    { requestHandle: null },
  );
  assert.equal(prepared.status, 202);
  const uncertainIntent = 'One installed capture send becomes uncertain and is never replayed.';
  const firstCaptureAttempt = await postCanvas(
    uncertainHost.canvas.url,
    '/api/needs-you/capture',
    {
      captureReceipt: prepared.body.captureReceipt,
      intent: uncertainIntent,
      continuation: 'capture_only',
    },
  );
  assert.equal(firstCaptureAttempt.status, 202);
  const uncertainBeforeReopen = await until(async () => {
    const current = await readNeedsYou(uncertainHost.canvas.url);
    return current.captures.find((entry) => (
      entry.captureReceipt === prepared.body.captureReceipt
      && !['issued', 'sending'].includes(entry.phase)
    ));
  }, 'installed failed-provider capture classification', 10_000);
  assert.ok(
    ['awaiting_acknowledgment', 'uncertain'].includes(uncertainBeforeReopen.phase),
    `unexpected failed-provider capture phase: ${uncertainBeforeReopen.phase}`,
  );
  const duplicateCapture = await postCanvas(
    uncertainHost.canvas.url,
    '/api/needs-you/capture',
    {
      captureReceipt: prepared.body.captureReceipt,
      intent: uncertainIntent,
      continuation: 'capture_only',
    },
  );
  assert.equal(duplicateCapture.status, 409);
  const capturePromptsBeforeReopen = uncertainModel.state.capturePromptRequests;
  const userMessagesBeforeReopen = uncertainHost.record.events['user.message'];
  assert.equal(userMessagesBeforeReopen, 2,
    'one bootstrap and one capture user message were emitted');
  await reopenInstalledCanvas(uncertainHost);
  const uncertainAfterReopen = await readNeedsYou(uncertainHost.canvas.url);
  assert.equal(uncertainAfterReopen.captures[0].phase, uncertainBeforeReopen.phase);
  await delay(500);
  assert.equal(uncertainHost.record.events['user.message'], userMessagesBeforeReopen,
    'Canvas reopen emitted no replayed capture message');
  assert.equal(fs.existsSync(path.join(uncertainRoot, '.dude/ideas')), false);
  await closeInstalledHost(uncertainHost);
  await closeServer(uncertainModel.server);

  manifest.installedControls = {
    controlsRoot,
    controlsReleaseFiles: controlsRelease.files.length,
    controlsParity,
    permission: {
      sessionId: permissionHost.record.sessionId,
      messageId: permissionMessageId,
      wrongResponse: wrongPermission,
      exactResponse: exactPermission,
      beforeReopen: missingAckBeforeReopen.requests[0],
      afterReopen: missingAckAfterReopen.requests[0],
      markerExecuted: false,
      host: permissionHost.record,
    },
    providerReplacement: {
      priorReceiptRestored: false,
      requests: afterProviderReplacement.requests.length,
    },
    cancellation: {
      sessionId: cancellationHost.record.sessionId,
      messageId: cancelMessageId,
      requestHandle: pendingCancel.requestHandle,
      phase: cancelled.phase,
      lateResponse: lateCancelResponse,
      host: cancellationHost.record,
    },
    outsideInput: {
      sessionId: outsideHost.record.sessionId,
      startMessageId: outsideStartMessageId,
      outsideMessageId,
      requestHandle: pendingOutside.requestHandle,
      phase: outsideRequest.phase,
      typedResult: controlsModel.state.outsideResult,
      lateResponse: lateOutsideResponse,
      host: outsideHost.record,
    },
    controlsModel: controlsModel.state,
    uncertainCapture: {
      root: uncertainRoot,
      releaseFiles: uncertainRelease.files.length,
      parity: uncertainParity,
      sessionId: uncertainHost.record.sessionId,
      receipt: prepared.body.captureReceipt,
      firstAttempt: firstCaptureAttempt,
      beforeReopen: uncertainBeforeReopen,
      afterReopen: uncertainAfterReopen.captures[0],
      duplicateAttempt: duplicateCapture,
      classification: uncertainBeforeReopen.phase,
      modelTransportAttemptsBeforeReopen: capturePromptsBeforeReopen,
      modelTransportAttempts: uncertainModel.state.capturePromptRequests,
      productUserMessages: userMessagesBeforeReopen,
      ideaCreated: false,
      host: uncertainHost.record,
    },
  };
  note('installed-controls-passed', {
    permissionSession: permissionHost.record.sessionId,
    cancellationSession: cancellationHost.record.sessionId,
    outsideSession: outsideHost.record.sessionId,
    uncertainSession: uncertainHost.record.sessionId,
  });

  // 072 Canvas bundle update, installed-host acceptance (T003).
  manifest.upgradeCase = await driveInstalledBundleUpgrade(browserState, Object.values(manifest.installedCliVersion));

  for (const [relative, expected] of Object.entries(APPROVED_HASHES)) {
    assert.equal(sha256(sourceBytes(relative)), expected, `approved mock changed during run: ${relative}`);
  }
  for (const host of hosts) {
    assert.equal(host.record.cleanup.canvasClosed, true);
    assert.equal(host.record.cleanup.sessionDisconnected, true);
    assert.equal(host.record.cleanup.sessionDeleted, true);
    assert.equal(host.record.cleanup.extensionStillRunning, false);
    assert.equal(host.record.cleanup.hostStillRunning, false);
    assert.deepEqual(host.record.cleanup.stopErrors, []);
  }
  manifest.result = 'PASS';
  manifest.exitCode = 0;
} catch (error) {
  const blocked = error instanceof ExternalBlocker;
  manifest.result = blocked ? 'BLOCKED' : 'FAIL';
  manifest.exitCode = 1;
  manifest.error = safeError(error);
  note(blocked ? 'acceptance-blocked' : 'acceptance-failed', { error: manifest.error });
  if (browserState) {
    try {
      manifest.failurePage = await bounded('failure page evidence', async () => ({
        screenshot: await screenshot(browserState.page, 'failure'),
        snapshot: await evaluate(browserState.page, `({
          text:document.body.innerText,
          active:document.activeElement?.outerHTML,
          reviewControls:[...document.querySelectorAll('[data-review-tools] button')].map(node => {
            const box=node.getBoundingClientRect(), hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
            return {label:node.getAttribute('aria-label'),disabled:node.disabled,
              box:box.toJSON(),hit:hit?.outerHTML};
          })
        })`),
      }), 8_000);
    } catch (evidenceError) {
      manifest.failurePageError = safeError(evidenceError);
    }
  }
  process.exitCode = 1;
} finally {
  for (const host of [...hosts].reverse()) {
    if (!host.record.cleanup.sessionDisconnected) {
      await closeInstalledHost(host);
    }
  }
  for (const server of modelServers) {
    if (server.listening) await closeServer(server);
  }
  if (browserState) {
    browserState.page.close();
    try {
      await stopBrowser(browserState.browser);
    } catch (error) {
      manifest.cleanup.uiBrowserStopError = safeError(error);
    }
    try {
      manifest.cleanup.uiBrowserStillRunning = Boolean(
        browserState.browser.pid && processRow(browserState.browser.pid),
      );
    } catch (error) {
      manifest.cleanup.uiBrowserProbeError = safeError(error);
    }
  }
  manifest.endedAt = new Date().toISOString();
  manifest.hosts = hosts.map((host) => host.record);
  // Everything this run started under its own roots (every host and its extension, the update child, Git,
  // a lock holder, each browser) is gone before the roots are removed.
  try {
    manifest.cleanup.leftoverProcesses = await leftoverProcesses([`${RUN}${path.sep}`, `${PREFERENCE_HOME}${path.sep}`]);
  } catch (error) {
    manifest.cleanup.leftoverProcessProbeError = safeError(error);
  }
  try {
    manifest.cleanup.approvedMockRechecked = Object.entries(APPROVED_HASHES).every(
      ([relative, expected]) => sha256(sourceBytes(relative)) === expected,
    );
  } catch (error) {
    manifest.cleanup.approvedMockRecheckError = safeError(error);
  }
  try {
    manifest.cleanup.workspaceSourcesRechecked =
      JSON.stringify(workspaceSourceHashes()) === JSON.stringify(workspaceSourcePreimages);
  } catch (error) {
    manifest.cleanup.workspaceSourceRecheckError = safeError(error);
  }
  // PASS was set before this cleanup ran; an unconfirmed cleanup or post-run
  // check is an evidence gap, so it fails the run while keeping its diagnostics.
  const cleanupFailures = [];
  if (browserState) {
    if (manifest.cleanup.uiBrowserStopError) cleanupFailures.push('UI browser stop failed');
    if (manifest.cleanup.uiBrowserProbeError) cleanupFailures.push('UI browser process probe failed');
    else if (manifest.cleanup.uiBrowserStillRunning !== false) {
      cleanupFailures.push('UI browser still running after cleanup');
    }
  }
  if (manifest.cleanup.leftoverProcessProbeError) {
    cleanupFailures.push('process leftover probe failed');
  } else if (!Array.isArray(manifest.cleanup.leftoverProcesses) || manifest.cleanup.leftoverProcesses.length > 0) {
    cleanupFailures.push('processes this run started are still running or were not scanned');
  }
  if (manifest.cleanup.approvedMockRechecked !== true) {
    cleanupFailures.push('approved mocks changed or could not be rechecked after the run');
  }
  if (manifest.cleanup.workspaceSourcesRechecked !== true) {
    cleanupFailures.push('workspace task fixture sources changed or could not be rechecked after the run');
  }
  if (cleanupFailures.length) {
    manifest.cleanup.failures = cleanupFailures;
    if (manifest.result === 'PASS') {
      manifest.result = 'FAIL';
      manifest.exitCode = 1;
      manifest.error = `cleanup failed after acceptance: ${cleanupFailures.join('; ')}`;
    }
    note('cleanup-failed', { failures: cleanupFailures });
    process.exitCode = 1;
  }
  fs.writeFileSync(path.join(RUN, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify({
    result: manifest.result,
    exitCode: manifest.exitCode,
    run: RUN,
    defaultSource: manifest.defaultSourceCase && {
      tag: manifest.defaultSourceCase.release.tag,
      commit: manifest.defaultSourceCase.release.commit,
      packs: manifest.defaultSourceCase.packs.count,
      elapsedMs: manifest.defaultSourceCase.reload.elapsedMs,
    },
    blankCases: manifest.blankCases.length,
    packRoundTrip: manifest.packCase?.browser?.success ?? null,
    importRoundTrips: manifest.importCase?.browser?.provider?.importRequests?.map((entry) => entry.phase) ?? [],
    sourceRoundTrip: manifest.sourceCase?.browser?.delta ?? null,
    about: manifest.packCase?.about?.applied?.api?.body ?? null,
    developmentAbout: manifest.blankCases.find((entry) => entry.development)?.browser?.about?.api?.body ?? null,
    extensionHost: manifest.extensionHost,
    hostPackRead: manifest.packCase?.hostPackRead?.coverage?.catalog?.state ?? null,
    taskWalkthrough: manifest.taskWalkthrough?.browser?.status ?? null,
    reviewSubmissions: manifest.reviewCase?.model?.rounds?.map((entry) => entry.submissionId) ?? [],
    bundleUpgrade: manifest.upgradeCase && {
      selfUpdate: manifest.upgradeCase.self?.apply?.uiPhases?.map((entry) => entry.phase) ?? null,
      newSessionRunningRef: manifest.upgradeCase.self?.nextSession?.state?.runningRef ?? null,
      permissionFailure: manifest.upgradeCase.permission?.outcome?.state?.update?.phase ?? null,
      browserClosed: manifest.upgradeCase.closure?.outcome?.state?.update?.phase ?? null,
      heldLock: manifest.upgradeCase.lock?.outcome?.state?.update?.phase ?? null,
      elapsedMs: manifest.upgradeCase.elapsedMs ?? null,
    },
    leftoverProcesses: manifest.cleanup.leftoverProcesses?.length ?? null,
    error: manifest.error ?? null,
  })}\n`);
}
