// @ts-check
/**
 * Durable T011 browser acceptance against the published production bundle.
 *
 * The suite drives Native CDP directly and mounts the committed app.js through
 * the actual Canvas server, projection reader, Needs You provider, and Review
 * adapter. Every workspace, bd executable, browser profile, and provider is
 * owned by one test and removed afterward. Evidence is written only beneath
 * DUDE_CANVAS_ARTIFACTS_DIR (or the OS temporary directory).
 */
import { after, test as registerTest } from 'node:test';

const TEST_SHARD = (() => {
  if (process.env.DUDE_CANVAS_ACCEPTANCE_FIXTURE === '1') return null;
  const raw = process.env.DUDE_TEST_SHARD;
  if (!raw) return null;
  const match = /^([1-9]\d*)\/([1-9]\d*)$/.exec(raw);
  if (!match) throw new Error(`Invalid DUDE_TEST_SHARD '${raw}': expected '<index>/<total>'`);
  const index = Number(match[1]);
  const total = Number(match[2]);
  if (index > total) throw new Error(`Invalid DUDE_TEST_SHARD '${raw}': index exceeds total`);
  return { index, total };
})();
let shardTestOrdinal = 0;
/** @type {typeof registerTest} */
const test = /** @type {any} */ ((/** @type {any[]} */ ...args) => {
  const ordinal = shardTestOrdinal++;
  if (TEST_SHARD && (ordinal % TEST_SHARD.total) !== (TEST_SHARD.index - 1)) return;
  return registerTest(...args);
});
import assert from 'node:assert/strict';
import childProcess, { spawn, spawnSync } from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { createHash, randomUUID } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

import { NEEDS_YOU_LIMITS, createNeedsYou } from '../../src/extensions/dude/lib/needs-you.mjs';
import { createReview } from '../../src/extensions/dude/lib/review.mjs';
import { findBrowser } from '../../src/extensions/dude/lib/review/browser.mjs';
import { ReviewError, buildReport, jsonBytes } from '../../src/extensions/dude/lib/review/data.mjs';
import { decodePng } from '../../src/extensions/dude/lib/review/png.mjs';
import { closeInstance, openInstance } from '../../src/extensions/dude/lib/canvas-server.mjs';
import { cmdAdd, cmdStatus } from '../../src/skills/dude-compose/compose.mjs';
import { renderDevelopmentBaseRelease } from '../../src/skills/dude-engine/lib/development-base-release.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const BROWSER = process.env.DUDE_CANVAS_BROWSER
  ?? '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge';
const REQUIRED = process.env.DUDE_CANVAS_BROWSER_REQUIRED === '1';
const DEADLINE = 20_000;
const PUBLISHED_APP_SHA256 = '018a5b8e716e91c7b1c95c6db8cd24f789f1d1a0a90ef4bb97d8b784bfb544bc';
/*
 * 085 App theme: every Canvas server here serves `/` with the one Canvas
 * preference, read from this owned, project-relative home, never the real
 * user's. A case that needs a saved choice writes it here. Teardown removes it.
 */
const PREFERENCE_ROOT = fs.mkdtempSync(path.join(ROOT, '.dude-canvas-test-085-'));
const PREFERENCE_FILE = path.join(PREFERENCE_ROOT, 'copilot-home', 'extensions', 'dude', 'artifacts', 'canvas-preferences.json');
process.env.COPILOT_HOME = path.join(PREFERENCE_ROOT, 'copilot-home');
after(() => fs.rmSync(PREFERENCE_ROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }));

/** @param {string|Buffer} value */
function hash(value) {
  return `sha256:${createHash('sha256').update(value).digest('hex')}`;
}

/** @param {string|Buffer} value */
function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

/**
 * The spec binds the approved mock to its Windows-authored CRLF bytes, while
 * the repository's `* text=auto eol=lf` attribute rewrites text to LF on
 * checkout/restore. Bind that exact approved content, not a line-ending form.
 * @param {Buffer} bytes
 */
function approvedDesignSha256(bytes) {
  return sha256(Buffer.from(bytes.toString('latin1').replace(/\r?\n/g, '\r\n'), 'latin1'));
}

/** @param {string} root @param {string} relative @param {string|Buffer} value */
function write(root, relative, value) {
  const absolute = path.join(root, ...relative.split('/'));
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, value);
}

/**
 * @param {string} root
 * @param {number} number
 * @param {string} slug
 * @param {'draft'|'defined'|'resolved'} [status]
 * @param {string|null} [tasks]
 */
function createIdea(root, number, slug, status = 'draft', tasks = null) {
  const id = String(number).padStart(3, '0');
  const ideaPath = `.dude/ideas/${id}-${slug}.md`;
  const specPath = status === 'defined' ? `.dude/specs/${id}-${slug}/spec.md` : null;
  write(root, ideaPath, [
    '---',
    `title: ${slug.replaceAll('-', ' ')}`,
    `slug: ${slug}`,
    `status: ${status}`,
    `spec_path: ${specPath ?? ''}`,
    '---',
    '',
    '## Idea',
    '',
    `Intent for ${slug}, with literal source text.`,
    '',
  ].join('\n'));
  if (specPath) {
    write(root, specPath, `# ${slug}\n\nCanonical feature fixture.\n`);
    write(
      root,
      `${path.posix.dirname(specPath)}/tasks.md`,
      tasks ?? `# Tasks\n\n- [~] T001@a1111111 Current instruction for ${slug}.\n`,
    );
  }
  return {
    kind: status === 'defined' ? /** @type {'feature'} */ ('feature') : /** @type {'idea'} */ ('idea'),
    ideaPath,
    ...(specPath ? { specPath } : {}),
  };
}

/** @param {string} root @param {{ideaPath:string,specPath:string}} scope @param {string} [source] */
function createPreview(root, scope, source) {
  const artifactPath = `${path.posix.dirname(scope.specPath)}/design/mock.html`;
  const html = source ?? [
    '<!doctype html><html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width">',
    '<title>T011 exact review fixture</title><style>',
    'html,body{margin:0;font:16px/1.5 system-ui;background:#fff;color:#242424}',
    'main{padding:32px;min-height:1100px;box-sizing:border-box}',
    'h1{margin:0 0 24px;font-size:24px}',
    'button{font:inherit;min-height:32px}',
    '#target{padding:20px;border:2px solid #0f6cbd;width:240px;max-width:65%;margin-top:20px}',
    '#lower{margin-top:480px}',
    '</style></head><body><main><h1 id="heading">Source-aligned design</h1>',
    '<button id="action">A real layout target</button>',
    '<p id="target">Preserve the current user wording.</p>',
    '<p id="lower">Scrolled source content</p></main></body></html>',
  ].join('');
  write(root, artifactPath, html);
  write(root, scope.specPath, [
    '---',
    'work_type: design',
    'design_status: proposed',
    `preview_path: ${artifactPath}`,
    '---',
    '',
    '# Canonical design fixture',
    '',
  ].join('\n'));
  return {
    artifact: {
      path: artifactPath,
      revision: hash(fs.readFileSync(path.join(root, ...artifactPath.split('/')))),
    },
    assets: [],
  };
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_unused, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  }
  return value >>> 0;
});

/** @param {Buffer} bytes */
function crc32(bytes) {
  let value = 0xffffffff;
  for (const byte of bytes) value = (value >>> 8) ^ CRC_TABLE[(value ^ byte) & 255];
  return (value ^ 0xffffffff) >>> 0;
}

/** @param {string} kind @param {Buffer} bytes */
function pngChunk(kind, bytes) {
  const type = Buffer.from(kind);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(bytes.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([type, bytes])));
  return Buffer.concat([length, type, bytes, checksum]);
}

/** @param {number} width @param {number} height */
function historyPng(width, height) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const rows = [];
  for (let y = 0; y < height; y += 1) {
    const row = Buffer.alloc(1 + (width * 4));
    for (let x = 0; x < width; x += 1) {
      const offset = 1 + (x * 4);
      row[offset] = (x + y) % 256;
      row[offset + 1] = (x * 3) % 256;
      row[offset + 2] = (y * 5) % 256;
      row[offset + 3] = 255;
    }
    rows.push(row);
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(Buffer.concat(rows))),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Create a sealed historical record in the adapter's production serialization.
 * Reading it back through createReview is the fixture validity gate; this adds
 * no live request handle, provider generation, or restored authority.
 * @param {string} root
 * @param {{kind:'feature',ideaPath:string,specPath:string}} scope
 * @param {{artifact:{path:string,revision:string},assets:any[]}} preview
 * @param {{submissionId:string,label:string,revision:string}} options
 */
function createSealedHistory(root, scope, preview, options) {
  const viewport = {
    width: 160, height: 120, scrollX: 0, scrollY: 0, deviceScale: 1,
    theme: 'light', documentWidth: 160, documentHeight: 120,
  };
  const annotation = {
    id: randomUUID(), tool: 'box', x1: 20, y1: 20, x2: 80, y2: 60,
    comment: `${options.label} retained report.`, replacement: '', styleNote: '', element: null,
  };
  const state = {
    annotations: [annotation],
    notes: '',
    tool: 'box',
    selectedId: null,
    caret: null,
    view: { viewport, signature: hash(`${options.label}-view`) },
    palette: {
      stroke: '#d13438', background: '#ffffff', foreground: '#242424',
      highlightFill: '#fff4ce', highlightStroke: '#c19c00',
      selection: '#0f6cbd', fontFamily: 'Segoe UI',
    },
  };
  const historicalPreview = {
    ...preview,
    artifact: { ...preview.artifact, revision: options.revision },
  };
  const working = {
    version: 1,
    submissionId: options.submissionId,
    scope,
    preview: historicalPreview,
    requestRef: `${options.label.toLowerCase()}-history-request`,
    requestRevision: `${options.label.toLowerCase()}-history-request-revision`,
    state,
  };
  const workingBytes = jsonBytes(working);
  const capture = {
    mode: 'fresh-viewport',
    browser: 'Chromium/133.0.0.0',
    colorSpace: 'srgb',
    warnings: ['Fresh source rendering.'],
    width: viewport.width,
    height: viewport.height,
    viewport,
    beforeSignature: state.view.signature,
    afterSignature: state.view.signature,
    sourceImageRevision: hash(`${options.label}-source-image`),
    overlayRevision: hash(`${options.label}-overlay`),
    selectors: [],
  };
  const revisionText = `${options.label} requested revision.`;
  const report = buildReport(working, capture, revisionText);
  const image = historyPng(capture.width, capture.height);
  const provenance = {
    version: 1,
    submissionId: options.submissionId,
    scope,
    requestRef: working.requestRef,
    requestRevision: working.requestRevision,
    preview: historicalPreview,
    workingRevision: hash(workingBytes),
    annotationRevision: hash(JSON.stringify(state.annotations)),
    reportRevision: hash(report),
    imageRevision: hash(image),
    revisionText,
    capture,
  };
  const directory = `${path.posix.dirname(scope.specPath)}/reviews/${options.submissionId}`;
  write(root, `${directory}/working.json`, workingBytes);
  write(root, `${directory}/report.md`, report);
  write(root, `${directory}/annotated.png`, image);
  write(root, `${directory}/provenance.json`, jsonBytes(provenance));
  return {
    submissionId: options.submissionId,
    label: options.label,
    preview: historicalPreview,
    report,
  };
}

/** @template T @param {()=>T|Promise<T>} probe @param {string} label @param {number} [timeout] */
async function until(probe, label, timeout = DEADLINE) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      const value = await probe();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`Timed out waiting for ${label}${last ? `: ${last}` : ''}`);
}

class Cdp {
  /** @param {string} url */
  constructor(url) {
    this.socket = new WebSocket(url);
    this.next = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.closed = new Promise(resolve => {
      this.socket.addEventListener('close', resolve, { once: true });
    });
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
      for (const listener of this.listeners.get(message.method) ?? []) {
        listener(message.params, message.sessionId);
      }
    });
    this.socket.addEventListener('close', () => {
      for (const pending of this.pending.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error('CDP socket closed'));
      }
      this.pending.clear();
      this.listeners.clear();
    });
  }

  /**
   * @param {string} method
   * @param {Record<string,unknown>} [params]
   * @param {string} [sessionId]
   */
  send(method, params = {}, sessionId) {
    const id = this.next++;
    const promise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP command deadline: ${method}`));
      }, 45_000);
      this.pending.set(id, { resolve, reject, timer });
    });
    this.socket.send(JSON.stringify({
      id,
      method,
      params,
      ...(sessionId ? { sessionId } : {}),
    }));
    return promise;
  }

  /**
   * @param {string} method
   * @param {(value:any, sessionId?:string)=>void} listener
   */
  on(method, listener) {
    const listeners = this.listeners.get(method) ?? [];
    listeners.push(listener);
    this.listeners.set(method, listeners);
    return () => {
      const current = this.listeners.get(method);
      if (!current) return;
      const index = current.indexOf(listener);
      if (index !== -1) current.splice(index, 1);
      if (!current.length) this.listeners.delete(method);
    };
  }

  close() {
    if (this.socket.readyState !== WebSocket.CLOSING
      && this.socket.readyState !== WebSocket.CLOSED) this.socket.close();
    return this.closed;
  }
}

/** @param {number} root */
function browserDescendants(root) {
  if (process.platform === 'win32') return [];
  const output = spawnSync('ps', ['-axo', 'pid=,ppid='], {
    encoding: 'utf8',
    timeout: 1_000,
    maxBuffer: 1024 * 1024,
  });
  if (output.error) throw output.error;
  if (output.status !== 0) throw new Error(`Could not inventory browser descendants (ps exit ${output.status}).`);
  const byParent = new Map();
  for (const line of output.stdout.split('\n')) {
    const match = /^\s*(\d+)\s+(\d+)\s*$/.exec(line);
    if (!match) continue;
    const children = byParent.get(Number(match[2])) ?? [];
    children.push(Number(match[1]));
    byParent.set(Number(match[2]), children);
  }
  const found = [];
  const visit = pid => {
    for (const child of byParent.get(pid) ?? []) {
      visit(child);
      found.push(child);
    }
  };
  visit(root);
  return found;
}

/** @param {number} pid */
function browserPidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error?.code === 'ESRCH') return false;
    throw error;
  }
}

/** @param {number[]} pids */
function liveBrowserPids(pids) {
  return pids.filter(browserPidAlive);
}

/** @param {ReturnType<typeof spawn>} child */
function browserHandlesClosed(child) {
  return (child.exitCode !== null || child.signalCode !== null)
    && child.stdio.every(stream => !stream || stream.closed || stream.destroyed);
}

/**
 * Reap only the browser and descendants observed beneath its exact spawned PID.
 * @param {ReturnType<typeof spawn>} child
 */
async function stopBrowser(child) {
  if (!child.pid) return [];
  const errors = [];
  let owned = [child.pid];
  try {
    if (browserPidAlive(child.pid)) {
      owned = [...new Set([child.pid, ...browserDescendants(child.pid)])];
    }
  } catch (error) {
    errors.push(new Error(`Could not inventory descendants of owned browser pid ${child.pid}.`, { cause: error }));
  }
  const signal = (pids, name) => {
    for (const pid of pids) {
      try {
        process.kill(pid, name);
      } catch (error) {
        if (error?.code !== 'ESRCH') {
          errors.push(new Error(`Could not send ${name} to owned browser pid ${pid}.`, { cause: error }));
        }
      }
    }
  };
  signal(owned, 'SIGTERM');
  let survivors = owned;
  await until(() => {
    survivors = liveBrowserPids(owned);
    return survivors.length === 0;
  }, 'all exact browser processes to exit after SIGTERM', 3_000).catch(() => {});
  if (survivors.length) {
    signal(survivors, 'SIGKILL');
    await until(() => {
      survivors = liveBrowserPids(survivors);
      return survivors.length === 0;
    }, 'all exact browser processes to exit after SIGKILL', 2_000)
      .catch(error => errors.push(error));
  }
  if (!browserHandlesClosed(child)) {
    await until(() => browserHandlesClosed(child), 'owned browser child-process handles to close', 1_000)
      .catch(() => {});
  }
  if (!browserHandlesClosed(child)) {
    for (const stream of child.stdio) stream?.destroy();
    await until(() => browserHandlesClosed(child), 'owned browser pipes to close', 1_000)
      .catch(error => errors.push(error));
  }
  if (survivors.length) errors.push(new Error(`Owned browser pids did not exit: ${survivors.join(', ')}.`));
  if (errors.length === 1) throw errors[0];
  if (errors.length > 1) throw new AggregateError(errors, 'Owned browser process cleanup failed.');
  return owned;
}

/** @param {{browser:ReturnType<typeof spawn>,page?:Cdp,profile:string}} state */
async function cleanupBrowserDriver(state) {
  const outcomes = await Promise.allSettled([
    Promise.resolve().then(() => state.page?.close()),
    stopBrowser(state.browser),
  ]);
  const errors = outcomes.filter(({ status }) => status === 'rejected')
    .map(({ reason }) => reason);
  try {
    fs.rmSync(state.profile, {
      recursive: true,
      force: true,
      maxRetries: 4,
      retryDelay: 50,
    });
  } catch (error) {
    errors.push(new Error(`Could not remove owned browser profile ${state.profile}.`, { cause: error }));
  }
  if (fs.existsSync(state.profile)) errors.push(new Error(`Owned browser profile still exists: ${state.profile}.`));
  if (errors.length === 1) throw errors[0];
  if (errors.length > 1) throw new AggregateError(errors, 'Owned browser driver cleanup failed.');
}

/**
 * Run every independently owned cleanup before retaining all failures.
 * @param {Array<()=>unknown|Promise<unknown>>} steps
 */
async function runCleanupSteps(...steps) {
  const errors = [];
  for (const step of steps) {
    try {
      await step();
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length === 1) throw errors[0];
  if (errors.length > 1) throw new AggregateError(errors, 'Multiple owned test cleanups failed.');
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

/**
 * Read-only evaluation for diagnostics. Unlike the interaction helper above,
 * this never grants a transient user activation.
 * @param {Cdp} page
 * @param {string} expression
 * @param {{sessionId?:string,contextId?:number}} [route]
 */
async function observeRuntime(page, expression, route = {}) {
  const result = await page.send('Runtime.evaluate', {
    expression,
    ...(route.contextId ? { contextId: route.contextId } : {}),
    awaitPromise: true,
    returnByValue: true,
  }, route.sessionId);
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description
      ?? result.exceptionDetails.text);
  }
  return result.result?.value;
}

async function startBrowser(deviceScaleFactor = 1, stabilizeHeadlessTimeline = false, captureParity = false) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t011-profile-'));
  const browser = spawn(BROWSER, [
    '--headless=new',
    // Pixel comparisons need the production capture's raster path and sRGB
    // space. Disabling GPU only in the owner changed text edges by six levels.
    ...(captureParity ? ['--force-color-profile=srgb'] : ['--disable-gpu']),
    '--disable-backgrounding-occluded-windows',
    ...(stabilizeHeadlessTimeline ? [
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-features=CalculateNativeWinOcclusion',
    ] : []),
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-allow-origins=*',
    '--remote-debugging-port=0',
    `--force-device-scale-factor=${deviceScaleFactor}`,
    `--user-data-dir=${profile}`,
    'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  let launchError;
  let page;
  browser.stderr.on('data', (value) => { stderr += value; });
  browser.once('error', (error) => { launchError = error; });
  try {
    const port = await until(() => {
      if (launchError) return launchError;
      if (browser.exitCode !== null || browser.signalCode !== null) {
        return new Error(`browser exited before CDP startup: ${stderr}`);
      }
      const active = path.join(profile, 'DevToolsActivePort');
      if (!fs.existsSync(active)) return null;
      const first = fs.readFileSync(active, 'utf8').split(/\r?\n/)[0];
      return /^\d+$/.test(first) ? Number(first) : null;
    }, 'owned browser startup');
    if (port instanceof Error) throw port;
    const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
    const target = stabilizeHeadlessTimeline
      ? (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json())
        .find(candidate => candidate.type === 'page')
      : await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
    if (!target?.webSocketDebuggerUrl) throw new Error('owned browser has no debuggable page target');
    page = new Cdp(target.webSocketDebuggerUrl);
    await page.open();
    await Promise.all([
      page.send('Page.enable'),
      page.send('Runtime.enable'),
      page.send('Network.enable'),
      page.send('Accessibility.enable'),
    ]);
    if (stabilizeHeadlessTimeline) {
      await page.send('Page.bringToFront');
      await page.send('Emulation.setFocusEmulationEnabled', {enabled:true});
    }
    return { browser, page, profile, version };
  } catch (error) {
    error.message += ` (owned launch pid=${browser.pid}, exit=${browser.exitCode}, signal=${browser.signalCode}, stderr=${stderr})`;
    try {
      await cleanupBrowserDriver({ browser, page, profile });
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], 'Owned browser launch and cleanup both failed.');
    }
    throw error;
  }
}

function installEmptyBoard() {
  // Match the owned Node-child fixture in browser.test.mjs and provider tests.
  // Windows execFile cannot execute a .cmd shim without a shell.
  const original = childProcess.execFile, children = new Set();
  childProcess.execFile = (file, args, options, callback) => {
    if (file !== 'bd') return original(file, args, options, callback);
    assert.notEqual(path.resolve(options.cwd), ROOT, 'board reads belong only to disposable workspaces');
    assert.deepEqual(args, ['list', '--all', '--limit', '0', '--json']);
    const child = original(process.execPath, ['-e', 'process.stdout.write("[]")'], options, callback);
    children.add(child);
    child.once('close', () => children.delete(child));
    return child;
  };
  syncBuiltinESMExports();
  return {
    async close() {
      childProcess.execFile = original;
      syncBuiltinESMExports();
      await Promise.all([...children].map(child => new Promise(resolve => {
        child.once('close', resolve);
        child.kill('SIGKILL');
      })));
    },
  };
}

function installFailingCaptureBrowser() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t012-capture-browser-'));
  const bin = path.join(root, 'bin');
  const receipt = path.join(root, 'receipt.json');
  fs.mkdirSync(bin);
  const executable = path.join(bin, 'microsoft-edge');
  fs.writeFileSync(executable, [
    `#!${process.execPath}`,
    "const fs = require('node:fs');",
    `const receipt = ${JSON.stringify(receipt)};`,
    'let count = 0;',
    'try { count = JSON.parse(fs.readFileSync(receipt, "utf8")).count; } catch {}',
    "const profile = process.argv.find((value) => value.startsWith('--user-data-dir='))?.slice(16) ?? null;",
    'fs.writeFileSync(receipt, JSON.stringify({ count: count + 1, pid: process.pid, profile }));',
    'process.exit(23);',
    '',
  ].join('\n'), { mode: 0o755 });
  const originalPath = process.env.PATH;
  process.env.PATH = `${bin}${path.delimiter}${originalPath ?? ''}`;
  return {
    executable,
    read() {
      return JSON.parse(fs.readFileSync(receipt, 'utf8'));
    },
    close() {
      if (originalPath === undefined) delete process.env.PATH;
      else process.env.PATH = originalPath;
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}

function installIncompatibleCaptureBrowser() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t004-capture-browser-'));
  const bin = path.join(root, 'bin');
  fs.mkdirSync(bin);
  const executable = path.join(
    bin,
    process.platform === 'win32' ? 'msedge.exe' : 'microsoft-edge',
  );
  fs.copyFileSync(process.execPath, executable, fs.constants.COPYFILE_EXCL);
  if (process.platform !== 'win32') fs.chmodSync(executable, 0o755);
  const originalPath = process.env.PATH;
  process.env.PATH = `${bin}${path.delimiter}${originalPath ?? ''}`;
  return {
    executable,
    nodeExecutable:process.execPath,
    nodeSha256:sha256(fs.readFileSync(process.execPath)),
    executableSha256:sha256(fs.readFileSync(executable)),
    close() {
      if (originalPath === undefined) delete process.env.PATH;
      else process.env.PATH = originalPath;
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}

/**
 * @param {string} root
 * @param {string|null} [target]
 * @param {((adapter:ReturnType<typeof createReview>)=>any)|null} [wrapReview]
 * @param {any} [githubSession] the extension's one GitHub sign-in (089), as production gives every Canvas
 */
async function createFixture(root, target = null, wrapReview = null, githubSession = null) {
  fs.mkdirSync(root, { recursive: true });
  const baseAdapter = createReview({ root });
  const adapter = wrapReview ? wrapReview(baseAdapter) : baseAdapter;
  const provider = createNeedsYou({ root, reviewAdapter: adapter });
  const sends = [];
  const session = {
    sessionId: randomUUID(),
    rpc: {
      queue: {
        pendingItems: async () => ({
          items: [],
          steeringMessages: [],
          inFlightSteeringCount: 0,
        }),
      },
    },
    send: async (input) => {
      const messageId = randomUUID();
      sends.push(input);
      provider.onEvent({
        id: randomUUID(),
        type: 'user.message',
        data: { content: input.prompt, messageId, delivery: 'idle' },
      });
      return messageId;
    },
  };
  provider.bindSession(/** @type {any} */ (session));
  provider.onEvent({ id: randomUUID(), type: 'session.idle', data: { aborted: false } });
  const instanceId = `t011-${randomUUID()}`;
  const instance = await openInstance(
    instanceId,
    () => {},
    null,
    { root, ...(target ? { target } : {}) },
    provider,
    null,
    githubSession,
  );
  return {
    adapter,
    instance,
    instanceId,
    provider,
    root,
    sends,
    session,
    async close({ removeRoot = true } = {}) {
      provider.dispose();
      const closing = closeInstance(instanceId);
      await until(() => !instance.server.listening, 'owned fixture stops accepting connections');
      // Drain only this fixture's streams after listening ends. A live browser
      // must not strand teardown with a reconnecting EventSource.
      instance.server.closeAllConnections();
      await closing;
      if (removeRoot) fs.rmSync(root, { recursive: true, force: true });
    },
  };
}

/** @param {ReturnType<typeof createFixture> extends Promise<infer T> ? T : never} fixture @param {string} kind @param {any} fields @param {any} [scope] */
function requestFor(fixture, kind, fields, scope = { kind: 'session' }) {
  return {
    owner: 'dude',
    requestRef: randomUUID(),
    revision: randomUUID(),
    class: kind,
    scope,
    source: scope.kind === 'session'
      ? { kind: 'session', revision: randomUUID() }
      : {
        kind: 'file',
        path: scope.ideaPath,
        revision: hash(fs.readFileSync(path.join(fixture.root, ...scope.ideaPath.split('/')))),
      },
    prompt: `Current ${kind} question`,
    whyHuman: 'This exact human choice changes the requested outcome.',
    unblocks: 'The current owner can continue with the chosen outcome.',
    blocking: true,
    fields,
  };
}

/** @param {ReturnType<typeof createFixture> extends Promise<infer T> ? T : never} fixture @param {any} request */
async function publish(fixture, request) {
  const controller = new AbortController();
  const invocation = {
    sessionId: fixture.session.sessionId,
    toolName: 'dude_needs_you',
    toolCallId: randomUUID(),
    signal: controller.signal,
  };
  const result = fixture.provider.tool.handler({ op: 'request', request }, invocation);
  const record = await until(
    () => fixture.provider.read().requests.find((item) => (
      item.request.requestRef === request.requestRef && item.phase === 'pending'
    )),
    `published ${request.requestRef}`,
  );
  return { controller, record, result };
}

/** @param {ReturnType<typeof createFixture> extends Promise<infer T> ? T : never} fixture @param {any} receipt @param {string} outcome @param {any} source @param {Record<string,unknown>} [extra] */
async function acknowledge(fixture, receipt, outcome, source, extra = {}) {
  const result = await fixture.provider.tool.handler({
    op: 'acknowledge',
    acknowledgment: {
      receiptId: receipt.receiptId,
      owner: receipt.owner,
      requestRef: receipt.requestRef,
      scope: receipt.scope,
      previousRevision: receipt.previousRevision,
      recognizes: receipt.recognizes,
      outcome,
      note: `Owner ${outcome} this exact response after rereading.`,
      source,
      ...extra,
    },
  }, {
    sessionId: fixture.session.sessionId,
    toolName: 'dude_needs_you',
    toolCallId: randomUUID(),
    signal: new AbortController().signal,
  });
  const body = JSON.parse(result.textResultForLlm);
  assert.equal(body.status, outcome);
  return body;
}

function button(text) {
  return `[...document.querySelectorAll('button')].find((node) => node.innerText.trim() === ${JSON.stringify(text)} && node.getClientRects().length)`;
}

function describedText(expression) {
  return `(() => {
    const node = ${expression};
    return (node?.getAttribute('aria-describedby') || '').split(/\\s+/).filter(Boolean)
      .map(id => document.getElementById(id)?.textContent.replace(/\\s+/g, ' ').trim() || '')
      .filter(Boolean).join(' ');
  })()`;
}

function field(label) {
  return `(() => {
    const label = [...document.querySelectorAll('label')].find((node) => node.textContent.trim() === ${JSON.stringify(label)});
    return label && document.getElementById(label.htmlFor);
  })()`;
}

/** @param {Cdp} page @param {string} expression */
async function click(page, expression) {
  await until(() => evaluate(page, `Boolean(${expression})`), `rendered target ${expression}`);
  // Fluent's portaled surface can exist at its provisional origin before
  // positioning/paint. Two wall-clock reads there are not a stable recipient.
  await settleFocusPaint(page);
  let prior;
  const point = await until(async () => {
    const next = await evaluate(page, `(() => {
      const node = ${expression};
      if (!node) return null;
      node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const rect = node.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const hit = document.elementFromPoint(x, y);
      return {
        x, y, width: rect.width, height: rect.height,
        disabled: node.matches(':disabled,[aria-disabled="true"]'),
        hit: Boolean(hit && (node === hit || node.contains(hit))),
        recipient: hit ? { tag:hit.tagName, role:hit.getAttribute('role'),
          label:hit.getAttribute('aria-label'), text:hit.textContent?.slice(0,100) } : null,
      };
    })()`);
    const stable = next?.hit && !next.disabled && next.width >= 24 && next.height >= 24
      && prior?.x === next.x && prior?.y === next.y;
    prior = next;
    return stable ? next : null;
  }, `stable, enabled 24px target ${expression}`).catch(error => {
    error.message += `; last native hit-test: ${JSON.stringify(prior)}`;
    throw error;
  });
  await evaluate(page, `(() => {
    const node = ${expression};
    const describe = element => ({tag:element?.tagName,role:element?.getAttribute('role'),
      label:element?.getAttribute('aria-label'),text:element?.textContent?.slice(0,100)});
    const probe = {expected:describe(node),point:${JSON.stringify(point)},events:[]};
    const receive = event => probe.events.push({type:event.type,isTrusted:event.isTrusted,
      target:describe(event.target),intended:node.contains(event.target),connected:node.isConnected,
      rect:node.getBoundingClientRect().toJSON(),x:event.clientX,y:event.clientY,at:performance.now(),
      hasFocus:document.hasFocus(),hit:describe(document.elementFromPoint(event.clientX,event.clientY))});
    for (const type of ['pointerdown','pointerup','click']) document.addEventListener(type, receive, true);
    window.__t011ReadClick = () => {
      for (const type of ['pointerdown','pointerup','click']) document.removeEventListener(type, receive, true);
      delete window.__t011ReadClick;
      return probe;
    };
  })()`);
  await page.send('Input.dispatchMouseEvent', {
    type: 'mousePressed', x: point.x, y: point.y, button: 'left', buttons: 1, clickCount: 1,
  });
  await page.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased', x: point.x, y: point.y, button: 'left', buttons: 0, clickCount: 1,
  });
  const delivered = await observeRuntime(page, 'window.__t011ReadClick()');
  assert.ok(delivered.events.some(event => event.type === 'pointerdown' && event.isTrusted && event.intended),
    `native press must reach the hit-tested target: ${JSON.stringify(delivered)}`);
}

/**
 * 100: Review opens in Play, where the mock takes the input. Pause locks the
 * screen that is shown, and only then do the tools mark it. A Review that was
 * left in Pause is only waited for.
 * @param {Cdp} page
 */
async function pauseReview(page) {
  const mode = `document.querySelector('[data-review-tools] [aria-keyshortcuts="P"]')`;
  await until(() => evaluate(page, `Boolean(${mode}) && !${mode}.matches('[aria-disabled="true"]')`), 'Review ready to play or pause', 60_000);
  if (await evaluate(page, `document.querySelector('[data-review-workspace]').dataset.reviewMode === 'play'`)) await click(page, mode);
  await until(() => evaluate(page, `Boolean(document.querySelector('[data-review-tools] [aria-label="Box (B)"]:not([aria-disabled="true"])'))`),
    'a locked screen under its tools', 60_000);
}

/** The saved state that Review always shows below the mock. @param {Cdp} page */
async function markupSaved(page) {
  await until(() => evaluate(page, `/^Saved/.test(document.querySelector('.dude-review-footer')?.innerText.trim())`), 'saved markup', 30_000);
}

/** 100: Send names the screens it includes and asks once. @param {Cdp} page */
async function sendAnnotations(page) {
  await click(page, button('Send annotations'));
  await click(page, `[...document.querySelectorAll('[role="alertdialog"] button')].find(node => node.innerText.trim() === 'Send annotations')`);
}

/** 100: Review shows the exact revision once its mock plays, which is what an approval needs. @param {Cdp} page @param {string} label */
async function reviewPlays(page, label) {
  await until(() => evaluate(page, `document.querySelector('[data-review-workspace]')?.dataset.reviewMode === 'play'
    && document.querySelector('[data-review-tools] [aria-keyshortcuts="P"]')?.getAttribute('aria-disabled') !== 'true'`), label, 60_000);
}

/** 100: a mock with something to repeat. "Roll" shows a number that no replay can show again. */
const STEPS_MOCK = [
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Team settings</title><style>',
  'body{margin:0;font:16px/1.5 system-ui;background:#fff;color:#242424}h1{margin:0;padding:24px 32px 0;font-size:24px}',
  'button,p{position:absolute;top:80px;height:40px;margin:0;font:inherit}#members{left:32px;width:140px}#roll{left:192px;width:80px}',
  '#list{left:32px;top:140px;width:240px;height:60px;border:2px solid #0f6cbd}</style></head>',
  '<body><h1>Team settings</h1><button id="members">Members</button><button id="roll">Roll</button><p id="list">Three settings</p><script>',
  'let opened = 0;members.onclick = () => { list.textContent = `Members, opened ${++opened} times`; };',
  'roll.onclick = () => { list.textContent = String(Math.random()); };</script></body></html>',
].join('');
const MEMBERS = [100, 100], ROLL = [230, 100], LIST = [[24, 132], [290, 210]];

/** From the locked screen back into the mock, until it takes a press again. @param {Cdp} page */
async function playOn(page) {
  await click(page, button('Play the mockup'));
  await reviewPlays(page, 'Play again');
  await settleFocusPaint(page);
}

/** @param {string} label */
const reviewTool = label => `document.querySelector('[data-review-tools] [aria-label="${label}"]')`;

/**
 * 100: one published design preview, opened in Review from its closed work item.
 * @param {import('node:test').TestContext} context
 * @param {string} slug
 * @param {{html?:string,width?:number,height?:number,wrap?:(adapter:any)=>any}} options
 * @param {(review:any) => Promise<void>} run
 */
async function withReview(context, slug, { html, width = 1440, height = 900, wrap }, run) {
  if (!browserReady(context)) return;
  const board = installEmptyBoard(), root = fs.mkdtempSync(path.join(os.tmpdir(), `dude-canvas-${slug}-`));
  let fixture, publication, driver;
  try {
    const feature = createIdea(root, 906, slug, 'defined', '# Tasks\n\n- [x] T001@dddddddd Closed fixture remains review-eligible.\n');
    const preview = createPreview(root, /** @type {any} */ (feature), html);
    fixture = await createFixture(root, null, wrap);
    publication = await publish(fixture, requestFor(fixture, 'preview', preview, { kind: 'feature', ideaPath: feature.ideaPath, specPath: feature.specPath }));
    driver = await startBrowser(1, true);
    const { page } = driver, errors = [], saves = [];
    page.on('Runtime.exceptionThrown', event => errors.push(event.exceptionDetails));
    page.on('Network.requestWillBeSent', event => { if (event.request.url.endsWith('/api/needs-you/review/save')) saves.push(event.requestId); });
    await viewport(page, width, 'light', height);
    await page.send('Page.navigate', { url: fixture.instance.url });
    await visible(page, 'Connected');
    await choose(page, 'Show', 'Closed');
    await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
    await openFeatureReview(page);
    await reviewPlays(page, `${slug} plays`);
    await settleFocusPaint(page);
    const reviews = path.join(root, ...path.posix.dirname(/** @type {string} */ (feature.specPath)).split('/'), 'reviews');
    const file = name => path.join(reviews, fs.readdirSync(reviews)[0], name);
    await run({
      page, feature, fixture, publication, saves,
      bytes: () => (fs.existsSync(reviews) ? fs.readFileSync(file('working.json'), 'utf8') : null),
      saved: () => (fs.existsSync(reviews) ? JSON.parse(fs.readFileSync(file('working.json'), 'utf8')).state : null),
      /** Another panel saved this draft in the meantime. */
      newer: change => {
        const working = JSON.parse(fs.readFileSync(file('working.json'), 'utf8'));
        change(working.state);
        fs.writeFileSync(file('working.json'), jsonBytes(working));
      },
      notice: () => evaluate(page, `document.querySelector('[data-review-feedback]')?.innerText.replace(/\\s+/g, ' ').trim() ?? ''`),
      names: () => evaluate(page, `[...document.querySelectorAll('[data-review-snapshots] .dude-screen-name')].map(node => node.getAttribute('aria-label'))`),
      focus: () => evaluate(page, `(() => { const node = document.activeElement; return (node.getAttribute('aria-label') || node.labels?.[0]?.innerText || node.innerText || node.className).replace(/\\s+/g, ' ').trim(); })()`),
      ask: async label => {
        await until(() => evaluate(page, `Boolean(document.querySelector('[role="alertdialog"]'))`), `the question before ${label}`);
        await click(page, `[...document.querySelectorAll('[role="alertdialog"] button')].find(node => node.innerText.trim() === ${JSON.stringify(label)})`);
      },
    });
    assert.deepEqual(errors, []);
  } finally {
    if (publication) { publication.controller.abort(); await publication.result.catch(() => {}); }
    if (driver) await cleanupBrowserDriver(driver);
    if (fixture) await fixture.close();
    await board.close();
  }
}

/** Press, move, and release the mouse at places of the shown screen. Without an end it is one click. @param {Cdp} page @param {number[]} from @param {number[]} [to] */
async function onScreen(page, from, to = from) {
  const frame = await evaluate(page, `(() => { const { left, top } = document.querySelector('.dude-review-frame').getBoundingClientRect(); return { left, top }; })()`);
  await mouse(page, [frame.left + from[0], frame.top + from[1]], [frame.left + to[0], frame.top + to[1]]);
}

/** @param {Cdp} page @param {number[]} from @param {number[]} [to] */
async function mouse(page, from, to = from) {
  const send = (type, [x, y], buttons) => page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
  await send('mouseMoved', from, 0);
  await send('mousePressed', from, 1);
  if (to !== from) for (const part of [0.5, 1]) await send('mouseMoved', from.map((value, axis) => value + (to[axis] - value) * part), 1);
  await send('mouseReleased', to, 0);
}

/** Draw one box and wait until the engine has placed it. @param {Cdp} page @param {number[]} from @param {number[]} to */
async function drawBox(page, from, to) {
  const count = `document.querySelectorAll('.dude-review-overlay g[data-annotation]').length`, before = await evaluate(page, count);
  if (await evaluate(page, `${reviewTool('Box (B)')}.getAttribute('aria-pressed') !== 'true'`)) await click(page, reviewTool('Box (B)'));
  await onScreen(page, from, to);
  await until(async () => await evaluate(page, count) === before + 1, `box ${before + 1}`);
}

/** @param {Cdp} page */
async function openReviewDetails(page) {
  const surface = `document.querySelector('[data-slot="popover-content"][aria-label="Notes and more"]:not([data-closed])')`;
  if (!await evaluate(page, `Boolean(${surface}?.getClientRects().length)`)) {
    await click(page, button('Notes and more'));
  }
  await until(
    () => evaluate(page, `Boolean(${surface}?.getClientRects().length)`),
    'Notes and more disclosure',
  );
}

/** @param {Cdp} page */
async function closeReviewDetails(page) {
  const surface = `document.querySelector('[data-slot="popover-content"][aria-label="Notes and more"]:not([data-closed])')`;
  if (!await evaluate(page, `Boolean(${surface}?.getClientRects().length)`)) return;
  await click(page, button('Notes and more'));
  await until(
    () => evaluate(page, `!${surface}?.getClientRects().length`),
    'Notes and more disclosure exit',
  );
}

/**
 * Click an already-visible control without scrollIntoView. This keeps the
 * short-panel reachability oracle from repairing the geometry it measures.
 * @param {Cdp} page
 * @param {string} expression
 */
async function clickAtCurrentPosition(page, expression) {
  await settleFocusPaint(page);
  let prior;
  const point = await until(async () => {
    const next = await evaluate(page, `(() => {
      const node = ${expression};
      if (!node || node.matches(':disabled,[aria-disabled="true"]')) return null;
      const rect = node.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const hit = document.elementFromPoint(x, y);
      return {
        x, y, width: rect.width, height: rect.height,
        onScreen: rect.left >= 0 && rect.top >= 0
          && rect.right <= document.documentElement.clientWidth
          && rect.bottom <= document.documentElement.clientHeight,
        hit: Boolean(hit && (node === hit || node.contains(hit))),
      };
    })()`);
    const stable = next?.onScreen && next.hit && next.width >= 24 && next.height >= 24
      && prior?.x === next.x && prior?.y === next.y;
    prior = next;
    return stable ? next : null;
  }, `stable current-position target ${expression}`);
  await page.send('Input.dispatchMouseEvent', {
    type: 'mousePressed', x: point.x, y: point.y, button: 'left', buttons: 1, clickCount: 1,
  });
  await page.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased', x: point.x, y: point.y, button: 'left', buttons: 0, clickCount: 1,
  });
}

/**
 * Save the working Review markup once, whether Save markup or Review's own
 * autosave performs that save.
 *
 * Each annotation edit or caret change re-arms Review's 700 ms autosave, so a
 * slow run can reach Save markup after the markup is already saved, when the
 * control is rightly inactive. Wait until two consecutive reads, with no save
 * recorded between them, agree that the control is either pressable as click()
 * requires or inactive only because the markup is saved. A pressable control
 * gets one native press and must yield exactly one working save. An autosave
 * landing before that press replaces the explicit save and does not add to
 * it, because save() awaits the in-flight save and posts only a dirty
 * revision. Any other inactive state still fails at the deadline.
 * @param {Cdp} page
 * @param {{url:string}[]} network the test's recorded Network.requestWillBeSent entries
 * @param {ReturnType<typeof evidence>} output
 */
async function saveWorkingMarkup(page, network, output) {
  const saveCount = () => network.filter(({ url }) => url.endsWith('/api/needs-you/review/save')).length;
  const alreadySaved = 'Markup is already saved. Your work is kept as you go, so there is nothing waiting to save.';
  const savedState = `${button('Save markup')}.matches('[aria-disabled="true"]')
    && ${describedText(button('Save markup'))} === ${JSON.stringify(alreadySaved)}`;
  let lastObservation;
  const activation = await until(async () => {
    const saves = saveCount();
    const next = { saves, ...await evaluate(page, `(() => {
      const node = ${button('Save markup')};
      const rect = node.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const hit = document.elementFromPoint(x, y);
      return {
        x, y, width: rect.width, height: rect.height,
        enabled: !node.disabled && node.getAttribute('aria-disabled') !== 'true',
        hit: Boolean(hit && (node === hit || node.contains(hit))),
        saved: ${savedState},
        disabled: node.disabled,
        ariaDisabled: node.getAttribute('aria-disabled'),
        description: ${describedText(button('Save markup'))},
      };
    })()`) };
    const prior = lastObservation;
    lastObservation = next;
    if (!prior || prior.saves !== next.saves || prior.x !== next.x || prior.y !== next.y) return null;
    const pressable = [prior, next].every((read) => read.enabled && read.hit
      && read.width >= 24 && read.height >= 24);
    return pressable || (prior.saved && next.saved) ? next : null;
  }, 'Save markup pressable or already saved').catch((error) => {
    error.message += `; last Save markup observation: ${JSON.stringify(lastObservation)}`;
    throw error;
  });
  if (activation.enabled) {
    await evaluate(page, `(() => {
      const node = ${button('Save markup')};
      const events = [];
      const receive = (event) => events.push({ type: event.type, isTrusted: event.isTrusted,
        intended: node.contains(event.target) });
      document.addEventListener('pointerdown', receive, true);
      window.__t011ReadSaveActivation = () => {
        document.removeEventListener('pointerdown', receive, true);
        delete window.__t011ReadSaveActivation;
        return events;
      };
    })()`);
    await page.send('Input.dispatchMouseEvent', {
      type: 'mousePressed', x: activation.x, y: activation.y, button: 'left', buttons: 1, clickCount: 1,
    });
    await page.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased', x: activation.x, y: activation.y, button: 'left', buttons: 0, clickCount: 1,
    });
    const delivered = await observeRuntime(page, 'window.__t011ReadSaveActivation()');
    assert.ok(delivered.some((event) => event.type === 'pointerdown' && event.isTrusted && event.intended),
      `native press must reach the pressable Save markup control: ${JSON.stringify({ activation, delivered })}`);
  }
  await until(
    async () => saveCount() >= activation.saves + (activation.enabled ? 1 : 0)
      && await evaluate(page, savedState),
    'one working-markup save',
  );
  if (activation.enabled) {
    assert.equal(saveCount(), activation.saves + 1,
      'one pressable Save markup activation performs exactly one working save');
  } else {
    assert.deepEqual(
      { disabled: activation.disabled, ariaDisabled: activation.ariaDisabled, description: activation.description },
      { disabled: false, ariaDisabled: 'true', description: alreadySaved },
      'an autosaved Save markup stays focusable and is inactive only because the markup is saved',
    );
  }
  const workingSave = {
    path: activation.enabled ? 'explicit' : 'autosaved',
    savesBefore: activation.saves,
    savesAfter: saveCount(),
  };
  writeEvidenceJson(output, 'working-markup-save', { ...workingSave, observation: activation });
  return workingSave;
}

/** @param {Cdp} page @param {string} expression @param {string} value */
async function fill(page, expression, value) {
  await until(
    () => evaluate(page, `Boolean(${expression} && !${expression}.disabled)`),
    `enabled field ${expression}`,
  );
  await evaluate(page, `(() => {
    const node = ${expression};
    node.focus();
    node.select?.();
  })()`);
  await page.send('Input.insertText', { text: value });
}

/** @param {Cdp} page @param {string} key @param {string} [code] @param {number} [modifiers] */
async function press(page, key, code = key, modifiers = 0) {
  const virtual = {
    Enter: 13, Tab: 9, Escape: 27, Home: 36, ' ': 32,
    ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39,
  }[key] ?? 0;
  await page.send('Input.dispatchKeyEvent', {
    type: 'keyDown', key, code, modifiers,
    windowsVirtualKeyCode: virtual,
    nativeVirtualKeyCode: virtual,
    ...(key === 'Enter' ? { text: '\r', unmodifiedText: '\r' } : {}),
  });
  await page.send('Input.dispatchKeyEvent', {
    type: 'keyUp', key, code, modifiers,
    windowsVirtualKeyCode: virtual, nativeVirtualKeyCode: virtual,
  });
}

/**
 * Dispatch a non-text navigation key through CDP's native-key path.
 *
 * `keyDown` rather than `rawKeyDown`: once sequential Tab navigation has handed
 * focus past the end of the document, the browser process suppresses the next
 * keyboard event it receives and only a `keyDown` clears that suppression. A
 * `rawKeyDown` is dropped there before the renderer sees it, so no `keydown` is
 * dispatched and no default action runs. Both types produce the identical DOM
 * `keydown` for a non-text key; only the browser-side pre-handler differs.
 * @param {Cdp} page
 * @param {string} key
 * @param {string} [code]
 * @param {number} [modifiers]
 */
async function pressNavigationKey(page, key, code = key, modifiers = 0) {
  const virtual = {
    Tab: 9, PageDown: 34, Home: 36, End: 35,
    ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39,
  }[key] ?? 0;
  await page.send('Input.dispatchKeyEvent', {
    type: 'keyDown', key, code, modifiers,
    windowsVirtualKeyCode: virtual, nativeVirtualKeyCode: virtual,
  });
  await page.send('Input.dispatchKeyEvent', {
    type: 'keyUp', key, code, modifiers,
    windowsVirtualKeyCode: virtual, nativeVirtualKeyCode: virtual,
  });
}

/** @param {Cdp} page @param {string} label @param {string} option */
async function choose(page, label, option) {
  if (label === 'Show') {
    const scopeButton = `[...document.querySelectorAll('[aria-label="Scope"] button')].find((node) => node.textContent.trim() === ${JSON.stringify(option)} && node.getClientRects().length)`;
    await click(page, scopeButton);
    await until(() => evaluate(page, `(${scopeButton})?.getAttribute('aria-pressed') === 'true'`),
      `Scope displays the selected ${option}`);
    return;
  }
  if (label === 'Alternative' || label === 'Your answer') {
    const radioLabel = `[...document.querySelectorAll('[role="radiogroup"] label')].find((node) => node.textContent.trim().startsWith(${JSON.stringify(option)}) && node.getClientRects().length)`;
    await click(page, radioLabel);
    return;
  }
  await click(page, field(label));
  const target = `[...document.querySelectorAll('[role=option]')].find((node) => node.textContent.trim() === ${JSON.stringify(option)} && node.getClientRects().length)`;
  await click(page, target);
  await until(() => evaluate(page, `${field(label)}?.textContent.trim() === ${JSON.stringify(option)}`),
    `${label} displays the natively selected ${option}`).catch(async error => {
    error.message += `; selected control: ${JSON.stringify(await observeRuntime(page, `({
      displayed:(${field(label)})?.textContent,
      hasFocus:document.hasFocus(), active:{tag:document.activeElement?.tagName,
        role:document.activeElement?.getAttribute('role'),label:document.activeElement?.getAttribute('aria-label')}
    })`))}`;
    throw error;
  });
}

/** Open Review from the currently displayed FeatureView (Overview or Design tab). @param {Cdp} page */
async function openFeatureReview(page) {
  await until(() => evaluate(page, `Boolean(document.querySelector('#dude-panel-context:not([hidden]) [aria-label="Work item views"]'))`), 'FeatureView tabs');
  await settleFocusPaint(page);
  await until(() => evaluate(page, `Boolean(document.querySelector('#dude-panel-context:not([hidden]) [aria-label="Work item views"]'))
    && Boolean(document.querySelector('[aria-label="Refresh"]'))
    && document.querySelector('[aria-label="Refresh"]').getAttribute('aria-busy') !== 'true'
    && !document.querySelector('#dude-panel-context')?.innerText.includes('Reading this exact work item')`),
  'settled FeatureView selection');
  await settleFocusPaint(page);
  if (!await evaluate(page, `Boolean(${button('Open in Review')})`)) {
    await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Design'))`);
  }
  await click(page, button('Open in Review'));
}

/** Click a left-rail destination, opening the <1080px navigation drawer or hidden rail first if needed. @param {Cdp} page @param {string} id */
async function clickRailTab(page, id) {
  const selector = `#dude-tab-${id}`;
  await settleFocusPaint(page);
  const needsDrawer = await evaluate(page, `!window.matchMedia('(min-width: 1080px)').matches
    && !document.querySelector('[role="dialog"][aria-label="Navigation"]')`);
  if (needsDrawer || !await evaluate(page, `Boolean(document.querySelector(${JSON.stringify(selector)}))`)) {
    await click(page, `document.querySelector('[aria-label="Open navigation"], [aria-label="Show navigation"]')`);
    await until(() => evaluate(page, `Boolean(document.querySelector(${JSON.stringify(selector)}))`), `rail tab ${id} visible`);
  }
  await click(page, `document.querySelector(${JSON.stringify(selector)})`);
}

/** @param {Cdp} page @param {number} width @param {'light'|'dark'} theme @param {number} [height] */
async function viewport(page, width, theme, height = 900, deviceScaleFactor = 1) {
  // 089 defaults Clearline to explicit light mode; before initial load, write
  // mode: 'system' if dark mode is requested and no explicit 085 app-theme choice exists.
  const hasProvider = await evaluate(page, `Boolean(document.querySelector('[data-dude-canvas-root]'))`);
  if (!hasProvider && theme === 'dark' && !fs.existsSync(PREFERENCE_FILE)) {
    fs.mkdirSync(path.dirname(PREFERENCE_FILE), { recursive: true });
    fs.writeFileSync(PREFERENCE_FILE, JSON.stringify({
      theme: 'clearline', mode: 'system', density: 'comfortable', textScale: 14,
      fontSource: 'system', followAppTheme: false, checkForUpdatesOnSessionStart: true,
    }));
  }
  await page.send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor, mobile: false,
  });
  await page.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: theme }],
  });
  if (hasProvider) {
    const following = await evaluate(page, `document.documentElement.getAttribute('data-dude-follow-app-theme') === 'true'`);
    if (!following) {
      const currentMode = await evaluate(page, `(() => {
        const bg = getComputedStyle(document.querySelector('[data-dude-canvas-root]')).getPropertyValue('--dude-bg-surface').trim().toLowerCase();
        return bg === '#ffffff' || bg === '#fafafa' || bg === '#f5f5f5' ? 'light' : 'dark';
      })()`);
      if (currentMode !== theme) {
        await evaluate(page, `fetch('/api/canvas-preferences', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'system' }),
        }).then(() => { window.dispatchEvent(new Event('focus')); return true; })`);
      }
      const expected = theme === 'dark' ? '#ffffff' : '#201f1e';
      await until(() => evaluate(page, `getComputedStyle(document.querySelector('[data-dude-canvas-root]'))
        .getPropertyValue('--dude-fg-default').trim().toLowerCase() === ${JSON.stringify(expected)}`), `${theme} Canvas theme`);
    }
    await until(() => evaluate(page, `document.getAnimations()
      .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime))
      .every((animation) => animation.playState === 'finished' || animation.playState === 'idle')`),
    `${theme} finite transitions`);
  }
}

/** @param {Cdp} page @param {ReturnType<typeof createFixture> extends Promise<infer T> ? T : never} fixture @param {number} [width] @param {'light'|'dark'} [theme] */
async function navigate(page, fixture, width = 1440, theme = 'light') {
  if (theme === 'dark' && !fs.existsSync(PREFERENCE_FILE)) {
    fs.mkdirSync(path.dirname(PREFERENCE_FILE), { recursive: true });
    fs.writeFileSync(PREFERENCE_FILE, JSON.stringify({
      theme: 'clearline', mode: 'system', density: 'comfortable', textScale: 14,
      fontSource: 'system', followAppTheme: false, checkForUpdatesOnSessionStart: true,
    }));
  }
  await viewport(page, width, theme);
  await page.send('Page.navigate', { url: fixture.instance.url });
  await until(() => evaluate(page, `document.querySelector('h1')?.textContent === 'Workbench'
    && !document.body.innerText.includes('Reading repository state')
    && document.querySelector('footer')?.textContent.includes('Connected')`), 'published application read');
  await viewport(page, width, theme);
}

/** @param {Cdp} page @param {string} text */
function visible(page, text) {
  return until(() => evaluate(page, `document.body.innerText.includes(${JSON.stringify(text)})`), `visible text ${text}`);
}

/** @param {import('node:test').TestContext} context @param {string} slug */
function evidence(context, slug) {
  const parent = path.resolve(process.env.DUDE_CANVAS_ARTIFACTS_DIR ?? os.tmpdir());
  fs.mkdirSync(parent, { recursive: true });
  const directory = fs.mkdtempSync(path.join(parent, `dude-canvas-${slug}-`));
  const sourcePaths = [
    'scripts/dude-canvas-ui/t011-browser.test.mjs',
    'src/extensions/dude/frontend/about.jsx',
    'src/extensions/dude/frontend/app.jsx',
    'src/extensions/dude/frontend/artifact-import.jsx',
    'src/extensions/dude/frontend/needs-you.jsx',
    'src/extensions/dude/frontend/review.jsx',
    'src/extensions/dude/frontend/settings.jsx',
    'src/extensions/dude/frontend/use-canvas-data.js',
    'src/extensions/dude/frontend/styles.css',
    'src/extensions/dude/frontend/theme.js',
    'src/extensions/dude/lib/projection.mjs',
    'src/extensions/dude/lib/about.mjs',
    'src/extensions/dude/lib/needs-you.mjs',
    'src/extensions/dude/lib/review.mjs',
    'src/extensions/dude/lib/canvas-server.mjs',
    'src/extensions/dude/lib/packs.mjs',
    'src/skills/dude-compose/compose.mjs',
    'src/extensions/dude/ui/index.html',
    'src/extensions/dude/ui/assets/app.css',
    'src/extensions/dude/ui/assets/app.js',
  ];
  const sources = Object.fromEntries(sourcePaths.map((relative) => [
    relative,
    sha256(fs.readFileSync(path.join(ROOT, ...relative.split('/')))),
  ]));
  assert.equal(sources['src/extensions/dude/ui/assets/app.js'], PUBLISHED_APP_SHA256,
    'the browser suite must execute the coordinator-published production bytes');
  const results = [];
  context.diagnostic(`T011 evidence directory: ${directory}`);
  context.diagnostic(`T011 source SHA-256: ${JSON.stringify(sources)}`);
  context.after(() => {
    fs.writeFileSync(path.join(directory, 'results.json'), `${JSON.stringify({
      generatedAt: new Date().toISOString(),
      sources,
      results,
    }, null, 2)}\n`);
  });
  return { directory, results, sources };
}

/** @param {ReturnType<typeof evidence>} output @param {string} name @param {unknown} value */
function writeEvidenceJson(output, name, value) {
  const file = path.join(output.directory, `${name}.json`);
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
  return file;
}

/** @param {any} node @param {string} name */
function axProperty(node, name) {
  return node.properties?.find((property) => property.name === name)?.value?.value ?? null;
}

/** @param {{nodes:any[]}} tree */
function axLiveRegions(tree) {
  const byId = new Map(tree.nodes.map((node) => [node.nodeId, node]));
  const subtreeText = (node, seen = new Set()) => {
    if (!node || seen.has(node.nodeId)) return '';
    seen.add(node.nodeId);
    // Chromium 152 exposes each StaticText value again through its
    // InlineTextBox child. The latter is paint-layout detail, not a second
    // accessibility announcement.
    if (node.role?.value === 'InlineTextBox') return '';
    return [
      node.name?.value || '',
      ...(node.childIds || []).map((id) => subtreeText(byId.get(id), seen)),
    ].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  };
  return tree.nodes.filter((node) => ['polite', 'assertive'].includes(axProperty(node, 'live')))
    .map((node) => ({
      nodeId: node.nodeId,
      role: node.role?.value ?? null,
      name: node.name?.value ?? '',
      live: axProperty(node, 'live'),
      atomic: axProperty(node, 'atomic'),
      relevant: axProperty(node, 'relevant'),
      text: subtreeText(node),
    }));
}

/** @param {{nodes:any[]}} tree @param {string} expected */
function axGroupsContaining(tree, expected) {
  const byId = new Map(tree.nodes.map((node) => [node.nodeId, node]));
  const subtreeText = (node, seen = new Set()) => {
    if (!node || seen.has(node.nodeId)) return '';
    seen.add(node.nodeId);
    if (node.role?.value === 'InlineTextBox') return '';
    return [
      node.name?.value || '',
      ...(node.childIds || []).map((id) => subtreeText(byId.get(id), seen)),
    ].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  };
  return tree.nodes.filter((node) => !node.ignored && node.role?.value === 'group'
    && subtreeText(node).includes(expected)).map((node) => ({
    nodeId: node.nodeId,
    role: node.role?.value,
    name: node.name?.value ?? '',
    nameSources: node.name?.sources ?? [],
    text: subtreeText(node),
  }));
}

/**
 * Chrome 152 uses Fluent's native Document.ariaNotify path instead of the
 * fallback DOM live region. Wrap the browser API without replacing its effect
 * so the test can observe the exact native boundary selected by this runtime.
 * @param {Cdp} page
 */
async function installNativeAnnouncementProbe(page) {
  return evaluate(page, `(() => {
    window.__t011NativeAnnouncements = [];
    const native = document.ariaNotify;
    if (typeof native !== 'function') return { supported: false, wrapped: false };
    const wrapper = function(message, options) {
      window.__t011NativeAnnouncements.push({
        message: String(message),
        options: options ? structuredClone(options) : {},
      });
      return Reflect.apply(native, document, [message, options]);
    };
    Object.defineProperty(document, 'ariaNotify', {
      configurable: true,
      writable: true,
      value: wrapper,
    });
    return {
      supported: true,
      wrapped: document.ariaNotify === wrapper,
      nativeImplementation: Function.prototype.toString.call(native),
    };
  })()`);
}

/**
 * Sample the owner document while Fluent's bounded live-message cycle is
 * present. Older browsers use the fallback DOM/AX live region; browsers with
 * Document.ariaNotify invoke that native API instead.
 * @param {Cdp} page
 * @param {string} expected
 * @param {number} [timeout]
 */
async function observeLiveFeedback(page, expected, timeout = 750) {
  const end = Date.now() + timeout;
  const samples = [];
  let best = null;
  while (Date.now() < end) {
    const dom = await evaluate(page, `(() => {
      const expected = ${JSON.stringify(expected)};
      const nodes = [...new Set(document.querySelectorAll(
        '[aria-live]:not([aria-live="off"]),[role="status"],[role="alert"],[role="log"]'
      ))];
      return nodes.map((node) => ({
        tag: node.tagName,
        role: node.getAttribute('role'),
        live: node.getAttribute('aria-live')
          || (node.getAttribute('role') === 'status' ? 'polite'
            : node.getAttribute('role') === 'alert' ? 'assertive' : null),
        atomic: node.getAttribute('aria-atomic'),
        ownerDocument: node.ownerDocument === document,
        text: node.textContent.replace(/\\s+/g, ' ').trim(),
        containsExpected: node.textContent.includes(expected),
      }));
    })()`);
    const tree = await page.send('Accessibility.getFullAXTree');
    const ax = axLiveRegions(tree);
    const native = await evaluate(page, `({
      supported: typeof document.ariaNotify === 'function',
      calls: Array.isArray(window.__t011NativeAnnouncements)
        ? structuredClone(window.__t011NativeAnnouncements) : [],
      announcerText: document.querySelector('[data-dude-live-announcer]')?.textContent?.replace(/\\s+/g, ' ').trim() ?? '',
    })`);
    const summary = {
      elapsedMs: timeout - Math.max(0, end - Date.now()),
      dom,
      ax,
      native,
      announcerText: native.announcerText,
      domMatch: dom.some((entry) => entry.ownerDocument && entry.containsExpected),
      axMatch: ax.some((entry) => entry.text.includes(expected)),
      nativeMatch: native.calls.some((entry) => (
        entry.message.includes(expected) && entry.options?.priority === 'high'
      )),
    };
    samples.push(summary);
    const score = native.supported
      ? Number(summary.nativeMatch) * 2
      : Number(summary.domMatch) + Number(summary.axMatch);
    if (!best || score > best.score) best = { score, summary, tree };
    if (score === 2) break;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return {
    expected,
    samples,
    best: best?.summary ?? null,
    tree: best?.tree ?? { nodes: [] },
    nativeSupported: samples.some(sample => sample.native.supported),
  };
}

/**
 * Save browser-owned visual, AX, DOM, and network evidence before a deliberate
 * regression assertion reports the verified defect.
 * @param {Cdp} page
 * @param {ReturnType<typeof evidence>} output
 * @param {string} name
 * @param {Record<string, unknown>} proof
 */
async function saveRegressionProof(page, output, name, proof) {
  const screenshot = await page.send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: false,
  });
  const image = Buffer.from(screenshot.data, 'base64');
  fs.writeFileSync(path.join(output.directory, `${name}.png`), image);
  const tree = await page.send('Accessibility.getFullAXTree');
  fs.writeFileSync(path.join(output.directory, `${name}.ax.json`), `${JSON.stringify(tree, null, 2)}\n`);
  const dom = await evaluate(page, `(() => ({
    title: document.title,
    url: location.href,
    activeElement: {
      tag: document.activeElement?.tagName || null,
      name: document.activeElement?.getAttribute('aria-label')
        || document.activeElement?.innerText?.trim() || null,
    },
    liveRegions: [...document.querySelectorAll(
      '[aria-live]:not([aria-live="off"]),[role="status"],[role="alert"],[role="log"]'
    )].map((node) => ({
      tag: node.tagName,
      role: node.getAttribute('role'),
      live: node.getAttribute('aria-live'),
      text: node.textContent.replace(/\\s+/g, ' ').trim(),
    })),
  }))()`);
  writeEvidenceJson(output, `${name}.proof`, {
    ...proof,
    dom,
    screenshot: { bytes: image.length, sha256: sha256(image) },
  });
  return { tree, dom, image };
}

/**
 * A typed place outside the reviewed view is refused at once: the mark stays
 * where it was, and the line under Review's actions says why.
 * @param {Cdp} page @param {string} prompt
 */
async function triggerReviewRefusal(page, prompt) {
  await click(page, `[...document.querySelectorAll('button')].find((node) =>
    node.innerText.includes(${JSON.stringify(prompt)}) && node.getClientRects().length)`);
  await click(page, button('Open in Review'));
  await pauseReview(page);
  await click(page, `document.querySelector('[aria-label="Box (B)"]')`);
  await openReviewDetails(page);
  await click(page, button('Add at center'));
  await visible(page, 'Comments (1)');
  await click(page, button('Comments (1)'));
  await fill(page, field('Y1'), '100000');
  await press(page, 'Tab');
  const message = 'The mark stays where it was. Keep it fully inside the visible review area, away from its edges.';
  await visible(page, message);
  await click(page, `document.querySelector('[aria-label="Close comments"]')`);
  await evaluate(page, `document.querySelector('[data-review-return]').focus()`);
  return message;
}

/** Collect the exact text-contrast samples consumed by the owning audit. */
function textContrastSnapshot(page) {
  return evaluate(page, `(() => {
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
      'h1,h2,h3,p,label,button:not(:disabled),[role=tab],[data-work-number],'
      + '[data-pack-action-body] span'
    )]
      .filter((node) => node.getClientRects().length && node.textContent.trim())
      .map((node) => {
        const style = getComputedStyle(node);
        const labelledControl = node.tagName === 'LABEL' && node.htmlFor
          ? document.getElementById(node.htmlFor) : null;
        const describedBy = (node.getAttribute('aria-describedby') || '').split(/\\s+/)
          .filter(Boolean);
        const description = describedBy
          .map(id => document.getElementById(id)?.textContent.replace(/\\s+/g, ' ').trim() || '')
          .filter(Boolean).join(' ');
        const focusableInactive = node.matches('button[aria-disabled="true"]')
          && Boolean(node.closest('[data-review-workspace]'))
          && !node.closest('[data-review-tools]')
          && node.tabIndex === 0
          && Boolean(description);
        const foreground = channels(style.color);
        const bg = background(node);
        const light = Math.max(luminance(foreground), luminance(bg));
        const dark = Math.min(luminance(foreground), luminance(bg));
        const size = Number.parseFloat(style.fontSize);
        const weight = Number.parseInt(style.fontWeight, 10) || 400;
        const threshold = size >= 24 || (size >= 18.66 && weight >= 700) ? 3 : 4.5;
        return {
          text: node.textContent.trim().slice(0, 100),
          foreground: style.color,
          background: 'rgb(' + bg.join(', ') + ')',
          ratio: (light + .05) / (dark + .05),
          threshold,
          title: node.getAttribute('title'),
          describedBy,
          description: description || null,
          ariaDisabled: node.getAttribute('aria-disabled'),
          disabledProperty: /** @type {any} */ (node).disabled ?? null,
          className: node.className,
          transition: {
            property:style.transitionProperty,
            duration:style.transitionDuration,
          },
          documentVisibility:document.visibilityState,
          timelineCurrentTime:document.timeline.currentTime,
          runningAnimations:document.getAnimations()
            .filter(animation => animation.playState === 'running').length,
          exemption: labelledControl?.disabled || focusableInactive
            ? 'inactive control (WCAG 1.4.3)' : null,
        };
      });
  })()`);
}

function textContrastFailures(contrast) {
  return contrast.filter((sample) => !sample.exemption
    && sample.ratio + 0.001 < sample.threshold);
}

function assertTextContrast(contrast, name) {
  assert.ok(contrast.length > 0, `${name}: contrast audit found rendered text`);
  assert.deepEqual(
    textContrastFailures(contrast),
    [],
    `${name}: rendered active text meets WCAG contrast`,
  );
}

/**
 * Assert rendered geometry, target sizing, AX names, and computed text
 * contrast. `clientWidth` is the usable viewport; the test intentionally does
 * not equate it with innerWidth when a native scrollbar consumes space.
 * @param {Cdp} page
 * @param {ReturnType<typeof evidence>} output
 * @param {string} name
 * @param {Array<{case:string,controls:unknown[]}>|null} [deferredHorizontalFindings]
 */
async function audit(page, output, name, deferredHorizontalFindings = null) {
  // Responsive updates and autosave can start Fluent's 100ms
  // background/border/color transition after viewport() has settled. Measure
  // the finished paint, not the disabled color at the first active frame.
  await settleFocusPaint(page);
  const screenshot = await page.send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: false,
  });
  const image = Buffer.from(screenshot.data, 'base64');
  fs.writeFileSync(path.join(output.directory, `${name}.png`), image);
  const tree = await page.send('Accessibility.getFullAXTree');
  fs.writeFileSync(path.join(output.directory, `${name}.ax.json`), `${JSON.stringify(tree, null, 2)}\n`);
  const packAnnouncement = await evaluate(page, `document.querySelector('[data-pack-action-dialog][open] [role="status"]')?.textContent`);
  if (packAnnouncement) assert.ok(axLiveRegions(tree).some(region => region.text.includes(packAnnouncement)),
    `${name}: the pack action state is exposed through a native live region`);
  const namedRoles = new Set([
    'button', 'checkbox', 'combobox', 'listbox', 'option', 'radio',
    'radiogroup', 'tab', 'tabpanel', 'textbox', 'toolbar',
  ]);
  const unnamed = tree.nodes.filter((node) => (
    !node.ignored && namedRoles.has(node.role?.value) && !node.name?.value
  ));
  assert.deepEqual(unnamed, [], `${name}: every interactive AX widget has a name`);

  const geometry = await evaluate(page, `(() => {
    const clientWidth = document.documentElement.clientWidth;
    const controls = [...document.querySelectorAll(
      'button,input,textarea,[role=combobox],[role=radio],[data-work-path]'
    )].filter((node) => node.getClientRects().length && !node.closest('[hidden], [aria-hidden="true"]')).map((node) => {
      const rect = node.getBoundingClientRect();
      return {
        name: node.getAttribute('aria-label') || node.textContent.trim().slice(0, 100)
          || node.getAttribute('name') || node.tagName,
        x: rect.x, right: rect.right, width: rect.width, height: rect.height,
      };
    });
    const frame = document.querySelector('[data-dude-canvas-root]')?.getBoundingClientRect();
    const needs = document.querySelector('#dude-panel-needs');
    return {
      innerWidth,
      clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      frame: frame?.toJSON(),
      controls,
      needsPanel: needs?.getClientRects().length ? { scrollWidth: needs.scrollWidth, clientWidth: needs.clientWidth } : null,
    };
  })()`);
  fs.writeFileSync(path.join(output.directory, `${name}.geometry.json`), `${JSON.stringify(geometry, null, 2)}\n`);
  assert.ok(geometry.scrollWidth <= geometry.clientWidth + 1, `${name}: no page horizontal overflow`);
  assert.ok(geometry.bodyScrollWidth <= geometry.clientWidth + 1, `${name}: body fits usable client viewport`);
  // A visible Needs you panel never scrolls sideways, at any size and in either theme.
  if (geometry.needsPanel) assert.equal(geometry.needsPanel.scrollWidth, geometry.needsPanel.clientWidth,
    `${name}: visible Needs you has equal scroll and client widths`);
  assert.ok(Math.abs(geometry.frame.x) <= 1 && geometry.frame.right <= geometry.clientWidth + 1,
    `${name}: full application frame fits the usable viewport`);
  assert.deepEqual(
    geometry.controls.filter((control) => control.width < 24 || control.height < 24),
    [],
    `${name}: rendered interaction targets are at least 24 by 24 CSS pixels`,
  );
  const clipped = geometry.controls.filter(
    (control) => control.x < -1 || control.right > geometry.clientWidth + 1,
  );
  if (deferredHorizontalFindings && clipped.length) {
    deferredHorizontalFindings.push({ case: name, controls: clipped });
  } else {
    assert.deepEqual(clipped, [], `${name}: rendered controls are not horizontally clipped`);
  }

  const contrast = await textContrastSnapshot(page);
  fs.writeFileSync(path.join(output.directory, `${name}.contrast.json`), `${JSON.stringify(contrast, null, 2)}\n`);
  assertTextContrast(contrast, name);
  output.results.push({
    case: name,
    screenshot: { bytes: image.length, sha256: sha256(image) },
    controls: geometry.controls.length,
    contrastSamples: contrast.length,
    minimumApplicableContrast: Math.min(...contrast.filter(({ exemption }) => !exemption).map(({ ratio }) => ratio)),
    contrastExemptions: contrast.filter(({ exemption }) => exemption).length,
    usableViewport: geometry.clientWidth,
  });
}

/** @param {Cdp} page */
function reviewToolbarSnapshot(page) {
  return evaluate(page, `(() => {
    const toolbar = document.querySelector('[role="toolbar"][aria-label="Annotation tools"]');
    if (!toolbar) throw new Error('Missing Annotation tools toolbar');
    const palette = toolbar.closest('[data-review-tools]');
    if (!palette) throw new Error('Missing data-review-tools palette');
    const describe = node => {
      const rect = node.getBoundingClientRect();
      return {
        name: node.getAttribute('aria-label') || node.innerText.trim(),
        x: rect.x,
        y: rect.y,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
        disabled: node.matches(':disabled,[aria-disabled="true"]'),
        tabIndex: node.tabIndex,
      };
    };
    const frame = document.querySelector('.dude-review-frame');
    const paletteRect = palette.getBoundingClientRect();
    const workflow = ['Save markup', 'Comments (0)', 'Send annotations'].map(name => {
      const node = [...document.querySelectorAll('button')].find(button => button.innerText.trim() === name);
      return node ? { ...describe(node), inPalette: palette.contains(node) } : { name, missing: true };
    });
    return {
      clientWidth: document.documentElement.clientWidth,
      clientHeight: document.documentElement.clientHeight,
      palette: {
        marker: palette.hasAttribute('data-review-tools'),
        x: paletteRect.x,
        y: paletteRect.y,
        right: paletteRect.right,
        bottom: paletteRect.bottom,
        width: paletteRect.width,
        height: paletteRect.height,
      },
      toolbar: {
        label: toolbar.getAttribute('aria-label'),
        role: toolbar.getAttribute('role'),
        orientation: toolbar.getAttribute('aria-orientation'),
        buttons: [...toolbar.querySelectorAll('button')].map(describe),
      },
      controls: [...palette.querySelectorAll('button')].map(describe),
      workflow,
      frame: frame ? { width: frame.clientWidth, height: frame.clientHeight } : null,
    };
  })()`);
}

/** Measure the revealed target, not the offscreen DOM rectangle of a scrolled tool. */
function floatingControlSnapshot(page, expression) {
  return evaluate(page, `(() => {
    const node = ${expression}, box = node.getBoundingClientRect();
    const within = bounds => box.left >= bounds.left - 1 && box.top >= bounds.top - 1
      && box.right <= bounds.right + 1 && box.bottom <= bounds.bottom + 1;
    const palette = node.closest('[data-review-tools]');
    const toolbar = node.closest('[role="toolbar"]');
    const popover = node.closest('[data-slot="popover-content"]');
    const hits = [[.5,.5],[.08,.08],[.92,.08],[.08,.92],[.92,.92]].map(([x,y]) => {
      const hit = document.elementFromPoint(box.x+x*box.width, box.y+y*box.height);
      return Boolean(hit && (hit === node || node.contains(hit)));
    });
    const style = getComputedStyle(node);
    const before = getComputedStyle(node, '::before');
    const after = getComputedStyle(node, '::after');
    const describeStyle = computed => ({
      content:computed.content, display:computed.display, position:computed.position,
      inset:computed.inset, border:computed.border, outline:computed.outline,
      outlineOffset:computed.outlineOffset, boxShadow:computed.boxShadow,
      overflow:computed.overflow, overflowX:computed.overflowX, overflowY:computed.overflowY,
      clip:computed.clip, clipPath:computed.clipPath,
    });
    const ancestors = [];
    for (let current = node; current; current = current.parentElement) {
      const currentBox = current.getBoundingClientRect();
      const currentStyle = getComputedStyle(current);
      ancestors.push({
        tag:current.tagName, className:current.className,
        attributes:Object.fromEntries([...current.attributes].map(attribute => [attribute.name, attribute.value])),
        box:currentBox.toJSON(), overflow:currentStyle.overflow,
        overflowX:currentStyle.overflowX, overflowY:currentStyle.overflowY,
        clip:currentStyle.clip, clipPath:currentStyle.clipPath,
        scrollTop:current.scrollTop, scrollLeft:current.scrollLeft,
        scrollHeight:current.scrollHeight, scrollWidth:current.scrollWidth,
        clientHeight:current.clientHeight, clientWidth:current.clientWidth,
        focusVisibleScope:Boolean(current.focusVisible),
      });
    }
    return {
      name:node.getAttribute('aria-label') || node.innerText.trim(),
      title:node.getAttribute('title'),
      description:(node.getAttribute('aria-describedby') || '').split(/\\s+/).filter(Boolean)
        .map(id => document.getElementById(id)?.textContent.replace(/\\s+/g, ' ').trim() || '')
        .filter(Boolean).join(' ') || null,
      box:box.toJSON(), disabled:node.matches(':disabled,[aria-disabled="true"]'),
      focused:node === document.activeElement,
      focusVisible:node.matches(':focus-visible'),
      attributes:Object.fromEntries([...node.attributes].map(attribute => [attribute.name, attribute.value])),
      focusVisibleElements:[...document.querySelectorAll(':focus-visible')]
        .map(element => element.getAttribute('aria-label') || element.innerText.trim()),
      provider:{
        contains:document.querySelector('[data-dude-canvas-root]')?.contains(node) || false,
        focusVisibleScope:true,
      },
      ancestors,
      clippingAncestors:ancestors.filter(ancestor => ancestor.overflowX !== 'visible'
        || ancestor.overflowY !== 'visible' || ancestor.clip !== 'auto'
        || ancestor.clipPath !== 'none').map(ancestor => ({
          ...ancestor,
          margins:{
            top:box.top-ancestor.box.top, right:ancestor.box.right-box.right,
            bottom:ancestor.box.bottom-box.bottom, left:box.left-ancestor.box.left,
          },
          whollyContains:box.left >= ancestor.box.left && box.top >= ancestor.box.top
            && box.right <= ancestor.box.right && box.bottom <= ancestor.box.bottom,
        })),
      focusTokens:{
        focus1:style.getPropertyValue('--dude-focus-inner').trim(),
        focus2:style.getPropertyValue('--dude-focus-ring').trim(),
        transparent:'transparent',
      },
      inViewport:within({left:0,top:0,right:document.documentElement.clientWidth,bottom:document.documentElement.clientHeight}),
      inPanel:within(document.querySelector('[data-review-workspace]').getBoundingClientRect()),
      inPalette:!palette || within(palette.getBoundingClientRect()),
      inScroller:!toolbar || within(toolbar.getBoundingClientRect()),
      popover:popover ? {
        label:popover.getAttribute('aria-label'),
        rect:popover.getBoundingClientRect().toJSON(),
        containsTarget:within(popover.getBoundingClientRect()),
        inViewport:popover.getBoundingClientRect().left >= 0
          && popover.getBoundingClientRect().top >= 0
          && popover.getBoundingClientRect().right <= document.documentElement.clientWidth
          && popover.getBoundingClientRect().bottom <= document.documentElement.clientHeight,
      } : null,
      scroller:toolbar ? {
        box:toolbar.getBoundingClientRect().toJSON(),
        scrollTop:toolbar.scrollTop, scrollLeft:toolbar.scrollLeft,
        scrollHeight:toolbar.scrollHeight, scrollWidth:toolbar.scrollWidth,
        clientHeight:toolbar.clientHeight, clientWidth:toolbar.clientWidth,
        overflow:getComputedStyle(toolbar).overflow,
        overflowX:getComputedStyle(toolbar).overflowX,
        overflowY:getComputedStyle(toolbar).overflowY,
        clip:getComputedStyle(toolbar).clip,
        clipPath:getComputedStyle(toolbar).clipPath,
      } : null,
      hits, focus:{
        outline:style.outline, outlineStyle:style.outlineStyle, outlineWidth:style.outlineWidth,
        outlineColor:style.outlineColor, outlineOffset:style.outlineOffset, shadow:style.boxShadow,
        border:style.border, before:describeStyle(before), after:describeStyle(after),
      },
    };
  })()`);
}

/** Wait for finite transitions and two compositor frames; no time-based sleep. */
async function settleFocusPaint(page) {
  await evaluate(page, `(async () => {
    const finite = document.getAnimations().filter(animation =>
      Number.isFinite(animation.effect?.getComputedTiming().endTime));
    await Promise.all(finite.map(animation => animation.finished.catch(() => undefined)));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  })()`);
}

/**
 * Capture the native viewport used for focus-paint comparison.
 * @param {Cdp} page
 * @param {ReturnType<typeof evidence>} output
 * @param {string} name
 */
async function captureFocusScreenshot(page, output, name) {
  await settleFocusPaint(page);
  const viewportSize = await evaluate(page, `({
    width:document.documentElement.clientWidth,
    height:document.documentElement.clientHeight,
    dpr:devicePixelRatio,
  })`);
  const screenshot = await page.send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: false,
  });
  const image = Buffer.from(screenshot.data, 'base64');
  const decoded = decodePng(image);
  const relative = `${name}.png`;
  fs.writeFileSync(path.join(output.directory, relative), image);
  return {
    image,
    evidence: {
      path: relative,
      bytes: image.length,
      sha256: sha256(image),
      width: decoded.width,
      height: decoded.height,
      viewport: viewportSize,
    },
  };
}

/** @param {string} value */
function cssColorChannels(value) {
  const hex = /^#([\da-f]{6})$/i.exec(value);
  if (hex) {
    return [0, 2, 4].map(offset => Number.parseInt(hex[1].slice(offset, offset + 2), 16));
  }
  const channels = value.match(/[\d.]+/g)?.slice(0, 3).map(Number);
  return channels?.length === 3 ? channels : null;
}

/**
 * Compare equal-sized, target-relative control regions in two native screenshots.
 * Focus paint for Fluent buttons is inset, so the measured band is the inner
 * three CSS pixels of the control perimeter rather than an unclipped outset.
 * @param {ReturnType<typeof captureFocusScreenshot> extends Promise<infer T> ? T : never} before
 * @param {ReturnType<typeof captureFocusScreenshot> extends Promise<infer T> ? T : never} after
 * @param {any} beforeTarget
 * @param {any} afterTarget
 */
function focusPaintDifference(before, after, beforeTarget, afterTarget) {
  const beforePng = decodePng(before.image);
  const afterPng = decodePng(after.image);
  assert.deepEqual(
    { width: afterPng.width, height: afterPng.height },
    { width: beforePng.width, height: beforePng.height },
    'focus comparison screenshots use one native viewport',
  );
  assert.ok(Math.abs(beforeTarget.box.width - afterTarget.box.width) < 0.01
    && Math.abs(beforeTarget.box.height - afterTarget.box.height) < 0.01,
  'focus comparison targets retain their rendered size');
  const beforeScale = {
    x: beforePng.width / before.evidence.viewport.width,
    y: beforePng.height / before.evidence.viewport.height,
  };
  const afterScale = {
    x: afterPng.width / after.evidence.viewport.width,
    y: afterPng.height / after.evidence.viewport.height,
  };
  assert.ok(Math.abs(beforeScale.x - afterScale.x) < 0.001
    && Math.abs(beforeScale.y - afterScale.y) < 0.001,
  'focus comparison screenshots retain their native scale');
  const paddingCss = 5;
  const maxOriginX = beforePng.width - 1;
  const maxOriginY = beforePng.height - 1;
  const rawLeft = Math.round((beforeTarget.box.left - paddingCss) * beforeScale.x);
  const rawTop = Math.round((beforeTarget.box.top - paddingCss) * beforeScale.y);
  const clampLeft = Math.max(0, rawLeft);
  const clampTop = Math.max(0, rawTop);
  const padLeftPx = Math.round(beforeTarget.box.left * beforeScale.x) - clampLeft;
  const padTopPx = Math.round(beforeTarget.box.top * beforeScale.y) - clampTop;
  const rawRight = Math.round((beforeTarget.box.left + beforeTarget.box.width + paddingCss) * beforeScale.x);
  const rawBottom = Math.round((beforeTarget.box.top + beforeTarget.box.height + paddingCss) * beforeScale.y);
  const cropWidth = Math.min(maxOriginX + 1, rawRight) - clampLeft;
  const cropHeight = Math.min(maxOriginY + 1, rawBottom) - clampTop;
  const origins = [beforeTarget, afterTarget].map((target, index) => {
    const scale = index ? afterScale : beforeScale;
    return {
      x: Math.max(0, Math.round(target.box.left * scale.x) - padLeftPx),
      y: Math.max(0, Math.round(target.box.top * scale.y) - padTopPx),
    };
  });
  const targetBounds = {
    left: padLeftPx,
    top: padTopPx,
    right: padLeftPx + Math.round(beforeTarget.box.width * beforeScale.x) - 1,
    bottom: padTopPx + Math.round(beforeTarget.box.height * beforeScale.y) - 1,
  };
  const innerBand = Math.max(2, Math.ceil(3 * Math.max(beforeScale.x, beforeScale.y)));
  const outerBand = Math.max(2, Math.ceil(5 * Math.max(beforeScale.x, beforeScale.y)));
  const focusToken = cssColorChannels(afterTarget.focusTokens.focus2);
  const samples = [];
  let changedPixels = 0;
  let perimeterChangedPixels = 0;
  let focusTokenPerimeterPixels = 0;
  let maxChannelDelta = 0;
  let changedBounds = null;
  for (let y = 0; y < cropHeight; y += 1) {
    for (let x = 0; x < cropWidth; x += 1) {
      const beforeOffset = ((origins[0].y + y) * beforePng.width + origins[0].x + x) * 4;
      const afterOffset = ((origins[1].y + y) * afterPng.width + origins[1].x + x) * 4;
      assert.ok(beforeOffset >= 0 && beforeOffset + 3 < beforePng.pixels.length
        && afterOffset >= 0 && afterOffset + 3 < afterPng.pixels.length,
      'focus comparison crop stays inside both native screenshots');
      const beforePixel = [...beforePng.pixels.subarray(beforeOffset, beforeOffset + 4)];
      const afterPixel = [...afterPng.pixels.subarray(afterOffset, afterOffset + 4)];
      const delta = Math.max(...afterPixel.slice(0, 3)
        .map((channel, index) => Math.abs(channel - beforePixel[index])));
      maxChannelDelta = Math.max(maxChannelDelta, delta);
      if (delta <= 8) continue;
      changedPixels += 1;
      changedBounds = changedBounds
        ? {
          left: Math.min(changedBounds.left, x),
          top: Math.min(changedBounds.top, y),
          right: Math.max(changedBounds.right, x),
          bottom: Math.max(changedBounds.bottom, y),
        }
        : { left: x, top: y, right: x, bottom: y };
      const inside = x >= targetBounds.left && x <= targetBounds.right
        && y >= targetBounds.top && y <= targetBounds.bottom;
      let onPerimeter = false;
      if (inside) {
        const innerDist = Math.min(
          x - targetBounds.left,
          targetBounds.right - x,
          y - targetBounds.top,
          targetBounds.bottom - y,
        );
        onPerimeter = innerDist < innerBand;
      } else {
        const dx = x < targetBounds.left ? targetBounds.left - x : x > targetBounds.right ? x - targetBounds.right : 0;
        const dy = y < targetBounds.top ? targetBounds.top - y : y > targetBounds.bottom ? y - targetBounds.bottom : 0;
        onPerimeter = Math.max(dx, dy) <= outerBand;
      }
      if (onPerimeter) {
        perimeterChangedPixels += 1;
        if (focusToken && afterPixel.slice(0, 3)
          .every((channel, index) => Math.abs(channel - focusToken[index]) <= 8)) {
          focusTokenPerimeterPixels += 1;
        }
      }
      if (samples.length < 24) {
        samples.push({ x, y, delta, before: beforePixel, after: afterPixel });
      }
    }
  }
  return {
    crop: { width: cropWidth, height: cropHeight, paddingCss, targetBounds, perimeterBand: outerBand },
    nativeScale: beforeScale,
    changedPixels,
    perimeterChangedPixels,
    focusToken: afterTarget.focusTokens.focus2,
    focusTokenPerimeterPixels,
    maxChannelDelta,
    changedBounds,
    samples,
  };
}

/** Native wheel reveals a tool without scrollIntoView repairing outer geometry. */
async function revealFloatingTool(page, label) {
  const expression = `document.querySelector('[data-review-tools] [aria-label="${label}"]')`;
  for (let turn = 0; turn < 12; turn++) {
    const target = await floatingControlSnapshot(page, expression);
    if (target.inPalette && target.inPanel && target.inScroller && target.hits.every(Boolean)) return target;
    const wheel = await evaluate(page, `(() => {
      const node = ${expression}, toolbar = node.closest('[role="toolbar"]');
      const a = node.getBoundingClientRect(), b = toolbar.getBoundingClientRect();
      const hit = document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
      return {x:b.x+b.width/2,y:b.y+b.height/2,top:toolbar.scrollTop,
        exposed:hit && (hit === toolbar || toolbar.contains(hit)),
        delta:a.y+a.height/2-b.y-b.height/2};
    })()`);
    assert.ok(wheel.exposed, 'native wheel must target the palette, not a disclosure backdrop');
    await page.send('Input.dispatchMouseEvent', {type:'mouseMoved', x:wheel.x,y:wheel.y});
    await page.send('Input.dispatchMouseEvent', {
      type:'mouseWheel', x:wheel.x,y:wheel.y,deltaX:0,deltaY:wheel.delta,
    });
    let prior = wheel.top, stable = 0, moved = false;
    await until(async () => {
      const top = await evaluate(page, `document.querySelector('[data-review-tools] [role="toolbar"]').scrollTop`);
      moved ||= top !== wheel.top;
      stable = top === prior ? stable + 1 : 0;
      prior = top;
      return moved && stable >= 3;
    }, `native palette scroll settled for ${label}`);
  }
  assert.fail(`Native palette scroll did not wholly reveal ${label}`);
}

/** @param {import('node:test').TestContext} context */
function browserReady(context) {
  const failOrSkip = (message) => {
    if (REQUIRED) assert.fail(`Required T011 browser coverage: ${message}`);
    context.skip(message);
    return false;
  };
  try {
    fs.accessSync(BROWSER, fs.constants.X_OK);
  } catch {
    if (process.env.DUDE_CANVAS_BROWSER !== undefined) {
      assert.fail(`Browser is not executable at ${BROWSER}.`);
    }
    return failOrSkip(`Browser is not executable at ${BROWSER}.`);
  }
  if (typeof globalThis.WebSocket !== 'function') {
    return failOrSkip('Global WebSocket is unavailable; use the supported Node runtime.');
  }
  if (!fs.existsSync(path.join(HERE, 'node_modules', '@base-ui', 'react', 'package.json'))) {
    return failOrSkip('Existing scoped Canvas UI dependencies are unavailable.');
  }
  return true;
}

const ABOUT_SOURCE_REPO = 'https://github.com/E-G-C/dude';
const ABOUT_KNOWN_BASE = 'Development (main), based on v1.3.0';

/**
 * Seed the recorded installation. A base release is written with the
 * producers' own renderer, exactly as a development build or `main` upgrade
 * leaves it, and associated with the manifest's source.
 * @param {string} root @param {string} [installedRef] @param {string} [sourceRef] @param {string|null} [baseRelease]
 * @param {string} [sourceRepo] the recorded upstream
 */
function seedAboutManifest(root, installedRef = 'main', sourceRef = 'main', baseRelease = null, sourceRepo = ABOUT_SOURCE_REPO) {
  write(root, '.dude/metadata/bundle-manifest.md', [
    '# Bundle Manifest',
    '',
    '```json',
    JSON.stringify({
      source_repo: sourceRepo,
      source_ref: sourceRef,
      installed_ref: installedRef,
    }, null, 2),
    '```',
    '',
  ].join('\n'));
  if (baseRelease !== null) {
    write(root, '.dude/metadata/development-base-release.md',
      renderDevelopmentBaseRelease({ source_repo: sourceRepo, base_release: baseRelease }));
  }
}

/** @param {string} canvasUrl */
async function readAboutApi(canvasUrl) {
  const response = await fetch(new URL('/api/about', canvasUrl), {
    signal: AbortSignal.timeout(DEADLINE),
  });
  const body = await response.json();
  return {
    status: response.status,
    cacheControl: response.headers.get('cache-control'),
    body,
  };
}

/**
 * The About entry once its read has committed and the Settings footer, which
 * takes that read one render later, no longer says Reading.
 * @param {Cdp} page
 */
async function aboutSnapshot(page) {
  await until(() => evaluate(page, `document.querySelector('[data-about-facts]')
    ?.getAttribute('aria-busy') === 'false'
    && document.querySelector('footer[aria-label="Workspace status"]')
      ?.textContent.trim() !== 'About · Reading…'`), 'recorded About facts');
  return evaluate(page, `(() => {
    const link = document.querySelector('[data-about-repository]');
    return {
      heading: document.querySelector('[data-about-panel] h2')?.textContent.trim(),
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
    };
  })()`);
}

/** @param {Cdp} page */
async function openAbout(page) {
  await click(page, `document.querySelector('[data-settings-section="about"]')`);
  return aboutSnapshot(page);
}

/** @param {Cdp} page */
async function returnToPacks(page) {
  await click(page, `document.querySelector('[data-settings-section="packs"]')`);
  await until(() => evaluate(page, `Boolean(document.querySelector(
    '[data-settings-section="packs"][aria-selected="true"]'
  ))`), 'Packs section restored');
}

function packTree(absolute) {
  let stat;
  try { stat = fs.lstatSync(absolute); }
  catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  assert.equal(stat.isSymbolicLink(), false, 'the owned pack fixture contains no linked source or destination');
  return stat.isDirectory() ? Object.fromEntries(fs.readdirSync(absolute).sort()
    .map(name => [name, packTree(path.join(absolute, name))])) : hash(fs.readFileSync(absolute));
}

/**
 * The one explicit catalog discovery: choose Reload packs and wait for the read it starts to
 * commit. Entering Settings reads installed packs and the saved sources only, so Available,
 * Use case, and a pack's catalog entry are unknown until a person reloads once.
 * @param {any} page
 */
async function reloadPacks(page) {
  // The resource buffer is emptied first, so the entry waited for is this read's.
  await evaluate(page, `performance.setResourceTimingBufferSize(1000); performance.clearResourceTimings()`);
  await click(page, `document.querySelector('[aria-label="Reload packs"]')`);
  await until(() => evaluate(page, `performance.getEntriesByType('resource').some(entry => {
    const url = new URL(entry.name); return url.pathname === '/api/packs' && url.search === '?discover=1'; })`), 'the explicit catalog read starts');
  await until(() => evaluate(page, `document.querySelector('[aria-label="Reload packs"]')?.getAttribute('aria-busy') === 'false'`),
    'the catalog read commits');
}

async function withPackJourney(context, operation, options, run) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t004-packs-'));
  const root = path.join(directory, 'workspace'), library = path.join(root, 'packs');
  const profilePath = path.join(root, '.dude', 'metadata', 'profile.md');
  const output = evidence(context, `t004-settings-${operation}-${options.name || 'journey'}`);
  const board = installEmptyBoard();
  let fixture, driver;
  const network = [], foreign = [], errors = [];
  try {
    write(root, '.dude/metadata/profile.md', '# Install Profile\n\n```json\n{"installed":{}}\n```\n');
    for (const file of ['agent-model-map.mjs', 'agent-projection.mjs']) {
      write(root, `.github/skills/dude-engine/lib/${file}`,
        fs.readFileSync(path.join(ROOT, 'src', 'skills', 'dude-engine', 'lib', file)));
    }
    write(root, '.github/skills/dude-engine/config/agent-models.json',
      fs.readFileSync(path.join(ROOT, 'src', 'config', 'agent-models.json')));
    write(root, 'packs/alpha/pack.md',
      '---\nname: alpha\ndescription: "Actual disposable pack <script>inert()</script>"\nuse-cases: [ui]\nrequires:\n  tools: [node]\n---\n# Alpha\n');
    write(root, 'packs/alpha/agents/dude-pack-alpha-worker.agent.md',
      '---\nname: Alpha Worker\ndescription: "Disposable worker"\ntools: [read, search]\nmodel-class: balanced\n---\nFixture v1.\n');
    write(root, 'packs/alpha/skills/dude-pack-alpha-helper/SKILL.md',
      '---\nname: dude-pack-alpha-helper\ndescription: "Disposable helper"\n---\n# Helper\n');
    write(root, 'packs/alpha/instructions/dude-pack-alpha-old.instructions.md', '# Old instruction\n');
    if (options.about) {
      // A checkout's Reload also reads the upstream its bundle manifest names (084), so this one names the
      // workspace itself: an owned stand-in whose catalog is the local library, read in place, never GitHub.
      seedAboutManifest(root, 'main', 'main', 'v1.3.0', root);
      // Twenty more `ui` packs fill Available past one 25-row page: with the
      // seven named ones and alpha, twenty-eight packs make a second page of three.
      const bulk = Array.from({ length: 20 }, (_, index) => `bulk-${String(index + 1).padStart(2, '0')}`);
      for (const name of ['bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel', ...bulk]) {
        write(root, `packs/${name}/pack.md`, [
          '---',
          `name: ${name}`,
          `description: "Quiescent ${name} catalog fixture."`,
          'use-cases: [ui]',
          '---',
          `# ${name}`,
          '',
        ].join('\n'));
      }
    }
    write(root, '.github/agents/dude-local-unrelated.agent.md', 'Unrelated file; preserve it.\n');
    write(root, '.github/agents/dude-pack-alpha-residue.agent.md', 'Unrecorded residue; never removal authority.\n');
    const args = { root, library, name: 'alpha', fetch: false };
    assert.notEqual(fs.realpathSync(root), fs.realpathSync(ROOT));
    if (operation !== 'install') {
      const installed = await cmdAdd(args);
      assert.equal(installed.ok, true, installed.error);
    }
    const work = createIdea(root, 1, 'retained-work', 'defined');
    fixture = { ...(await createFixture(root, null, null, options.githubSession ?? null)), directory, library, profilePath, args, operation, work };
    driver = await startBrowser(1, true);
    driver.page.on('Runtime.exceptionThrown', event => errors.push(event.exceptionDetails));
    driver.page.on('Network.requestWillBeSent', event => {
      if (event.request.url.startsWith(fixture.instance.url)) network.push({
        method: event.request.method, path: new URL(event.request.url).pathname,
        ...(event.request.postData ? { body: JSON.parse(event.request.postData) } : {}),
      });
      else if (/^https?:/.test(event.request.url)) foreign.push(event.request.url);
    });
    await navigate(driver.page, fixture);
    await run({ fixture, page: driver.page, output, network, foreign, driver });
    assert.deepEqual(errors, []);
    const approved = '.dude/specs/063-dude-canvas-settings/design/pack-management.html';
    assert.equal(approvedDesignSha256(fs.readFileSync(path.join(ROOT, ...approved.split('/')))),
      '54d4fb8eff0fe9a85a2291b12f5dfa83651418b161f6cb0b76bf280db0b7c6a0');
    output.results.push({
      case: options.name || operation, browser: driver.version.Browser, node: process.version,
      requests: network, foreignRequests: foreign, sends: fixture.sends,
      feed: fixture.provider.read(), files: packTree(root),
      approvedDesign: approved,
      limits: 'Real product/provider/HTTP/Compose with disposable bundles and SDK-session/owner stand-ins. No actual model, embedded host, or native OS/browser-chrome zoom claim.',
    });
  } catch (error) {
    if (driver) {
      const image = await driver.page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(path.join(output.directory, 'failure.png'), Buffer.from(image.data, 'base64'));
      writeEvidenceJson(output, 'failure', {
        message: error.message, network, foreign, errors, feed: fixture?.provider.read(),
        dom: await evaluate(driver.page, `document.body.innerText`),
        focus: await evaluate(driver.page, `({tag:document.activeElement.tagName,
          label:document.activeElement.getAttribute('aria-label'),text:document.activeElement.textContent})`),
      });
    }
    throw error;
  } finally {
    // End the owned EventSource before server teardown, including a pending
    // pack read. It must not reconnect while the server drains that reader.
    await runCleanupSteps(
      async () => {
        if (driver) {
          await driver.page.send('Fetch.disable').catch(() => {});
          await cleanupBrowserDriver(driver);
        }
      },
      async () => { if (fixture) await fixture.close({ removeRoot: false }); },
      () => board.close(),
      () => fs.rmSync(directory, { recursive: true, force: true }),
    );
  }
}

test('075 About: production provider shows the recorded base and retains work, drafts, and saved and working Review markup', {
  timeout: 240_000,
  concurrency: false,
}, async context => {
  if (!browserReady(context)) return;
  const output = evidence(context, '075-about-provider-continuity');
  const board = installEmptyBoard();
  const publications = [];
  const runtimeErrors = [], network = [];
  let fixture, browserState;
  try {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-074-about-provider-'));
    seedAboutManifest(root, 'main', 'main', 'v1.3.0');
    write(root, '.dude/metadata/profile.md', '# Install Profile\n\n```json\n{"installed":{}}\n```\n');
    write(root, 'packs/observer/pack.md', [
      '---',
      'name: observer',
      'description: "Quiescent About continuity catalog fixture."',
      'use-cases: [ui]',
      '---',
      '# Observer',
      '',
    ].join('\n'));
    const feature = createIdea(root, 74, 'about-continuity-feature', 'defined', [
      '# Tasks',
      '',
      '- [~] T001@074abcde Retained About task instruction.',
      '',
    ].join('\n'));
    createIdea(root, 75, 'unrelated-query-record', 'defined');
    const preview = createPreview(root, /** @type {any} */ (feature));
    fixture = await createFixture(root);
    const scope = { kind: 'feature', ideaPath: feature.ideaPath, specPath: feature.specPath };
    const factRequest = requestFor(fixture, 'fact', { input: { kind: 'text' } }, scope);
    factRequest.prompt = 'Keep this unsent answer through the production About route';
    const fact = await publish(fixture, factRequest);
    publications.push(fact);
    const reviewRequest = requestFor(fixture, 'preview', preview, scope);
    reviewRequest.prompt = 'Keep saved and working Review markup through About';
    const review = await publish(fixture, reviewRequest);
    publications.push(review);

    browserState = await startBrowser();
    const { page } = browserState;
    page.on('Runtime.exceptionThrown', event => runtimeErrors.push(event.exceptionDetails));
    page.on('Network.requestWillBeSent', event => {
      if (/^https?:/.test(event.request.url)) {
        network.push({ method: event.request.method, url: event.request.url });
      }
    });
    await navigate(page, fixture, 1440, 'light');

    await fill(page, `document.querySelector('input[aria-label="Filter work by number or title"]')`, 'continuity');
    const finderBeforeSelection = await evaluate(page, `({
      query: document.querySelector('input[aria-label="Filter work by number or title"]').value,
      paths: [...document.querySelectorAll('[data-work-path]')]
        .map(node => node.getAttribute('data-work-path')),
    })`);
    assert.deepEqual(finderBeforeSelection, {
      query: 'continuity',
      paths: [feature.ideaPath],
    }, 'the finder query narrows discovery before a separate work selection is committed');
    await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
    await until(() => evaluate(page, `Boolean(document.querySelector('[aria-label="Work item views"]'))`), 'FeatureView tabs');
    await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Tasks'))`);
    await visible(page, 'Retained About task instruction.');
    await click(page, `document.querySelector('[data-task-key="T001@074abcde"]')`);
    assert.equal(await evaluate(page, `document.querySelector('[data-task-detail]')
      ?.getAttribute('data-task-detail')`), 'T001@074abcde');

    const ideaDraft = '  Unsent New work text survives the production About route.  ';
    await clickRailTab(page, 'new');
    await fill(page, field('Describe the work'), ideaDraft);
    await clickRailTab(page, 'needs');
    await click(page, `[...document.querySelectorAll('button')].find(node =>
      node.innerText.includes(${JSON.stringify(factRequest.prompt)}) && node.getClientRects().length)`);
    const answerDraft = '  Unsent answer text survives the production About route.  ';
    await fill(page, `document.querySelector('textarea[aria-label="Write your answer"]')`, answerDraft);
    await clickRailTab(page, 'overview');
    await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
    assert.equal(await evaluate(page, `document.querySelector('[data-task-detail]')
      ?.getAttribute('data-task-detail')`), 'T001@074abcde');

    await openFeatureReview(page);
    await pauseReview(page);
    await click(page, `document.querySelector('[aria-label="Box (B)"]')`);
    await openReviewDetails(page);
    await click(page, button('Add at center'));
    await visible(page, 'Comments (1)');
    await closeReviewDetails(page);
    await saveWorkingMarkup(page, network, output);
    const reviews = path.join(root, ...path.posix.dirname(feature.specPath).split('/'), 'reviews');
    const saved = await until(() => {
      if (!fs.existsSync(reviews)) return null;
      const submission = fs.readdirSync(reviews)
        .find(name => fs.existsSync(path.join(reviews, name, 'working.json')));
      if (!submission) return null;
      const file = path.join(reviews, submission, 'working.json');
      const bytes = fs.readFileSync(file);
      const value = JSON.parse(bytes.toString('utf8'));
      return value.state.snapshots[0]?.annotations.length === 1 ? { file, bytes, value } : null;
    }, 'one explicitly saved production Review annotation');
    const savedAnnotationId = saved.value.state.snapshots[0].annotations[0].id;

    await click(page, `document.querySelector('[aria-label="Circle (O)"]')`);
    await openReviewDetails(page);
    await click(page, button('Add at center'));
    await visible(page, 'Comments (2)');
    await closeReviewDetails(page);
    await evaluate(page, `(() => {
      window.__074ProviderReviewWorkspace = document.querySelector('[data-review-workspace]');
      window.__074ProviderReviewFrame = document.querySelector('.dude-review-frame');
      window.__074ProviderReviewOverlay = document.querySelector('.dude-review-overlay');
    })()`);

    const api = await readAboutApi(fixture.instance.url);
    assert.deepEqual(api, {
      status: 200,
      cacheControl: 'no-store',
      body: { installedRef: 'main', sourceRef: 'main', baseRelease: 'v1.3.0' },
    }, 'the production provider serves the recorded development base beside the unchanged refs');
    await click(page, `document.querySelector('[data-review-return]')`);
    await clickRailTab(page, 'packs');
    await until(() => evaluate(page, `document.querySelector('[aria-label="Reload packs"]')
      ?.getAttribute('aria-busy') === 'false'`), 'quiescent production Settings read');

    // Add/import keeps a typed Source through About, and a request waiting in
    // Inbox withholds Request import in its own words.
    await click(page, `document.querySelector('[data-pack-context="import"]')`);
    const typedSource = 'C:\\Users\\you\\agent-kit\\ops';
    await fill(page, `document.querySelector('[data-import-source]')`, typedSource);
    assert.deepEqual(await evaluate(page, `({ disabled: document.querySelector('[data-import-request]').disabled,
      note: document.querySelector('[data-import-note]').textContent })`),
    { disabled: true, note: 'A request is waiting in Inbox. Respond to it before requesting an import.' },
    'a waiting request withholds Request import');
    const about = await openAbout(page);
    assert.deepEqual(about, {
      heading: 'Dude',
      rows: [
        ['Dude version', ABOUT_KNOWN_BASE],
        ['Author', 'Enrique Gonzalez'],
        ['Repository', 'https://github.com/E-G-C/dude'],
        ['Update channel', 'Development (main)'],
      ],
      note: 'Recorded installation metadata; installed files are not verified.',
      link: {
        text: 'https://github.com/E-G-C/dude',
        href: 'https://github.com/E-G-C/dude',
        target: '_blank',
        rel: 'noopener noreferrer',
      },
      footer: `About · ${ABOUT_KNOWN_BASE}`,
      reloadVisible: false,
      selectedSection: 'about',
    });
    await returnToPacks(page);
    assert.equal(await evaluate(page, `document.querySelector('[data-settings-section="packs"]')
      ?.getAttribute('aria-selected')`), 'true');
    assert.deepEqual(await evaluate(page, `({
      selected: document.querySelector('[data-pack-context][aria-selected="true"]')?.getAttribute('data-pack-context'),
      source: document.querySelector('[data-import-source]')?.value })`), { selected: 'import', source: typedSource },
    'About keeps Add/import and its typed Source');

    await clickRailTab(page, 'overview');
    await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
    await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Tasks'))`);
    assert.equal(await evaluate(page, `document.querySelector('[data-task-detail]')
      ?.getAttribute('data-task-detail')`), 'T001@074abcde',
    'task inspection survives the local Settings/About/Packs visit');
    assert.equal(await evaluate(page, `document.querySelector('header [aria-label^="Find work"]')
      ?.getAttribute('aria-label')?.includes('074')`), true);
    await clickRailTab(page, 'new');
    assert.equal(await evaluate(page, `${field('Describe the work')}.value`), ideaDraft);
    await clickRailTab(page, 'needs');
    if (await evaluate(page, `Boolean(document.querySelector('[aria-label="Message actions"]')) && !document.querySelector('#dude-panel-needs')?.innerText.includes(${JSON.stringify(factRequest.prompt)})`)) {
      await click(page, `[...document.querySelectorAll('[aria-label="Message actions"] button')].find(node => node.innerText.trim() === 'Inbox')`);
    }
    if (!await evaluate(page, `Boolean(document.querySelector('textarea[aria-label="Write your answer"]'))`)) {
      await click(page, `[...document.querySelectorAll('#dude-panel-needs [data-request-key]')].find(node => node.innerText.includes(${JSON.stringify(factRequest.prompt)}))`);
    }
    assert.equal(await evaluate(page, `document.querySelector('textarea[aria-label="Write your answer"]')?.value`), answerDraft);
    assert.equal(fixture.provider.read().requests.find(item =>
      item.request.requestRef === factRequest.requestRef).phase, 'pending');

    await clickRailTab(page, 'overview');
    await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
    await openFeatureReview(page);
    await until(() => evaluate(page, `Boolean(document.querySelector('.dude-review-overlay'))
      && !document.querySelector('[aria-label="Circle (O)"]').matches(':disabled,[aria-disabled="true"]')`),
    'same production Review restored after About', 60_000);
    const restoredReview = await evaluate(page, `({
      sameWorkspace: document.querySelector('[data-review-workspace]') === window.__074ProviderReviewWorkspace,
      sameFrame: document.querySelector('.dude-review-frame') === window.__074ProviderReviewFrame,
      sameOverlay: document.querySelector('.dude-review-overlay') === window.__074ProviderReviewOverlay,
      comments: [...document.querySelectorAll('button')].some(node =>
        node.innerText.trim() === 'Comments (2)' && node.getClientRects().length),
    })`);
    assert.deepEqual(restoredReview, {
      sameWorkspace: true,
      sameFrame: true,
      sameOverlay: true,
      comments: true,
    }, 'saved and current working markup return in the same Review allocation');
    const currentWorking = JSON.parse(fs.readFileSync(saved.file, 'utf8'));
    assert.equal(currentWorking.state.snapshots[0].annotations.some(item => item.id === savedAnnotationId), true,
      'the explicitly saved annotation remains in the working record');

    await click(page, `document.querySelector('[data-review-return]')`);
    await click(page, `document.querySelector('header [aria-label^="Find work"]')`);
    await click(page, button('Clear selection'));
    const finderAfterClear = await evaluate(page, `({
      query: document.querySelector('input[aria-label="Filter work by number or title"]').value,
      paths: [...document.querySelectorAll('[data-work-path]')]
        .map(node => node.getAttribute('data-work-path')),
    })`);
    assert.deepEqual(finderAfterClear, {
      query: '',
      paths: [feature.ideaPath, '.dude/ideas/075-unrelated-query-record.md'],
    }, 'Clear restores discovery defaults rather than treating the prior query as selected-work identity');
    assert.equal(network.filter(entry => new URL(entry.url).pathname === '/api/about').length, 1);
    assert.deepEqual(network.filter(entry =>
      new URL(entry.url).origin !== new URL(fixture.instance.url).origin), [],
    'rendering About and its ordinary repository anchor starts no third-party request');
    assert.deepEqual(runtimeErrors, []);
    output.results.push({
      case: 'production-provider-continuity',
      browser: browserState.version.Browser,
      api,
      about,
      task: 'T001@074abcde',
      finder: { beforeSelection: finderBeforeSelection, afterClear: finderAfterClear },
      drafts: { idea: ideaDraft, answer: answerDraft },
      review: {
        savedWorkingSha256: sha256(saved.bytes),
        currentWorkingSha256: sha256(fs.readFileSync(saved.file)),
        savedAnnotationId,
        annotations: currentWorking.state.snapshots[0].annotations.length,
        restoredReview,
      },
      aboutRequests: network.filter(entry => new URL(entry.url).pathname === '/api/about'),
      embeddedHostObserved: false,
    });
  } finally {
    for (const publication of publications) publication.controller.abort();
    await Promise.allSettled(publications.map(publication => publication.result));
    await runCleanupSteps(
      async () => { if (browserState) await cleanupBrowserDriver(browserState); },
      async () => { if (fixture) await fixture.close(); },
      () => board.close(),
    );
  }
});

test('075 About: production Packs view and one dialog install survive recorded-base About round trips', {
  timeout: 240_000,
  concurrency: false,
}, async context => {
  if (!browserReady(context)) return;
  await withPackJourney(context, 'install', { name: '075-about-roundtrip', about: true },
    async ({ fixture, page, output, network, foreign }) => {
      await clickRailTab(page, 'packs');
      await until(() => evaluate(page, `document.querySelector('[aria-label="Reload packs"]')
        ?.getAttribute('aria-busy') === 'false'`), 'quiescent About pack catalog');
      // Installed is the profile's packs (none yet) plus the workspace's one hand-made
      // project agent, dude-local-unrelated, which the journey fixture preserves.
      assert.deepEqual(await evaluate(page, `({
        context: document.querySelector('[data-pack-context][aria-selected="true"]')?.dataset.packContext,
        installed: document.querySelector('[data-pack-total="installed"]')?.textContent,
        available: document.querySelector('[data-pack-total="available"]')?.textContent,
      })`), { context: 'installed', installed: '1', available: '?' }, 'entry reads no catalog, so Available is unknown rather than empty');
      // One explicit Reload reads the catalogs, as a person would.
      await reloadPacks(page);
      assert.equal(await evaluate(page, `document.querySelector('[data-pack-total="available"]')?.textContent`), '28');

      await click(page, `document.querySelector('[data-pack-context="available"]')`);
      await choose(page, 'Use case', 'ui');
      assert.deepEqual(await evaluate(page, `({
        count: document.querySelector('[data-pack-count]')?.textContent,
        page: document.querySelector('[data-pack-page]')?.textContent,
      })`), { count: '1–25 of 28 matches', page: 'Page 1 of 2' });
      await click(page, `document.querySelector('[aria-label="Next pack page"]')`);
      assert.deepEqual(await evaluate(page, `[...document.querySelectorAll('[data-pack-row]')]
        .map(node => node.getAttribute('data-pack-row').replace(/@src_[0-9a-f]{32}$/, ''))`), ['pack:foxtrot', 'pack:golf', 'pack:hotel']);
      await click(page, `document.querySelector('[data-pack-row^="pack:hotel@"]')`);
      assert.equal(await evaluate(page, `document.querySelector('[data-pack-description]')
        ?.textContent.trim()`), 'Quiescent hotel catalog fixture.');
      const retainedView = await evaluate(page, `({
        context: document.querySelector('[data-pack-context][aria-selected="true"]')?.dataset.packContext,
        filter: ${field('Use case')}?.textContent.trim(),
        page: document.querySelector('[data-pack-page]')?.textContent,
        detail: document.querySelector('[data-pack-detail]')?.dataset.packDetail,
      })`);

      const api = await readAboutApi(fixture.instance.url);
      assert.deepEqual(api.body, { installedRef: 'main', sourceRef: 'main', baseRelease: 'v1.3.0' });
      assert.equal(api.status, 200);
      assert.equal(api.cacheControl, 'no-store');
      const aboutBeforeRequest = await openAbout(page);
      assert.equal(aboutBeforeRequest.rows[0][1], ABOUT_KNOWN_BASE);
      assert.equal(aboutBeforeRequest.rows[1][1], 'Enrique Gonzalez');
      assert.equal(aboutBeforeRequest.rows[3][1], 'Development (main)', 'the channel never becomes the base');
      assert.deepEqual(aboutBeforeRequest.link, {
        text: 'https://github.com/E-G-C/dude',
        href: 'https://github.com/E-G-C/dude',
        target: '_blank',
        rel: 'noopener noreferrer',
      });
      await returnToPacks(page);
      assert.deepEqual(await evaluate(page, `({
        context: document.querySelector('[data-pack-context][aria-selected="true"]')?.dataset.packContext,
        filter: ${field('Use case')}?.textContent.trim(),
        page: document.querySelector('[data-pack-page]')?.textContent,
        detail: document.querySelector('[data-pack-detail]')?.dataset.packDetail,
      })`), retainedView, 'Available/filter/page/detail survive the local About round trip');
      await click(page, button('Back to results'));

      const readsBeforeReload = network.filter(item =>
        item.method === 'GET' && item.path === '/api/packs').length;
      await click(page, `document.querySelector('[aria-label="Reload packs"]')`);
      await until(async () => (await evaluate(page, `document.querySelector('[aria-label="Reload packs"]')
        ?.getAttribute('aria-busy') === 'false'
        && Boolean(document.querySelector('[data-pack-row^="pack:alpha@"]'))`))
        && network.filter(item => item.method === 'GET' && item.path === '/api/packs').length > readsBeforeReload,
      'explicit pack reload completes');
      assert.equal(await evaluate(page, `Boolean(document.querySelector('[data-pack-row^="pack:alpha@"]'))`), true);
      await click(page, `document.querySelector('[data-pack-row^="pack:alpha@"]')`);

      // One click in the pack action dialog installs alpha; nothing is sent to the session.
      const before = packTree(fixture.root);
      const phase = value => until(() => evaluate(page, `document.querySelector('[data-pack-action-dialog]')
        ?.getAttribute('data-pack-action-phase') === ${JSON.stringify(value)}`), `the pack action ${value} state`);
      await click(page, `document.querySelector('[data-pack-operation="install"]')`);
      await phase('ready');
      assert.deepEqual(packTree(fixture.root), before, 'the preview writes nothing');
      await click(page, `document.querySelector('[data-pack-action-primary]')`);
      await phase('success');
      await until(() => evaluate(page, `document.querySelector('[data-pack-total="installed"]')
        ?.textContent === '2'`), 'the automatic read lists the installed pack beside the project agent');
      await click(page, `document.querySelector('[data-pack-action-primary]')`);
      assert.equal(await evaluate(page, `document.querySelector('[data-pack-action-dialog]').open`), false, 'Done closes the dialog');

      const aboutApplied = await openAbout(page);
      assert.equal(aboutApplied.rows[0][1], ABOUT_KNOWN_BASE, 'an installed pack leaves the recorded base in place');
      await returnToPacks(page);
      await click(page, `document.querySelector('[data-pack-context="installed"]')`);
      assert.equal(await evaluate(page, `Boolean(document.querySelector('[data-pack-row="pack:alpha"]'))`), true);
      assert.deepEqual([fixture.sends.length, fixture.provider.read().requests.length], [0, 0],
        'About visits, Reload, and the install send nothing and ask nothing in Needs you');
      assert.equal(network.filter(item => item.method === 'GET' && item.path === '/api/about').length, 2);
      assert.deepEqual(foreign, [], 'About rendering does not contact the repository URL');
      output.results.push({
        case: 'about-pack-roundtrip',
        api,
        retainedView,
        aboutBeforeRequest,
        aboutApplied,
        actions: network.filter(item => item.path === '/api/packs/action').map(item => item.body.op),
        installed: cmdStatus({ root: fixture.root }).result.installed.alpha,
        aboutRequests: network.filter(item => item.path === '/api/about'),
      });
    });
});

/*
 * 089 GitHub sign-in with the production provider: the extension's real session
 * controller, given to this Canvas as production gives it, with GitHub's three
 * sign-in endpoints answered in this process from the case's script. The packs
 * come from the workspace's own library, so no read reaches GitHub. The account
 * and code are this file's fixtures, and the token is a sentinel made here.
 */
const T089_ENDPOINTS = Object.freeze({
  code: 'https://github.com/login/device/code',
  token: 'https://github.com/login/oauth/access_token',
  account: 'https://api.github.com/user',
});
const T089_LOGIN = 'production-tester';
const T089_CODE = 'MNBV-3XCZ';

/**
 * The session controller and GitHub's sign-in endpoints for one case. Every poll
 * waits while held and is approved once released. Every other address passes
 * on. `restore()` ends the session and puts fetch back.
 */
async function t089SignIn() {
  const { createGitHubSession } = await import('../../src/extensions/dude/lib/github-session.mjs');
  const original = globalThis.fetch;
  /** @type {Array<() => void>} */
  const waiting = [];
  const world = { secret: `gho_${randomUUID().replaceAll('-', '')}`, held: false,
    /** @type {string[]} */ requests: [] };
  /** @param {unknown} body */
  const answer = body => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json; charset=utf-8' } });
  globalThis.fetch = async (/** @type {any} */ input, /** @type {any} */ init = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const endpoint = Object.entries(T089_ENDPOINTS).find(([, address]) => address === url.href)?.[0];
    if (!endpoint) return original(input, init);
    world.requests.push(endpoint);
    if (endpoint === 'code') {
      return answer({ device_code: `dc_${randomUUID().replaceAll('-', '')}`, user_code: T089_CODE,
        verification_uri: 'https://github.com/login/device', expires_in: 900, interval: 5 });
    }
    if (endpoint === 'token') return answer({ access_token: world.secret, token_type: 'bearer', scope: 'repo' });
    return answer({ login: T089_LOGIN, id: 1 });
  };
  const session = createGitHubSession({ clientId: 'Iv1.t089fixtureclient', sleep: (_ms, signal) => (world.held
    ? new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      waiting.push(() => resolve(undefined));
    }) : Promise.resolve()) });
  return Object.assign(world, {
    session,
    hold() { world.held = true; },
    release() { world.held = false; waiting.splice(0).forEach(go => go()); },
    restore() { session.end(); globalThis.fetch = original; },
  });
}

test('089 GitHub sign-in: with the production provider, Sources\' Settings > Accounts opens Accounts, where a sign-in started finishes while Available keeps its filter, page, and selection, a change is announced in New idea without taking focus or the unsent draft, a reload shows the session\'s state, and no pack is read', {
  timeout: 300_000,
  concurrency: false,
}, async context => {
  if (!browserReady(context)) return;
  const signIn = await t089SignIn();
  try {
    await withPackJourney(context, 'install', { name: '089-sign-in', about: true, githubSession: signIn.session },
      async ({ fixture, page, output, network, foreign }) => {
        const said = (/** @type {string} */ kind) => evaluate(page, `document.querySelector('[data-github-session-${kind}]')?.textContent ?? null`);
        const section = () => evaluate(page, `(() => { const node = document.querySelector('[data-accounts-panel]:not([hidden]) [data-github-signin]');
          return node && { state: node.getAttribute('data-github-signin'), code: node.querySelector('[data-github-code]')?.textContent ?? null,
            account: node.querySelector('[data-github-account]')?.innerText.trim() ?? null,
            outcome: node.querySelector('[data-github-outcome]')?.getAttribute('data-github-outcome') ?? null }; })()`);
        const view = () => evaluate(page, `({
          context: document.querySelector('[data-pack-context][aria-selected="true"]')?.dataset.packContext,
          filter: ${field('Use case')}?.textContent.trim(),
          page: document.querySelector('[data-pack-page]')?.textContent,
          detail: document.querySelector('[data-pack-detail]')?.dataset.packDetail ?? null,
        })`);
        const shell = () => evaluate(page, `({
          section: document.querySelector('[data-settings-section][aria-selected="true"]')?.getAttribute('data-settings-section'),
          focus: document.activeElement?.getAttribute('data-settings-section') ?? null,
          footer: document.querySelector('footer[aria-label="Workspace status"] > span:last-child')?.textContent.trim(),
          reloadPacks: [...document.querySelectorAll('header [role="toolbar"] button')]
            .some(node => node.getAttribute('aria-label') === 'Reload packs'),
        })`);
        const packReads = () => network.filter(item => item.method === 'GET' && item.path === '/api/packs').length;
        const settled = () => until(() => evaluate(page, `document.querySelector('[aria-label="Reload packs"]')
          ?.getAttribute('aria-busy') === 'false'`), 'quiescent Packs');
        await clickRailTab(page, 'packs');
        await settled();
        assert.deepEqual(signIn.requests, [], 'opening Canvas and Settings asks GitHub nothing');
        await reloadPacks(page);
        await click(page, `document.querySelector('[data-pack-context="available"]')`);
        await choose(page, 'Use case', 'ui');
        await click(page, `document.querySelector('[aria-label="Next pack page"]')`);
        await click(page, `document.querySelector('[data-pack-row^="pack:hotel@"]')`);
        const retained = await view();
        assert.deepEqual([retained.context, retained.filter, retained.page], ['available', 'ui', 'Page 2 of 2']);
        assert.ok(retained.detail?.startsWith('pack:hotel@'), JSON.stringify(retained));

        // Sources keeps one line; its Settings > Accounts opens Accounts with focus on its tab and starts nothing.
        await click(page, `document.querySelector('[data-pack-context="sources"]')`);
        assert.equal(await evaluate(page, `document.querySelector('[data-sources-accounts-note]')?.innerText.replace(/\\s+/g, ' ').trim()`),
          'GitHub sign-in is managed in Settings > Accounts.');
        const reads = packReads();
        await click(page, `document.querySelector('[data-sources-accounts] > span')`);
        await until(async () => (await section())?.state === 'signed_out', 'Accounts');
        assert.deepEqual(await shell(), { section: 'accounts', focus: 'accounts', footer: 'Accounts · This session', reloadPacks: false });
        assert.deepEqual([signIn.requests, packReads()], [[], reads], 'opening Accounts asks GitHub nothing and reads no pack');

        // Accounts: Sign in, and GitHub's code arrives.
        signIn.hold();
        await click(page, `document.querySelector('[data-github-action]')`);
        await until(async () => (await section())?.state === 'waiting', 'the code');
        assert.equal((await section())?.code, T089_CODE);

        // Back in Packs, then Available, the approval arrives: the view stays, focus stays, and the shell says so.
        await click(page, `document.querySelector('[data-settings-section="packs"]')`);
        await settled();
        await click(page, `document.querySelector('[data-pack-context="available"]')`);
        assert.deepEqual(await view(), retained, 'Accounts and back keep the Available view');
        signIn.release();
        await until(async () => await said('status') === `Signed in as @${T089_LOGIN}.`, 'the sign-in announcement');
        assert.deepEqual(await view(), retained, 'signing in keeps the filter, page, and selection');
        assert.equal(await evaluate(page, `document.activeElement?.getAttribute('data-pack-context')`), 'available', 'and leaves focus where it was');

        // New work holds an unsent draft when the session signs out elsewhere: the shell says so there, and nothing else changes.
        const draft = '  Unsent work text survives a sign-out from another panel.  ';
        await clickRailTab(page, 'new');
        await fill(page, field('Describe the work'), draft);
        signIn.session.signOut();
        await until(async () => await said('status') === 'Signed out. Public pack reads and open-issue browsing are anonymous again.', 'the sign-out announcement');
        assert.equal(await evaluate(page, `${field('Describe the work')}.value`), draft);
        assert.equal(await evaluate(page, `document.activeElement === ${field('Describe the work')}`), true, 'focus stays in the draft');
        assert.equal(packReads(), reads, 'no sign-in change reads a pack');

        // A reload shows the session's state, not the page's.
        await navigate(page, fixture);
        await clickRailTab(page, 'packs');
        await settled();
        await click(page, `document.querySelector('[data-settings-section="accounts"]')`);
        await until(async () => (await section())?.outcome === 'signed_out', 'the outcome after a reload');
        assert.deepEqual(signIn.requests, ['code', 'token', 'account'], 'one attempt, one poll, and one account lookup');
        assert.deepEqual(foreign, [], 'the page contacts no GitHub address itself');
        const text = await evaluate(page, 'document.documentElement.outerHTML');
        assert.equal(text.includes(signIn.secret), false, 'the token never reaches the page');
        output.results.push({ case: '089-sign-in', requests: signIn.requests, reads, retained });
      });
  } finally {
    signIn.restore();
  }
});

/** Write disposable `dude-local-*` skills, as a real workspace holds them. @param {string} root @param {string[]} names */
function writeProjectSkills(root, names) {
  for (const name of names) {
    write(root, `.github/skills/${name}/SKILL.md`, `---\nname: ${name}\ndescription: "Disposable ${name}."\n---\n# ${name}\n`);
  }
}

test('073 Installed: the production provider pages exactly 25 and 26 rows by opaque key and keeps a selection across a real reload', {
  timeout: 240_000,
  concurrency: false,
}, async context => {
  if (!browserReady(context)) return;
  // Installed is the real installed pack alpha first, then project rows by name and type:
  // the hand-made dude-local-unrelated agent, a same-name agent and skill, and the fills.
  await withPackJourney(context, 'refresh', { name: '073-installed-paging', about: true },
    async ({ fixture, page, output, network }) => {
      const packReads = () => network.filter(item => item.method === 'GET' && item.path === '/api/packs').length;
      const reload = async () => {
        const reads = packReads();
        await click(page, `document.querySelector('[aria-label="Reload packs"]')`);
        await until(async () => packReads() > reads && await evaluate(page, `document.querySelector('[aria-label="Reload packs"]')
          ?.getAttribute('aria-busy') === 'false'`), 'explicit pack reload completes');
      };
      const view = () => evaluate(page, `({
        context: document.querySelector('[data-pack-context][aria-selected="true"]')?.dataset.packContext,
        columns: [...document.querySelectorAll('[data-pack-scroll] [role="columnheader"]')].map(node => node.textContent),
        count: document.querySelector('[data-pack-count]')?.textContent,
        page: document.querySelector('[data-pack-page]')?.textContent,
        keys: [...document.querySelectorAll('[data-pack-row]')].map(node => node.getAttribute('data-pack-row')),
        selected: [...document.querySelectorAll('[data-pack-row][aria-selected="true"]')].map(node => node.getAttribute('data-pack-row')),
        detail: document.querySelector('[data-pack-detail]')?.dataset.packDetail ?? null,
        previous: document.querySelector('[aria-label="Previous pack page"]').disabled,
        next: document.querySelector('[aria-label="Next pack page"]').disabled,
        installed: document.querySelector('[data-pack-total="installed"]')?.textContent,
        available: document.querySelector('[data-pack-total="available"]')?.textContent,
      })`);
      const geometry = () => evaluate(page, `(() => {
        const rect = selector => document.querySelector(selector).getBoundingClientRect();
        const rows = document.querySelector('[data-pack-scroll]');
        return { innerHeight, scroll: rect('[data-pack-scroll]').toJSON(), pager: rect('[data-pack-pager]').toJSON(),
          overflow: getComputedStyle(rows).overflowY, filled: rows.scrollHeight > rows.clientHeight };
      })()`);
      const fills = Array.from({ length: 22 }, (_, index) => `dude-local-fill-${String(index + 1).padStart(2, '0')}`);
      const skillKey = name => `project:skill:${name}`;
      write(fixture.root, '.github/agents/dude-local-twin.agent.md', '---\nname: Twin Agent\ndescription: "The twin agent."\n---\nTwin.\n');
      writeProjectSkills(fixture.root, ['dude-local-twin', ...fills.slice(0, 21)]);

      await clickRailTab(page, 'packs');
      await until(() => evaluate(page, `document.querySelector('[aria-label="Reload packs"]')
        ?.getAttribute('aria-busy') === 'false'`), 'quiescent pack catalog');
      await reload();

      // Exactly 25 rows: one page, with Previous and Next both disabled.
      const exact = ['pack:alpha', ...fills.slice(0, 21).map(skillKey), 'project:agent:dude-local-twin',
        skillKey('dude-local-twin'), 'project:agent:dude-local-unrelated'];
      assert.equal(exact.length, 25);
      let state = await view();
      assert.deepEqual(state.columns, ['Name', 'Type', 'Source', 'Use cases']);
      assert.deepEqual([state.installed, state.keys, state.count, state.page, state.previous, state.next],
        ['25', exact, '1–25 of 25', 'Page 1 of 1', true, true]);
      let g = await geometry();
      assert.ok(g.filled && g.overflow === 'auto' && Math.abs(g.pager.top - g.scroll.bottom) <= 1 && g.pager.bottom <= g.innerHeight,
        `a full page fills its results above the pinned pager: ${JSON.stringify(g)}`);
      const capture = await page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(path.join(output.directory, 'production-installed-exact-25-1440x900-light.png'), Buffer.from(capture.data, 'base64'));

      // One more project file makes 26: a second page of one row, every row exactly once.
      writeProjectSkills(fixture.root, [fills[21]]);
      await reload();
      state = await view();
      const first = ['pack:alpha', ...fills.map(skillKey), 'project:agent:dude-local-twin', skillKey('dude-local-twin')];
      assert.equal(first.length, 25);
      assert.deepEqual([state.installed, state.keys, state.count, state.page, state.previous, state.next],
        ['26', first, '1–25 of 26', 'Page 1 of 2', true, false]);
      await click(page, `document.querySelector('[aria-label="Next pack page"]')`);
      state = await view();
      assert.deepEqual([state.keys, state.count, state.page, state.previous, state.next],
        [['project:agent:dude-local-unrelated'], '26–26 of 26', 'Page 2 of 2', false, true]);
      assert.deepEqual([...first, ...state.keys].length, new Set([...first, ...state.keys]).size, 'no row repeats across the pages');

      // A same-name agent and skill never share selection or focus; the server's exact message renders.
      await click(page, `document.querySelector('[aria-label="Previous pack page"]')`);
      await click(page, `document.querySelector('[data-pack-row="project:agent:dude-local-twin"]')`);
      state = await view();
      assert.deepEqual([state.detail, state.selected], ['project:agent:dude-local-twin', ['project:agent:dude-local-twin']]);
      await press(page, 'Escape');
      assert.equal(await evaluate(page, `document.activeElement?.getAttribute('data-pack-row')`), 'project:agent:dude-local-twin');
      await click(page, `document.querySelector('[data-pack-row="${skillKey('dude-local-twin')}"]')`);
      assert.deepEqual((await view()).selected, [skillKey('dude-local-twin')]);
      await press(page, 'Escape');

      // A selected row on page 2 survives a real reload, with its filters and page, while its file exists.
      await click(page, `document.querySelector('[aria-label="Next pack page"]')`);
      await click(page, `document.querySelector('[data-pack-row="project:agent:dude-local-unrelated"]')`);
      const served = await (await fetch(new URL('/api/packs', fixture.instance.url), { signal: AbortSignal.timeout(DEADLINE) })).json();
      const unrelated = served.project.items.find(item => item.key === 'project:agent:dude-local-unrelated');
      assert.equal(unrelated.description.state, 'unavailable');
      assert.equal(await evaluate(page, `document.querySelector('[data-pack-description]').textContent`), unrelated.description.message,
        'the Canvas renders the server\'s exact description reason');
      await reload();
      state = await view();
      assert.deepEqual([state.page, state.detail, state.selected], ['Page 2 of 2', 'project:agent:dude-local-unrelated', ['project:agent:dude-local-unrelated']]);

      // Available stays pack-only: Name first, no Type, no project row, and its own paging.
      await click(page, `document.querySelector('[data-pack-context="available"]')`);
      state = await view();
      assert.deepEqual(state.columns, ['Name', 'Source', 'Use cases']);
      const available = Number(state.available);
      assert.ok(available > 25, `Available spans two pages (${available})`);
      const traversed = [...state.keys];
      assert.deepEqual([state.keys.length, state.count, state.page, state.previous, state.next],
        [25, `1–25 of ${available}`, `Page 1 of ${Math.ceil(available / 25)}`, true, false]);
      await click(page, `document.querySelector('[aria-label="Next pack page"]')`);
      state = await view();
      traversed.push(...state.keys);
      assert.equal(traversed.length, available);
      assert.equal(new Set(traversed).size, available, 'every Available pack appears once across the pages');
      assert.equal(traversed.every(key => key.startsWith('pack:')), true, 'Available lists no project row');
      // Choosing a view starts it afresh. Removing the selected file leaves no row to follow: the existing reset applies.
      await click(page, `document.querySelector('[data-pack-context="installed"]')`);
      state = await view();
      assert.deepEqual([state.page, state.detail], ['Page 1 of 2', null]);
      await click(page, `document.querySelector('[aria-label="Next pack page"]')`);
      await click(page, `document.querySelector('[data-pack-row="project:agent:dude-local-unrelated"]')`);
      assert.equal((await view()).detail, 'project:agent:dude-local-unrelated');
      fs.rmSync(path.join(fixture.root, '.github', 'agents', 'dude-local-unrelated.agent.md'));
      await reload();
      state = await view();
      assert.deepEqual([state.installed, state.page, state.detail, state.selected, state.keys.length], ['25', 'Page 1 of 1', null, [], 25]);
    });
});

test('083 Pack actions: with the production provider, Refresh, Remove, and Install pass the audit across sizes and themes, and a removed pack returns to Available after Reload packs', {
  timeout: 300_000,
  concurrency: false,
}, async context => {
  if (!browserReady(context)) return;
  await withPackJourney(context, 'refresh', { name: '083-pack-actions' }, async ({ fixture, page, output, network }) => {
    const state = () => evaluate(page, `(() => {
      const dialog = document.querySelector('[data-pack-action-dialog]'), at = document.activeElement;
      return { open: dialog.open, phase: dialog.getAttribute('data-pack-action-phase'),
        focus: at?.getAttribute('data-pack-operation') ?? at?.tagName ?? null };
    })()`);
    const phase = value => until(async () => (await state()).phase === value, `the pack action ${value} state`);
    const rows = () => evaluate(page, `[...document.querySelectorAll('[data-pack-row]')]
      .map(node => node.getAttribute('data-pack-row').replace(/@src_[0-9a-f]{32}$/, ''))`);
    const run = async (operation, ready, done) => {
      await click(page, `document.querySelector('[data-pack-operation="${operation}"]')`);
      await phase('ready');
      if (ready) { await viewport(page, ready.width, ready.theme, ready.height, ready.scale); await audit(page, output, `083-${operation}-ready-${ready.name}`); }
      await click(page, `document.querySelector('[data-pack-action-primary]')`);
      await phase('success');
      // An install's success view settles when the automatic read lists the pack.
      if (operation === 'install') await until(() => evaluate(page, `document.querySelector('[data-pack-action-show]')?.disabled === false`), 'Installed lists the pack');
      await viewport(page, done.width, done.theme, done.height, done.scale);
      await audit(page, output, `083-${operation}-success-${done.name}`);
    };
    await clickRailTab(page, 'packs');
    await until(() => evaluate(page, `document.querySelector('[aria-label="Reload packs"]')?.getAttribute('aria-busy') === 'false'
      && Boolean(document.querySelector('[data-pack-row="pack:alpha"]'))`), 'Installed lists alpha');
    await reloadPacks(page);

    await click(page, `document.querySelector('[data-pack-row="pack:alpha"]')`);
    await run('refresh', { name: '1440x900-light', width: 1440, height: 900, theme: 'light', scale: 1 },
      { name: '200pct-dark', width: 720, height: 450, theme: 'dark', scale: 2 });
    await press(page, 'Escape');
    assert.deepEqual(await state(), { open: false, phase: null, focus: 'refresh' }, 'Escape is Done, and focus returns to Refresh');

    await run('remove', { name: '360x900-dark', width: 360, height: 900, theme: 'dark', scale: 1 },
      { name: '360x900-dark', width: 360, height: 900, theme: 'dark', scale: 1 });
    await click(page, `document.querySelector('[data-pack-action-primary]')`);
    await until(async () => !(await rows()).includes('pack:alpha'), 'Installed no longer lists alpha');
    assert.deepEqual(await state(), { open: false, phase: null, focus: 'H1' }, 'the row is gone, so focus goes to the heading');

    // The automatic read keeps the last catalog, so alpha returns to Available with the next Reload packs.
    await viewport(page, 1440, 'light');
    await click(page, `document.querySelector('[data-pack-context="available"]')`);
    assert.equal((await rows()).includes('pack:alpha'), false, 'not before Reload packs');
    await reloadPacks(page);
    assert.equal((await rows()).includes('pack:alpha'), true, 'and back after it');
    await click(page, `document.querySelector('[data-pack-row^="pack:alpha@"]')`);
    await viewport(page, 180, 'light', 450);
    await run('install', { name: '180x450-light', width: 180, height: 450, theme: 'light', scale: 1 },
      { name: '768x900-dark', width: 768, height: 900, theme: 'dark', scale: 1 });
    assert.equal(cmdStatus({ root: fixture.root }).result.installed.alpha.files.length, 3);
    assert.deepEqual(network.filter(item => item.path === '/api/packs/action').map(item => item.body.op),
      ['preview', 'apply', 'preview', 'apply', 'preview', 'apply'], 'one preview and one apply per action, and nothing else');
    assert.deepEqual([fixture.sends.length, fixture.provider.read().requests.length], [0, 0], 'no chat message and no Needs you request');
  });
});

test('096 T006 with the production provider, a nested packs_path is the folder both built-ins read and name in Sources, and the install dialog installs from it', {
  timeout: 240_000,
  concurrency: false,
}, async context => {
  if (!browserReady(context)) return;
  await withPackJourney(context, 'install', { name: '096-nested' }, async ({ fixture, page, output, network }) => {
    // The catalog moves to a nested folder, which the manifest selects; its upstream is the workspace itself, read in place.
    const nested = path.join(fixture.root, 'resources', 'capabilities');
    fs.mkdirSync(path.dirname(nested), { recursive: true });
    fs.renameSync(fixture.library, nested);
    write(fixture.root, '.dude/metadata/bundle-manifest.md', `# Bundle Manifest\n\n\`\`\`json\n${JSON.stringify({ source_repo: fixture.root,
      source_ref: 'main', installed_ref: 'main', packs_path: 'resources/capabilities' }, null, 2)}\n\`\`\`\n`);
    const sources = () => evaluate(page, `[...document.querySelectorAll('[data-source-row]')].map(row =>
      [...row.querySelectorAll('[role="gridcell"]')].slice(0, 3).map(cell => cell.innerText.replace(/\\s+/g, ' ').trim()))`);
    await clickRailTab(page, 'packs');
    await until(() => evaluate(page, `document.querySelector('[aria-label="Reload packs"]')?.getAttribute('aria-busy') === 'false'`), 'quiescent Packs');
    await click(page, `document.querySelector('[data-pack-context="sources"]')`);
    await reloadPacks(page);
    assert.deepEqual(await sources(), [['Local library Local folder', 'resources/capabilities', 'Read - 1 pack'],
      ['Bundle upstream GitHub', `${fixture.root} Ref main`, 'Read - 1 pack']]);
    await click(page, `document.querySelector('[data-source-row]')`);
    assert.equal(await evaluate(page, `document.querySelector('[data-source-description]').innerText.replace(/\\s+/g, ' ').trim()`),
      'The folder resources/capabilities in this development bundle. It is derived from this installation each time, so it cannot be edited here.');
    await audit(page, output, '096-sources-nested-1440-light');
    await press(page, 'Escape');

    await click(page, `document.querySelector('[data-pack-context="available"]')`);
    await click(page, `document.querySelector('[data-pack-row^="pack:alpha@"]')`);
    const phase = value => until(() => evaluate(page, `document.querySelector('[data-pack-action-dialog]')
      ?.getAttribute('data-pack-action-phase') === ${JSON.stringify(value)}`), `the pack action ${value} state`);
    await click(page, `document.querySelector('[data-pack-operation="install"]')`);
    await phase('ready');
    await click(page, `document.querySelector('[data-pack-action-primary]')`);
    await phase('success');
    assert.deepEqual(cmdStatus({ root: fixture.root }).result.installed.alpha.source, { type: 'local', location: fs.realpathSync(nested) },
      'installed from the nested folder, and recorded unmarked, as a built-in');
    assert.deepEqual(network.filter(item => item.path === '/api/packs/action').map(item => item.body.op), ['preview', 'apply']);
    assert.deepEqual([fixture.sends.length, fixture.provider.read().requests.length], [0, 0], 'no chat message and no Needs you request');
  });
});

test('T011 browser: published blank capture, ordinary-chat refresh, local state, root identity, and responsive shell', {
  timeout: 240_000,
  concurrency: false,
}, async (context) => {
  if (!browserReady(context)) return;
  const output = evidence(context, 't011-blank');
  const board = installEmptyBoard();
  const owned = [];
  let browserState;
  let movedRoot = null;
  const runtimeErrors = [];
  const network = [];
  try {
    browserState = await startBrowser();
    const { page } = browserState;
    page.on('Runtime.exceptionThrown', (event) => runtimeErrors.push(event));
    page.on('Network.requestWillBeSent', (event) => {
      network.push({ method: event.request.method, url: event.request.url });
    });

    const blankRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t011-blank-'));
    const blank = await createFixture(blankRoot);
    owned.push(blank);

    // Arrange + Act: the production page starts from a genuinely empty root.
    await navigate(page, blank, 1440, 'light');

    // Assert the approved 089 three-pane rail shell (7 rail tabs + pinned Settings).
    assert.deepEqual(await evaluate(page, `[...document.querySelectorAll('nav[aria-label="Canvas"] [role=tab]')].map((node) => node.innerText.trim().split(/\\s+/)[0])`),
      ['Workbench', 'Inbox', 'New', 'Specialists', 'Skills', 'Packs', 'Memory']);
    assert.equal(await evaluate(page, `document.querySelectorAll('nav[aria-label="Canvas"] [role=tab]').length`), 7);
    assert.equal(await evaluate(page, `Boolean(document.querySelector('#dude-tab-settings'))`), true);
    assert.equal(await evaluate(page, `document.body.innerText.includes('Details')
      || document.body.innerText.includes('Browse features')`), false);
    await visible(page, 'No work yet in this repository');
    assert.equal(blank.instance.eventClients.size, 1, 'StrictMode leaves exactly one live EventSource');
    const blankEventSources = blank.instance.eventClients.size;

    for (const theme of ['light', 'dark']) {
      for (const width of [360, 768, 1440]) {
        await viewport(page, width, /** @type {'light'|'dark'} */ (theme));
        await audit(page, output, `blank-overview-${width}-${theme}`);
      }
    }

    await viewport(page, 360, 'light');
    await clickRailTab(page, 'new');
    const limit = blank.provider.read().limits.textBytes;
    const oversized = 'é'.repeat(limit);
    await fill(page, field('Describe the work'), oversized);
    await click(page, button('Save for later'));
    await visible(page, '-byte limit');
    assert.equal(blank.provider.read().captures.length, 0,
      'client byte validation refuses before receipt preparation');
    assert.equal(await evaluate(page, `${field('Describe the work')}.value`), oversized);

    const literal = '  A new\u00a0idea\n\nKeep this *literal* wording.  ';
    await fill(page, field('Describe the work'), literal);
    await click(page, button('Cancel'));
    await visible(page, 'No work yet in this repository');
    assert.equal(await evaluate(page, `document.querySelector('header h1')?.textContent.trim()`), 'Workbench');
    await clickRailTab(page, 'new');
    assert.equal(await evaluate(page, `${field('Describe the work')}.value`), literal,
      'Cancel is local navigation and retains the in-tab draft');

    for (const theme of ['light', 'dark']) {
      for (const width of [360, 768, 1440]) {
        await viewport(page, width, /** @type {'light'|'dark'} */ (theme));
        assert.equal(await evaluate(page, `${field('Describe the work')}.value`), literal);
        await audit(page, output, `new-idea-${width}-${theme}`);
      }
    }
    await viewport(page, 360, 'light');
    await click(page, button('Save for later'));
    await until(() => blank.sends.length === 1, 'one same-session capture send');
    await visible(page, 'Sent to Dude');
    const captured = blank.provider.read().captures.find((item) => item.intent === literal);
    assert.ok(captured);
    assert.equal(captured.continuation, 'capture_only');
    assert.equal(captured.saved, false, 'transport delivery is not optimistic Saved state');
    const canonical = createIdea(blank.root, 1, 'literal-capture');
    const canonicalSource = {
      kind: 'file',
      path: canonical.ideaPath,
      revision: hash(fs.readFileSync(path.join(blank.root, ...canonical.ideaPath.split('/')))),
    };
    await acknowledge(blank, captured.receipt, 'applied', canonicalSource);
    await visible(page, canonical.ideaPath);
    await clickRailTab(page, 'overview');
    await visible(page, 'literal capture');

    // Ordinary chat publication has no waiter and no manual Refresh. Preserve
    // finder query and an unrelated local draft while the work index rereads.
    const filterInput = `document.querySelector('input[aria-label="Filter work by number or title"]')`;
    await fill(page, filterInput, 'ordinary');
    await visible(page, 'No work matches.');
    await clickRailTab(page, 'new');
    await click(page, button('Describe more work'));
    const unsent = '  Unsent\u00a0draft\n\nmust survive publication.  ';
    await fill(page, field('Describe the work'), unsent);
    createIdea(blank.root, 2, 'ordinary-chat-publication');
    const workReadsBefore = network.filter(({ url }) => url.endsWith('/api/work-index')).length;
    blank.provider.onEvent({
      id: randomUUID(),
      type: 'session.idle',
      data: { aborted: false },
    });
    await until(
      () => network.filter(({ url }) => url.endsWith('/api/work-index')).length > workReadsBefore,
      'workspace SSE work-index reread',
    );
    assert.equal(await evaluate(page, `${field('Describe the work')}.value`), unsent);
    await clickRailTab(page, 'overview');
    assert.equal(await evaluate(page, `${filterInput}.value`), 'ordinary');
    await visible(page, 'ordinary chat publication');

    // Explicit New work preparation must lose atomically if a waiter arrives
    // at the actual HTTP boundary.
    await clickRailTab(page, 'new');
    const brainstorm = '  Continue brainstorming\u00a0this.\n\nKeep bytes.  ';
    await fill(page, field('Describe the work'), brainstorm);
    blank.provider.onEvent({ id: randomUUID(), type: 'session.idle', data: { aborted: false } });
    let paused = null;
    page.on('Fetch.requestPaused', (event) => {
      if (event.request.url.endsWith('/api/new-work/submit')) paused = event;
    });
    await page.send('Fetch.enable', {
      patterns: [{ urlPattern: '*/api/new-work/submit', requestStage: 'Request' }],
    });
    const capturesBeforeRace = blank.provider.read().captures.length;
    await click(page, button('Brainstorm with Dude'));
    await until(() => paused, 'paused New work submit request');
    const racingRequest = requestFor(blank, 'fact', { input: { kind: 'text' } });
    racingRequest.prompt = 'Waiter admitted during New work preparation';
    const racing = await publish(blank, racingRequest);
    await page.send('Fetch.continueRequest', { requestId: paused.requestId });
    await page.send('Fetch.disable');
    await visible(page, 'Finish the request waiting in Inbox');
    assert.equal(blank.provider.read().captures.length, capturesBeforeRace,
      'the raced New work submission leaves no unused receipt');
    assert.equal(await evaluate(page, `${field('Describe the work')}.value`), brainstorm);
    racing.controller.abort();
    const racedResult = JSON.parse((await racing.result).textResultForLlm);
    assert.equal(racedResult.status, 'cancelled');

    blank.provider.onEvent({ id: randomUUID(), type: 'session.idle', data: { aborted: false } });
    await click(page, button('Brainstorm with Dude'));
    await until(() => blank.sends.length === 2, 'one later explicit brainstorm send');
    const brainstormCapture = blank.provider.read().captures.find((item) => item.intent === brainstorm);
    assert.equal(brainstormCapture.continuation, 'brainstorm');
    assert.equal(blank.sends.length, 2, 'failed preparation was never replayed');

    // Missing coverage is not a root replacement. Once a different inode is
    // proven, presentation resets rather than carrying the old workspace.
    const transientRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t011-root-'));
    const transient = await createFixture(transientRoot);
    owned.push(transient);
    await navigate(page, transient, 768, 'light');
    await clickRailTab(page, 'new');
    const rootDraft = 'Keep this draft while the root is temporarily missing.';
    await fill(page, field('Describe the work'), rootDraft);
    movedRoot = `${transient.root}-original`;
    fs.renameSync(transient.root, movedRoot);
    await click(page, `document.querySelector('[aria-label="Refresh"]')`);
    await visible(page, 'Canvas is not connected to your Dude session');
    assert.equal(await evaluate(page, `${field('Describe the work')}.value`), rootDraft);
    fs.mkdirSync(transient.root);
    await click(page, `document.querySelector('[aria-label="Refresh"]')`);
    await until(() => evaluate(page, `document.querySelector('header h1')?.textContent === 'Workbench'`), 'replacement root reset');
    await clickRailTab(page, 'new');
    assert.equal(await evaluate(page, `${field('Describe the work')}.value`), '');

    assert.deepEqual(runtimeErrors, [], 'the published app raised no browser runtime exception');
    const foreign = network.filter(({ url }) => {
      const parsed = new URL(url);
      return parsed.protocol.startsWith('http') && !owned.some((fixture) => parsed.origin === new URL(fixture.instance.url).origin);
    });
    assert.deepEqual(foreign, [], 'the UI made no third-party network request');
    output.results.push({
      case: 'blank-capture-publication-root',
      pass: true,
      browser: browserState.version.Browser,
      activeEventSourcesWhileMounted: blankEventSources,
      networkRequests: network.length,
    });
  } finally {
    for (const fixture of owned.reverse()) {
      await fixture.close({ removeRoot: fs.existsSync(fixture.root) });
    }
    if (movedRoot) fs.rmSync(movedRoot, { recursive: true, force: true });
    if (browserState) {
      await cleanupBrowserDriver(browserState);
    }
    await board.close();
  }
});

test('T002 production shell: one numbered finder, selected-only Overview, Clear, races, and rail modes', {
  timeout: 300_000,
  concurrency: false,
}, async (context) => {
  if (!browserReady(context)) return;
  const output = evidence(context, 't002-shell-finder');
  const board = installEmptyBoard();
  let browserState;
  let fixture;
  let publication;
  const runtimeErrors = [];
  const network = [];
  const observations = {};
  context.after(() => writeEvidenceJson(output, 't002-transport', { ...observations, network }));
  try {
    // Arrange: 62 admitted records include exactly 50 feature packages. Five
    // completed features and one resolved idea make the initial Open count 56.
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t002-shell-'));
    const records = [];
    for (let number = 1; number <= 62; number += 1) {
      const id = String(number).padStart(3, '0');
      const slug = number === 1 ? 'zulu-record-001'
        : number === 2 ? 'alpha-record-002'
          : `record-${id}`;
      const status = number <= 50 ? 'defined' : number === 62 ? 'resolved' : 'draft';
      const tasks = number <= 50 && number % 10 === 0
        ? `# Tasks\n\n- [x] T001@${id}aaaaa Completed instruction for ${slug}.\n`
        : null;
      records.push(createIdea(root, number, slug, status, tasks));
    }
    assert.equal(fs.readdirSync(path.join(root, '.dude', 'specs')).length, 50);
    fixture = await createFixture(root);
    const request = requestFor(fixture, 'fact', { input: { kind: 'text' } });
    request.prompt = 'Retain this request draft across work lookup changes';
    publication = await publish(fixture, request);
    browserState = await startBrowser();
    const { page } = browserState;
    page.on('Runtime.exceptionThrown', event => runtimeErrors.push(event));
    page.on('Network.requestWillBeSent', event => {
      if (!event.request.url.startsWith(fixture.instance.url)) return;
      network.push({
        requestId: event.requestId,
        method: event.request.method,
        path: new URL(event.request.url).pathname,
        body: event.request.postData ?? null,
      });
    });
    page.on('Network.loadingFailed', event => {
      observations.transportFailures ??= [];
      observations.transportFailures.push(event);
    });

    // Act: open the actual committed bundle through the production server.
    await navigate(page, fixture, 1440, 'light');

    // Assert: 089 Workbench starts on Open/unselected with one filter input,
    // one Scope segmented control, and capture chronology within each stage group.
    const filterInput = `document.querySelector('input[aria-label="Filter work by number or title"]')`;
    const activeScope = () => evaluate(page, `[...document.querySelectorAll('[aria-label="Scope"] button')].find(b => b.getAttribute('aria-pressed') === 'true')?.textContent.trim()`);
    const clearSelection = async () => {
      await click(page, `document.querySelector('header [aria-label^="Find work"]')`);
      await click(page, button('Clear selection'));
    };
    await until(() => evaluate(page, `document.querySelectorAll('[data-work-path]').length === 56`), '56 open records visible');
    assert.equal(await evaluate(page, `document.querySelector('nav[aria-label="Canvas"] [role=tab][aria-selected=true]')?.innerText.trim().split(/\\s+/)[0]`), 'Workbench');
    assert.equal(await activeScope(), 'Open');
    assert.equal(await evaluate(page, `document.querySelectorAll('input[aria-label="Filter work by number or title"]').length`), 1);
    const initialPaths = await evaluate(page, `[...document.querySelectorAll('[data-work-path]')]
      .map(node => node.getAttribute('data-work-path'))`);
    assert.equal(initialPaths.length, 56);
    assert.deepEqual(initialPaths.slice(0, 3), [
      '.dude/ideas/001-zulu-record-001.md',
      '.dude/ideas/002-alpha-record-002.md',
      '.dude/ideas/003-record-003.md',
    ], 'capture chronology wins even when titles would sort alphabetically');
    assert.equal(initialPaths.includes('.dude/ideas/010-record-010.md'), false);
    assert.equal(await evaluate(page, `document.querySelectorAll('[aria-current=true][data-work-path]').length`), 0);

    // Arrange retained local state that Clear must not own.
    await clickRailTab(page, 'new');
    const ideaDraft = '  New work text survives Clear.\n\nExact bytes.  ';
    await fill(page, field('Describe the work'), ideaDraft);
    await clickRailTab(page, 'needs');
    await click(page, `[...document.querySelectorAll('button')].find(node =>
      node.innerText.includes(${JSON.stringify(request.prompt)}) && node.getClientRects().length)`);
    const requestDraft = '  Request draft survives Clear.\n\nExact bytes.  ';
    await fill(page, `document.querySelector('textarea[aria-label="Write your answer"]')`, requestDraft);
    await clickRailTab(page, 'overview');

    // Act: set a narrowed, queried, scrolled lookup, then navigate without committing it.
    await fill(page, filterInput, 'record');
    await evaluate(page, `document.querySelector('#dude-panel-overview').scrollTop = 560`);
    const retainedLookup = await until(() => evaluate(page, `(() => {
      const list = document.querySelector('#dude-panel-overview');
      return list?.scrollTop > 0 ? { scrollTop: list.scrollTop } : null;
    })()`), 'scrolled unselected workbench');
    await clickRailTab(page, 'needs');
    await clickRailTab(page, 'overview');
    assert.equal(await evaluate(page, `${filterInput}.value`), 'record');
    assert.equal(await activeScope(), 'Open');
    assert.equal(await evaluate(page, `document.querySelector('#dude-panel-overview').scrollTop`), retainedLookup.scrollTop);

    // Act: All exposes the complete 62-record inventory; filtering by 062 isolates 062.
    await fill(page, filterInput, '');
    await choose(page, 'Show', 'All');
    await until(() => evaluate(page, `document.querySelectorAll('[data-work-path]').length === 62`), 'all 62 records visible');
    const terminalRow = await evaluate(page, `(() => {
      const row = document.querySelector('[data-work-path=".dude/ideas/062-record-062.md"]');
      return {
        path: row?.getAttribute('data-work-path'),
        text: row?.innerText.replace(/\\s+/g, ' ').trim(),
        currentRows: document.querySelectorAll('[aria-current=true][data-work-path]').length,
      };
    })()`);
    assert.equal(terminalRow.path, '.dude/ideas/062-record-062.md');
    assert.match(terminalRow.text, /062.*record 062.*Closed/);
    assert.equal(terminalRow.currentRows, 0);
    await fill(page, filterInput, '062');
    await until(() => evaluate(page, `document.querySelectorAll('[data-work-path]').length === 1`), '1 filtered record');
    assert.deepEqual(await evaluate(page, `[...document.querySelectorAll('[data-work-path]')]
      .map(node => node.getAttribute('data-work-path'))`), ['.dude/ideas/062-record-062.md']);

    // Commit row 031 via keyboard Enter from Workbench.
    await fill(page, filterInput, 'record');
    await choose(page, 'Show', 'Open');
    await evaluate(page, `document.querySelector('[data-work-path=".dude/ideas/031-record-031.md"]').focus()`);
    const targetReadsBefore = network.filter(entry => entry.path === '/api/refresh'
      && JSON.parse(entry.body || '{}').target === '.dude/ideas/031-record-031.md').length;
    await press(page, 'Enter');
    await until(() => evaluate(page, `document.querySelector('#dude-panel-context h1')?.textContent.includes('031')`), '031 FeatureView loaded');
    await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Tasks'))`);
    await visible(page, 'Current instruction for record-031');
    assert.equal(network.filter(entry => entry.path === '/api/refresh'
      && JSON.parse(entry.body || '{}').target === '.dude/ideas/031-record-031.md').length,
    targetReadsBefore + 1, 'one activation starts one selected-target read');
    assert.equal(await evaluate(page, `document.querySelector('header [aria-label^="Find work"]')?.getAttribute('aria-label')?.includes('031')`), true);
    for (const destination of ['needs', 'new']) {
      await clickRailTab(page, destination);
      assert.equal(await evaluate(page, `document.querySelector('header [aria-label^="Find work"]')?.getAttribute('aria-label')?.includes('031')`), true,
        `Find work retains selected work 031 while ${destination} owns its own scope`);
    }

    // Workbench retains aria-current="true" on selected 031 and lets you reopen it without a duplicate read.
    await clickRailTab(page, 'overview');
    const selectedOverview = await evaluate(page, `(() => {
      const current = [...document.querySelectorAll('[aria-current=true][data-work-path]')];
      return {
        paths: current.map(node => node.getAttribute('data-work-path')),
        text: current[0]?.innerText.replace(/\\s+/g, ' ').trim() || '',
      };
    })()`);
    assert.deepEqual(selectedOverview.paths, ['.dude/ideas/031-record-031.md']);
    assert.match(selectedOverview.text, /031.*record 031.*In progress/);
    await audit(page, output, 't002-selected-overview-1440-light');
    await viewport(page, 1440, 'dark');
    await audit(page, output, 't002-selected-overview-1440-dark');
    await viewport(page, 1440, 'light');
    const targetReadsBeforeReopen = network.filter(entry => entry.path === '/api/refresh'
      && JSON.parse(entry.body || '{}').target === '.dude/ideas/031-record-031.md').length;
    await click(page, `document.querySelector('[data-work-path=".dude/ideas/031-record-031.md"]')`);
    await visible(page, 'Current instruction for record-031');
    assert.equal(network.filter(entry => entry.path === '/api/refresh'
      && JSON.parse(entry.body || '{}').target === '.dude/ideas/031-record-031.md').length,
    targetReadsBeforeReopen, 'reopening the same selected row does not create another selected object read');

    // Act + Assert: Clear selection resets lookup state, focuses filter search, and preserves Inbox/New work drafts.
    await clearSelection();
    assert.equal(await evaluate(page, `${filterInput}.value`), '');
    assert.equal(await activeScope(), 'All');
    assert.equal(await evaluate(page, `document.querySelector('#dude-panel-overview').scrollTop`), 0);
    assert.equal(await evaluate(page, `document.activeElement === ${filterInput}`), true);
    await clickRailTab(page, 'needs');
    assert.equal(await evaluate(page, `document.querySelector('textarea[aria-label="Write your answer"]')?.value`), requestDraft);
    assert.equal(fixture.provider.read().requests.find(entry =>
      entry.request.requestRef === request.requestRef).phase, 'pending');
    await clickRailTab(page, 'new');
    assert.equal(await evaluate(page, `${field('Describe the work')}.value`), ideaDraft);
    await clickRailTab(page, 'overview');

    // Act: hold A's selected projection, Clear, select B, then release A.
    await fill(page, filterInput, '033');
    let heldA = null;
    page.on('Fetch.requestPaused', event => {
      if (event.request.url.endsWith('/api/refresh')) heldA = event;
    });
    await page.send('Fetch.enable', {
      patterns: [{ urlPattern: '*/api/refresh', requestStage: 'Response' }],
    });
    await click(page, `document.querySelector('[data-work-path=".dude/ideas/033-record-033.md"]')`);
    await until(() => heldA, 'held selected A projection');
    await clearSelection();
    await fill(page, filterInput, '034');
    await click(page, `document.querySelector('[data-work-path=".dude/ideas/034-record-034.md"]')`);
    const selected034 = await until(() => evaluate(page, `(() => {
      const heading = document.querySelector('#dude-panel-context h1');
      if (heading?.textContent.replace(/\\s+/g, ' ').trim() !== '034 record 034') return null;
      return {
        accessibleTextIdentity: heading.textContent.replace(/\\s+/g, ' ').trim(),
        renderedText: heading.innerText,
      };
    })()`), '034 selected heading identity');
    assert.equal(selected034.accessibleTextIdentity, '034 record 034');
    assert.equal(await evaluate(page, `document.body.innerText.includes('Current instruction for record-033')`), false);
    await page.send('Fetch.continueRequest', { requestId: heldA.requestId });
    await page.send('Fetch.disable');
    await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Tasks'))`);
    await visible(page, 'Current instruction for record-034');
    assert.equal(await evaluate(page, `document.body.innerText.includes('Current instruction for record-033')`), false);

    // Act: malformed selected work withholds tasks but retains committed identity 034.
    const malformedTasks = path.join(root, '.dude', 'specs', '034-record-034', 'tasks.md');
    fs.writeFileSync(malformedTasks, '# Tasks\n\n- [?] T001@034aaaaa Invalid state.\n');
    fixture.provider.onEvent({ id: randomUUID(), type: 'session.idle', data: { aborted: false } });
    await until(() => evaluate(page, `document.querySelectorAll('[data-task-key]').length === 0`), 'malformed tasks withheld');
    assert.equal(await evaluate(page, `document.querySelector('#dude-panel-context h1')?.textContent.replace(/\\s+/g, ' ').trim()`), '034 record 034');
    fs.writeFileSync(malformedTasks, '# Tasks\n\n- [~] T001@034aaaaa Current instruction for record-034.\n');
    fixture.provider.onEvent({ id: randomUUID(), type: 'session.idle', data: { aborted: false } });
    await visible(page, 'Current instruction for record-034');

    // Act: Clear's refresh may still be in flight when 035 is selected; fail only 035's response.
    const heldRefreshes = [];
    page.on('Fetch.requestPaused', event => {
      if (event.request.url.endsWith('/api/refresh')) heldRefreshes.push(event);
    });
    await page.send('Fetch.enable', {
      patterns: [{ urlPattern: '*/api/refresh', requestStage: 'Response' }],
    });
    await clearSelection();
    const heldClear = await until(() => heldRefreshes.find(event =>
      JSON.parse(event.request.postData).target === undefined),
    'held Clear response before selected-target failure');
    await fill(page, filterInput, '035');
    await click(page, `document.querySelector('[data-work-path=".dude/ideas/035-record-035.md"]')`);
    await page.send('Fetch.continueRequest', { requestId: heldClear.requestId });
    const failedTarget = await until(() => heldRefreshes.find(event =>
      JSON.parse(event.request.postData).target === records[34].ideaPath),
    'exact selected target response to fail');
    assert.notEqual(failedTarget.networkId, heldClear.networkId);
    observations.failureControl = {
      heldClear: { networkId:heldClear.networkId, body:heldClear.request.postData },
      failedTarget: { networkId:failedTarget.networkId, body:failedTarget.request.postData },
    };
    assert.deepEqual(JSON.parse(failedTarget.request.postData), { target: '.dude/ideas/035-record-035.md' },
      'the transport fault must reach the newly selected target, not an earlier queued read');
    await page.send('Fetch.failRequest', { requestId: failedTarget.requestId, errorReason: 'ConnectionReset' });
    await page.send('Fetch.disable');
    await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Tasks'))`);
    await until(() => evaluate(page, `document.querySelectorAll('[data-task-key]').length === 0`), 'failed target withholds tasks');
    assert.equal(await evaluate(page, `document.querySelector('#dude-panel-context h1')?.textContent.replace(/\\s+/g, ' ').trim()`), '035 record 035');
    assert.equal(await evaluate(page, `document.body.innerText.includes('Current instruction for record-034')`), false);
    await click(page, `document.querySelector('[aria-label="Refresh"]')`);
    await visible(page, 'Current instruction for record-035');

    // Act: remove selected source 038 and add a same-title record 099 elsewhere.
    await clearSelection();
    await fill(page, filterInput, '038');
    await click(page, `document.querySelector('[data-work-path=".dude/ideas/038-record-038.md"]')`);
    await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Tasks'))`);
    await visible(page, 'Current instruction for record-038');
    fs.rmSync(path.join(root, '.dude', 'ideas', '038-record-038.md'));
    fs.rmSync(path.join(root, '.dude', 'specs', '038-record-038'), { recursive: true });
    createIdea(root, 99, 'record-038', 'defined');
    fixture.provider.onEvent({ id: randomUUID(), type: 'session.idle', data: { aborted: false } });
    await visible(page, 'The selected source is unavailable');
    assert.equal(await evaluate(page, `document.querySelector('#dude-panel-context h1')?.textContent.replace(/\\s+/g, ' ').trim()`), '038 record 038');
    assert.equal(await evaluate(page, `document.body.innerText.includes('.dude/ideas/038-record-038.md')`), true);
    assert.equal(await evaluate(page, `document.body.innerText.includes('.dude/ideas/099-record-038.md')`), false);
    await clearSelection();
    await until(() => evaluate(page, `document.querySelectorAll('[data-work-path]').length === 62`), '62 records after clear');

    // Assert 089 docked 224px desktop rail at >=1080px and single modal drawer below 1080px.
    const tabs = await evaluate(page, `[...document.querySelectorAll('nav[aria-label="Canvas"] [role=tab]')].map(node => ({
      text: node.innerText.trim().split(/\\s+/)[0], current: node.getAttribute('aria-selected')
    }))`);
    assert.deepEqual(tabs.map(({ text }) => text), ['Workbench', 'Inbox', 'New', 'Specialists', 'Skills', 'Packs', 'Memory']);
    assert.equal(await evaluate(page, `Boolean(document.querySelector('#dude-tab-settings'))`), true);
    assert.equal(tabs.filter(({ current }) => current === 'true').length, 1);
    assert.equal(Math.round(await evaluate(page, `document.querySelector('nav[aria-label="Canvas"]').parentElement.getBoundingClientRect().width`)), 224);
    assert.equal(await evaluate(page, `document.querySelectorAll('[role="dialog"]').length`), 0);
    await audit(page, output, 't002-navigation-expanded-1440-light');
    await evaluate(page, `document.querySelector('#dude-tab-settings').focus()`);
    await pressNavigationKey(page, 'Tab');
    assert.equal(await evaluate(page, `document.querySelector('nav[aria-label="Canvas"]').contains(document.activeElement)`), false,
      'desktop rail does not trap normal Tab navigation');

    // Narrow (<1080px): rail becomes a modal Navigation dialog, Escape restores focus.
    await viewport(page, 719, 'light');
    await until(() => evaluate(page, `!document.querySelector('nav[aria-label="Canvas"]')`),
      'narrow rail collapses to modal drawer');
    await click(page, `document.querySelector('[aria-label="Open navigation"]')`);
    await until(() => evaluate(page, `Boolean(document.querySelector('[role="dialog"][aria-label="Navigation"]'))`),
      'narrow navigation dialog');
    await audit(page, output, 't002-navigation-overlay-719-light');
    await press(page, 'Escape');
    await until(() => evaluate(page, `!document.querySelector('[role="dialog"][aria-label="Navigation"]')`), 'Escape closes navigation');
    assert.equal(await evaluate(page, `document.activeElement?.getAttribute('aria-label')`), 'Open navigation');
    await clickRailTab(page, 'needs');
    await visible(page, request.prompt);
    assert.equal(await evaluate(page, `document.querySelectorAll('[role="dialog"]').length`), 0);
    await clickRailTab(page, 'overview');

    // Fresh rendered screenshots, AX trees, geometry, and computed contrast
    // across themes and supported widths.
    const visualMatrix = [];
    for (const theme of /** @type {const} */ (['light', 'dark'])) {
      for (const width of [360, 768, 1440, 1920]) {
        await viewport(page, width, theme);
        await audit(page, output, `t002-overview-${width}-${theme}`);
        visualMatrix.push({ width, theme });
      }
    }
    await viewport(page, 720, 'light', 900, 2);
    assert.equal(await evaluate(page, `devicePixelRatio`), 2);
    await audit(page, output, 't002-overview-720-dpr2-light');
    await viewport(page, 720, 'dark', 900, 2);
    await page.send('Emulation.setEmulatedMedia', {
      features: [
        { name: 'prefers-color-scheme', value: 'dark' },
        { name: 'prefers-reduced-motion', value: 'reduce' },
      ],
    });
    await audit(page, output, 't002-overview-720-dpr2-reduced-motion-dark');

    const approvedPath = path.join(
      ROOT,
      '.dude/specs/062-dude-canvas-workspace-integration/design/workspace-integration.html',
    );
    const approvedSha256 = sha256(fs.readFileSync(approvedPath));
    assert.equal(approvedSha256, '1508fe1efaf6a5228784dee8c140a569927bf27eb1dfc9244679b6ae80ec2962');
    assert.deepEqual(runtimeErrors, []);
    assert.equal(fixture.instance.eventClients.size, 1);
    assert.deepEqual(
      [...new Set(network.map(({ path: pathname }) => pathname)
        .filter(pathname => /task-(?:write|mutate)|workflow/i.test(pathname)))],
      [],
      'the T002 journey invokes no task-mutation route',
    );
    Object.assign(observations, {
      records: 62,
      packages: 50,
      initialOpen: 56,
      retainedLookup,
      terminalRow,
      selectedOverview,
      localState: { requestDraftRetained: true, ideaDraftRetained: true },
      races: { lateARejectedForB: true, failedTargetRetainedIdentity: true },
      unavailable: { retained: records[37].ideaPath, replacement: '.dude/ideas/099-record-038.md' },
      rail: { dockedWidth: 224, narrowModalBelow: 1080 },
      visualMatrix,
      scale: { devicePixelRatio: 2, nativeZoomClaimed: false, reducedMotion: true },
      approvedDesign: { path: path.relative(ROOT, approvedPath), sha256: approvedSha256 },
      browser: browserState.version.Browser,
      networkRequests: network.length,
    });
    output.results.push({ case: 't002-production-shell-finder', pass: true, ...observations });
  } finally {
    publication?.controller.abort();
    if (publication) await publication.result.catch(() => {});
    if (browserState) await browserState.page.send('Fetch.disable').catch(() => {});
    if (fixture) await fixture.close();
    if (browserState) await cleanupBrowserDriver(browserState);
    await board.close();
  }
});

test('T003 production Now: source-backed task detail, freshness guards, responsive focus, and retained local work', {
  timeout: 420_000,
  concurrency: false,
}, async (context) => {
  if (!browserReady(context)) return;
  const output = evidence(context, 't003-task-inspection');
  const board = installEmptyBoard();
  let browserState;
  let fixture;
  let factPublication;
  let reviewPublication;
  let movedRoot = null;
  const runtimeErrors = [];
  const network = [];
  const observations = {};
  const activeKey = 'T002@b062d2e5';
  const allKeys = [
    'T001@a062c1d4',
    activeKey,
    'T003@c062e3f6',
    'T004@d062f4a7',
    'T005@e062a5b8',
  ];
  const title = 'Dude Canvas Workspace Integration — Long Literal Source Title';
  const activeUnit = marker => [
    `- [~] ${activeKey} Apply the approved shell and finder`,
    '    deps: T001@a062c1d4',
    '',
    `Literal current body ${marker} keeps CRLF, Unicode café — 東京, and every blank paragraph.`,
    '',
    '<script>globalThis.__t003SourceExecuted = true</script>',
    '',
    '```js',
    'const literal = "<button>Run</button>";',
    '- [ ] T999@fenced99 Fenced task lookalike',
    '```',
    '',
    '<!--',
    '## Hidden source heading',
    '- [!] T998@hidden98 Comment-hidden task lookalike',
    '-->',
    '',
    'Acceptance:',
    '  - keep the complete unit as inert source text',
    '  - never infer a verification result from this wording',
    '',
    ...Array.from({ length: 34 }, (_unused, index) => (
      `Keyboard-scroll proof line ${String(index + 1).padStart(2, '0')} — ${'source '.repeat(9).trim()}`
    )),
    '',
  ].join('\r\n');
  const tasksSource = (marker, includeActive = true) => [
    '# Tasks\r\n\r\n',
    '## Phase 1: Establish The Integrated Design\r\n',
    '- [x] T001@a062c1d4 Establish the approved integrated design\r\n\r\n',
    'Recorded completion text is not a verification verdict.\r\n\r\n',
    ...(includeActive ? [
      '## Phase 2: Find And Select Work\r\n',
      activeUnit(marker),
    ] : []),
    '## Phase 3: Restore Selected-Feature Now Orientation\r\n',
    '- [!] T003@c062e3f6 Restore selected-feature Now orientation\r\n',
    `    deps: ${includeActive ? 'T002@b062d2e5' : 'T001@a062c1d4'}\r\n`,
    '    blocked-by: external-dependency: waiting for the isolated fixture\r\n\r\n',
    'Blocked source detail remains separate from dependency readiness.\r\n\r\n',
    '## Phase 4: Complete The Context-Preserving Interaction Loop\r\n',
    '- [ ] T004@d062f4a7 Complete the context-preserving interaction loop\r\n',
    '    deps: T001@a062c1d4\r\n\r\n',
    'Ready by recorded dependencies does not grant Work admission.\r\n\r\n',
    '## Phase 5: Verify The Installed Walkthrough\r\n',
    '- [ ] T005@e062a5b8 Verify the installed walkthrough\r\n',
    '    deps: T003@c062e3f6\r\n\r\n',
    'Waiting remains distinct from an explicit blocker.\r\n',
  ].join('');
  try {
    // Arrange: retain the 62-record/50-package production-scale fixture while
    // making 061 and 062 the two exact feature identities exercised below.
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t003-now-'));
    let featureA;
    let featureB;
    for (let number = 1; number <= 62; number += 1) {
      if (number <= 48) {
        createIdea(root, number, `supporting-feature-${String(number).padStart(3, '0')}`, 'defined');
      } else if (number === 61) {
        featureB = createIdea(root, number, 'guard-feature-b', 'defined', [
          '# Tasks',
          '',
          '## Phase 1: Guard',
          '- [~] T001@bguard01 Guard feature B current task',
          '',
          'FEATURE-B-BODY must remain selected after delayed feature A data arrives.',
          '',
        ].join('\n'));
      } else if (number === 62) {
        featureA = createIdea(root, number, 'dude-canvas-workspace-integration', 'defined', tasksSource('SOURCE-A1'));
      } else {
        createIdea(root, number, `supporting-draft-${String(number).padStart(3, '0')}`);
      }
    }
    assert.ok(featureA?.specPath && featureB?.specPath);
    assert.equal(fs.readdirSync(path.join(root, '.dude', 'specs')).length, 50);
    const ideaPath = path.join(root, ...featureA.ideaPath.split('/'));
    const ideaBytes = fs.readFileSync(ideaPath, 'utf8')
      .replace('title: dude canvas workspace integration', `title: ${title}`)
      .concat('\n## Coordinator Log\n\n- 2026-09-16 UTC - Source-backed task inspection fixture was recorded.\n');
    fs.writeFileSync(ideaPath, ideaBytes);
    const preview = createPreview(root, /** @type {any} */ (featureA));
    fixture = await createFixture(root);
    const factRequest = requestFor(fixture, 'fact', { input: { kind: 'text' } });
    factRequest.prompt = 'T003 retained request draft';
    factPublication = await publish(fixture, factRequest);
    const reviewRequest = requestFor(fixture, 'preview', preview, featureA);
    reviewRequest.prompt = 'T003 retained Review frame and caret';
    reviewPublication = await publish(fixture, reviewRequest);

    // The same real endpoints establish the count/source precondition before
    // the browser journey; no DTO or projection renderer is substituted.
    const [indexResponse, projectionResponse] = await Promise.all([
      fetch(new URL('/api/work-index', fixture.instance.url)),
      fetch(new URL('/api/refresh', fixture.instance.url), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: featureA.ideaPath }),
      }),
    ]);
    assert.equal(indexResponse.status, 200);
    assert.equal(projectionResponse.status, 200);
    const endpointIndex = await indexResponse.json();
    const endpointProjection = (await projectionResponse.json()).projection;
    const endpointRow = endpointIndex.items.find(item => item.ideaPath === featureA.ideaPath);
    const endpointTaskSource = endpointRow.sources.find(source => source.path.endsWith('/tasks.md'));
    assert.deepEqual(endpointRow.taskCounts, {
      total: 5, open: 2, inProgress: 1, blocked: 1, done: 1,
    });
    assert.deepEqual(endpointProjection.tasks, endpointRow.taskCounts);
    assert.equal(endpointProjection.taskDetails.items.length, 5);
    assert.equal(endpointProjection.taskDetails.items.find(task => task.taskKey === activeKey).instruction.text,
      activeUnit('SOURCE-A1'));
    assert.equal(
      endpointProjection.taskDetails.items.find(task => task.taskKey === activeKey).source.contentIdentity,
      endpointTaskSource.contentIdentity,
      'selected detail and work-index counts bind the same current task bytes',
    );

    browserState = await startBrowser();
    const { page } = browserState;
    const finishedRequests = new Set();
    page.on('Runtime.exceptionThrown', event => runtimeErrors.push(event));
    page.on('Network.requestWillBeSent', event => {
      if (!event.request.url.startsWith(fixture.instance.url)) return;
      network.push({
        requestId: event.requestId,
        method: event.request.method,
        path: new URL(event.request.url).pathname,
        body: event.request.postData ?? null,
      });
    });
    page.on('Network.loadingFinished', event => finishedRequests.add(event.requestId));
    await navigate(page, fixture, 1440, 'light');

    // Arrange unrelated local request input before opening selected work.
    const filterInput = `document.querySelector('input[aria-label="Filter work by number or title"]')`;
    const clearSelection = async () => {
      await click(page, `document.querySelector('header [aria-label^="Find work"]')`);
      await click(page, button('Clear selection'));
    };
    const openTasksChecklist = async () => {
      await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Tasks'))`);
      await click(page, `[...document.querySelectorAll('[aria-label="Task view"] button')].find(node => node.textContent.trim() === 'Checklist')`);
    };
    await clickRailTab(page, 'needs');
    await click(page, `[...document.querySelectorAll('button')].find(node =>
      node.innerText.includes('T003 retained request draft') && node.getClientRects().length)`);
    const requestDraft = '  Request draft survives task inspection.\n\nLiteral bytes.  ';
    await fill(page, `document.querySelector('textarea[aria-label="Write your answer"]')`, requestDraft);
    await clickRailTab(page, 'overview');
    await fill(page, filterInput, '062');
    const targetReadsBefore = network.filter(entry => entry.path === '/api/refresh'
      && JSON.parse(entry.body || '{}').target === featureA.ideaPath).length;

    // Act: keyboard activation commits 062 once.
    await evaluate(page, `document.querySelector('[data-work-path="${featureA.ideaPath}"]').focus()`);
    await press(page, 'Enter');
    await until(async () => network.filter(entry => entry.path === '/api/refresh'
      && JSON.parse(entry.body || '{}').target === featureA.ideaPath
      && finishedRequests.has(entry.requestId)).length > targetReadsBefore
      && await evaluate(page, `document.querySelector('#dude-panel-context h1')?.textContent
      .replace(/\\s+/g, ' ').trim() === ${JSON.stringify(`062 ${title}`)}
      && !document.querySelector('#dude-panel-context [role="tabpanel"] [data-slot="spinner"]')
      && Boolean(document.querySelector('#dude-panel-context figcaption')?.textContent?.includes('Latest recorded event'))`),
    'T003 selected object heading and settled read');
    await openTasksChecklist();
    await until(() => evaluate(page, `document.querySelectorAll('[data-task-key]').length === 5`), 'all 5 tasks rendered');

    // Assert source-backed identity, all five actual 062 task keys, and default All filter.
    assert.equal(network.filter(entry => entry.path === '/api/refresh'
      && JSON.parse(entry.body || '{}').target === featureA.ideaPath).length,
    targetReadsBefore + 1, 'one selection activation starts one exact selected read');
    assert.deepEqual(await evaluate(page, `[...document.querySelectorAll('[data-task-key]')]
      .map(node => node.getAttribute('data-task-key'))`), allKeys);
    assert.equal(await evaluate(page, `[...document.querySelectorAll('[aria-label="Filter tasks by status"] button')].find(b => b.textContent.startsWith('All'))?.getAttribute('aria-pressed')`), 'true');
    const stateText = await evaluate(page, `Object.fromEntries([...document.querySelectorAll('[data-task-key]')]
      .map(node => [node.dataset.taskKey, node.innerText]))`);
    assert.match(stateText['T001@a062c1d4'], /Done/);
    assert.match(stateText[activeKey], /In progress/);
    assert.match(stateText['T003@c062e3f6'], /Blocked/);
    assert.match(stateText['T004@d062f4a7'], /Open/);
    assert.match(stateText['T005@e062a5b8'], /Open/);
    assert.equal(await evaluate(page, `globalThis.__t003SourceExecuted`), undefined);
    assert.equal(await evaluate(page, `[...document.scripts].some(node =>
      node.textContent.includes('__t003SourceExecuted'))`), false);
    assert.equal(await evaluate(page, `document.querySelectorAll('[data-task-key]').length`), 5,
      'fenced and comment-hidden syntax never becomes a sixth production row');

    // Mutate only a test-owned HTTP companion response. Null counts must not
    // become a false zero, while an actual source-identity disagreement with
    // equal counts must withhold both rows and body.
    let pausedIndex = null;
    page.on('Fetch.requestPaused', event => {
      if (new URL(event.request.url).pathname === '/api/work-index') pausedIndex = event;
    });
    const mutateNextIndex = async (label, mutate) => {
      pausedIndex = null;
      await page.send('Fetch.enable', {
        patterns: [{ urlPattern: '*/api/work-index', requestStage: 'Response' }],
      });
      await click(page, `document.querySelector('[aria-label="Refresh"]')`);
      const paused = await until(() => pausedIndex, `${label} work-index response`);
      try {
        const body = await page.send('Fetch.getResponseBody', { requestId: paused.requestId });
        const text = body.base64Encoded
          ? Buffer.from(body.body, 'base64').toString('utf8')
          : body.body;
        const value = JSON.parse(text);
        const row = value.items.find(item => item.ideaPath === featureA.ideaPath);
        const before = structuredClone(row);
        mutate(row);
        await page.send('Fetch.fulfillRequest', {
          requestId: paused.requestId,
          responseCode: paused.responseStatusCode,
          responseHeaders: (paused.responseHeaders || []).filter(header => (
            !['content-length', 'transfer-encoding'].includes(header.name.toLowerCase())
          )),
          body: Buffer.from(JSON.stringify(value)).toString('base64'),
        });
        return { before, after: structuredClone(row) };
      } finally {
        await page.send('Fetch.disable');
      }
    };
    const nullable = await mutateNextIndex('nullable-count', row => { row.taskCounts = null; });
    assert.deepEqual(nullable.before.taskCounts, endpointRow.taskCounts);
    assert.equal(nullable.after.taskCounts, null);
    assert.equal(await evaluate(page, `document.querySelectorAll('[data-task-key]').length`), 5,
      'a correctly nullable index count does not deny valid planned/selected detail');
    const mismatched = await mutateNextIndex('source-mismatch', row => {
      assert.deepEqual(row.taskCounts, endpointRow.taskCounts);
      const source = row.sources.find(item => item.path.endsWith('/tasks.md'));
      source.contentIdentity = `sha256:${'f'.repeat(64)}`;
    });
    assert.deepEqual(mismatched.after.taskCounts, mismatched.before.taskCounts,
      'the negative control changes identity without changing counts');
    assert.notEqual(
      mismatched.after.sources.find(source => source.path.endsWith('/tasks.md')).contentIdentity,
      mismatched.before.sources.find(source => source.path.endsWith('/tasks.md')).contentIdentity,
    );
    await until(() => evaluate(page, `document.querySelectorAll('[data-task-key]').length === 0`), 'mismatched source withholds task rows');
    assert.equal(await evaluate(page, `document.body.innerText.includes('SOURCE-A1')`), false);
    await click(page, `document.querySelector('[aria-label="Refresh"]')`);
    await until(() => evaluate(page, `document.querySelectorAll('[data-task-key]').length === 5`), 'tasks restored after clean Refresh');

    // Act: keyboard activation opens the read-only task detail with inert exact CRLF body.
    await evaluate(page, `document.querySelector('[data-task-key="${activeKey}"]').focus()`);
    await press(page, 'Enter');
    await until(() => evaluate(page, `document.querySelector('[data-task-detail="${activeKey}"]')
      === document.activeElement`), 'focused T003 task inspector');
    assert.equal(await evaluate(page, `document.querySelector('[data-task-instruction="${activeKey}"]').textContent`),
      activeUnit('SOURCE-A1'));
    assert.equal(await evaluate(page, `globalThis.__t003SourceExecuted`), undefined);
    assert.equal(await evaluate(page, `document.body.innerText.includes('<script>globalThis.__t003SourceExecuted = true</script>')`), true);
    assert.equal(await evaluate(page, `[...document.querySelectorAll('button')].some(node =>
      ['Run','Retry','Mark done','Edit task'].includes(node.innerText.trim()))`), false);
    await evaluate(page, `document.querySelector('[data-task-key="${activeKey}"]').focus()`);
    await press(page, 'Enter');
    await until(() => evaluate(page, `document.querySelector('[data-task-detail="${activeKey}"]')
      === document.activeElement`), 'repeated activation refocuses the inspector');
    await audit(page, output, 't003-now-detail-1440-light');
    await viewport(page, 1440, 'dark');
    await audit(page, output, 't003-now-detail-1440-dark');
    await viewport(page, 360, 'light');
    assert.equal(await evaluate(page, `Boolean(document.querySelector('[data-task-detail="${activeKey}"]'))`), true);
    await audit(page, output, 't003-now-detail-360-light');
    await viewport(page, 360, 'dark');
    await audit(page, output, 't003-now-detail-360-dark');
    await viewport(page, 1440, 'light');

    // Close returns focus to the source row. A filter that hides a selected row dismisses detail.
    await click(page, button('Close task detail'));
    assert.equal(await evaluate(page, `document.activeElement?.dataset.taskKey`), activeKey);
    assert.equal(await evaluate(page, `Boolean(document.querySelector('[data-task-detail]'))`), false);
    await click(page, `document.querySelector('[data-task-key="${activeKey}"]')`);
    await click(page, `[...document.querySelectorAll('[aria-label="Filter tasks by status"] button')].find(b => b.textContent.startsWith('Done'))`);
    await until(() => evaluate(page, `!document.querySelector('[data-task-detail]')`), 'filtered task detail dismissal');
    assert.deepEqual(await evaluate(page, `[...document.querySelectorAll('[data-task-key]')]
      .map(node => node.dataset.taskKey)`), ['T001@a062c1d4']);
    await click(page, `[...document.querySelectorAll('[aria-label="Filter tasks by status"] button')].find(b => b.textContent.startsWith('All'))`);
    assert.deepEqual(await evaluate(page, `[...document.querySelectorAll('[data-task-key]')]
      .map(node => node.dataset.taskKey)`), allKeys);

    // Preserve the already shipped Review object/frame/caret and unrelated
    // request draft while task inspection comes and goes.
    await click(page, `document.querySelector('[data-task-key="${activeKey}"]')`);
    await openFeatureReview(page);
    await pauseReview(page);
    await click(page, `document.querySelector('[aria-label="Box (B)"]')`);
    await openReviewDetails(page);
    await click(page, button('Add at center'));
    await visible(page, 'Comments (1)');
    await click(page, button('Comments (1)'));
    const reviewComment = '  T003 Review caret remains local.  ';
    await fill(page, field('Comment (optional)'), reviewComment);
    await press(page, 'ArrowLeft');
    await press(page, 'ArrowLeft');
    await press(page, 'ArrowLeft', 'ArrowLeft', 8);
    await press(page, 'ArrowLeft', 'ArrowLeft', 8);
    await press(page, 'ArrowLeft', 'ArrowLeft', 8);
    const expectedCaret = { start: reviewComment.length - 5, end: reviewComment.length - 2 };
    assert.deepEqual(await evaluate(page, `({
      start:${field('Comment (optional)')}.selectionStart,
      end:${field('Comment (optional)')}.selectionEnd,
    })`), expectedCaret);
    await click(page, `document.querySelector('[aria-label="Close comments"]')`);
    await evaluate(page, `window.__t003ReviewFrame = document.querySelector('.dude-review-frame')`);
    await click(page, `document.querySelector('[data-review-return]')`);
    await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Tasks'))`);
    assert.equal(await evaluate(page, `Boolean(document.querySelector('[data-task-detail="${activeKey}"]'))`), true);
    await openFeatureReview(page);
    await until(() => evaluate(page, `Boolean(document.querySelector('.dude-review-overlay'))`),
      'retained T003 Review reopened');
    assert.equal(await evaluate(page, `window.__t003ReviewFrame === document.querySelector('.dude-review-frame')`), true);
    await click(page, button('Comments (1)'));
    await until(() => evaluate(page, `document.activeElement === ${field('Comment (optional)')}`), 'writing goes on in the retained comment');
    assert.deepEqual(await evaluate(page, `({
      value:${field('Comment (optional)')}.value,
      start:${field('Comment (optional)')}.selectionStart,
      end:${field('Comment (optional)')}.selectionEnd,
    })`), { value: reviewComment, ...expectedCaret });
    await click(page, `document.querySelector('[aria-label="Close comments"]')`);
    await click(page, `document.querySelector('[data-review-return]')`);
    await clickRailTab(page, 'needs');
    if (await evaluate(page, `Boolean(document.querySelector('[aria-label="Message actions"]')) && !document.querySelector('#dude-panel-needs')?.innerText.includes('T003 retained request draft')`)) {
      await click(page, `[...document.querySelectorAll('[aria-label="Message actions"] button')].find(node => node.innerText.trim() === 'Inbox')`);
    }
    if (!await evaluate(page, `Boolean(document.querySelector('textarea[aria-label="Write your answer"]'))`)) {
      await click(page, `[...document.querySelectorAll('button')].find(node =>
        node.innerText.includes('T003 retained request draft') && node.getClientRects().length)`);
    }
    assert.equal(await evaluate(page, `document.querySelector('textarea[aria-label="Write your answer"]')?.value`), requestDraft);
    await clickRailTab(page, 'overview');
    await click(page, `document.querySelector('[data-work-path="${featureA.ideaPath}"]')`);
    await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Tasks'))`);
    await visible(page, 'SOURCE-A1');

    // A same-key source refresh replaces the body in place.
    fs.writeFileSync(path.join(root, ...featureA.specPath.split('/')).replace(/spec\.md$/, 'tasks.md'),
      tasksSource('SOURCE-A2'));
    fixture.provider.onEvent({ id: randomUUID(), type: 'session.idle', data: { aborted: false } });
    await visible(page, 'SOURCE-A2');
    assert.equal(await evaluate(page, `document.querySelector('[data-task-instruction="${activeKey}"]').textContent`),
      activeUnit('SOURCE-A2'));
    assert.equal(await evaluate(page, `document.body.innerText.includes('SOURCE-A1')`), false);

    // Hold A3's actual selected response, choose feature B, then release it.
    fs.writeFileSync(path.join(root, ...featureA.specPath.split('/')).replace(/spec\.md$/, 'tasks.md'),
      tasksSource('SOURCE-A3-DELAYED'));
    let heldA = null;
    page.on('Fetch.requestPaused', event => {
      if (new URL(event.request.url).pathname === '/api/refresh') heldA = event;
    });
    await page.send('Fetch.enable', {
      patterns: [{ urlPattern: '*/api/refresh', requestStage: 'Response' }],
    });
    fixture.provider.onEvent({ id: randomUUID(), type: 'session.idle', data: { aborted: false } });
    await until(() => heldA, 'held feature A3 selected response');
    await clearSelection();
    await fill(page, filterInput, '061');
    await click(page, `document.querySelector('[data-work-path="${featureB.ideaPath}"]')`);
    await until(() => evaluate(page, `document.querySelector('#dude-panel-context h1')?.textContent
      .replace(/\\s+/g, ' ').trim() === '061 guard feature b'`), 'feature B heading before delayed A release');
    await page.send('Fetch.continueRequest', { requestId: heldA.requestId });
    await page.send('Fetch.disable');
    await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Tasks'))`);
    await click(page, `document.querySelector('[data-task-key="T001@bguard01"]')`);
    await visible(page, 'FEATURE-B-BODY');
    assert.equal(await evaluate(page, `document.body.innerText.includes('SOURCE-A3-DELAYED')`), false);
    assert.deepEqual(await evaluate(page, `[...document.querySelectorAll('[data-task-key]')]
      .map(node => node.dataset.taskKey)`), ['T001@bguard01']);
    assert.equal(await evaluate(page, `window.__t003ReviewFrame === document.querySelector('.dude-review-frame')`), true,
      'feature switching does not dispose the retained Review entry object');

    // Reselect A, then remove the inspected key from the real task source.
    await clearSelection();
    await fill(page, filterInput, '062');
    await click(page, `document.querySelector('[data-work-path="${featureA.ideaPath}"]')`);
    await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Tasks'))`);
    await click(page, `document.querySelector('[data-task-key="${activeKey}"]')`);
    await visible(page, 'SOURCE-A3-DELAYED');
    fs.writeFileSync(path.join(root, ...featureA.specPath.split('/')).replace(/spec\.md$/, 'tasks.md'),
      tasksSource('SOURCE-A4', false));
    fixture.provider.onEvent({ id: randomUUID(), type: 'session.idle', data: { aborted: false } });
    await until(() => evaluate(page, `document.querySelectorAll('[data-task-key]').length === 4`),
      'confirmed active-key removal');
    assert.equal(await evaluate(page, `Boolean(document.querySelector('[data-task-detail]'))`), false);
    assert.equal(await evaluate(page, `document.body.innerText.includes('SOURCE-A3-DELAYED')`), false);
    assert.deepEqual(await evaluate(page, `[...document.querySelectorAll('[data-task-key]')]
      .map(node => node.dataset.taskKey)`), allKeys.filter(key => key !== activeKey));

    // Clear removes only task inspection and focuses the Workbench filter.
    await click(page, `document.querySelector('[data-task-key="T003@c062e3f6"]')`);
    assert.equal(await evaluate(page, `Boolean(document.querySelector('[data-task-detail="T003@c062e3f6"]'))`), true);
    await clearSelection();
    assert.equal(await evaluate(page, `Boolean(document.querySelector('[data-task-detail]'))`), false);
    assert.equal(await evaluate(page, `document.activeElement === ${filterInput}`), true);
    assert.equal(await evaluate(page, `${filterInput}.value`), '');

    // A proven root inode replacement invalidates the task key before effects
    // can paint it under replacement work.
    await fill(page, filterInput, '062');
    await click(page, `document.querySelector('[data-work-path="${featureA.ideaPath}"]')`);
    await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Tasks'))`);
    await click(page, `document.querySelector('[data-task-key="T003@c062e3f6"]')`);
    movedRoot = `${root}-original`;
    fs.renameSync(root, movedRoot);
    createIdea(root, 62, 'replacement-root', 'defined', '# Tasks\n\n- [ ] T001@newroot1 Replacement root task.\n');
    await click(page, `document.querySelector('[aria-label="Refresh"]')`);
    await until(() => evaluate(page, `document.querySelector('header h1')?.textContent === 'Workbench'`),
      'replacement root resets selected task state');
    assert.equal(await evaluate(page, `Boolean(document.querySelector('[data-task-detail]'))`), false);
    assert.equal(await evaluate(page, `document.body.innerText.includes('waiting for the isolated fixture')`), false);

    assert.deepEqual(runtimeErrors, []);
    assert.deepEqual(
      [...new Set(network.map(({ path: pathname }) => pathname)
        .filter(pathname => /task-(?:write|mutate)|workflow/i.test(pathname)))],
      [],
      'task inspection invokes no mutation route',
    );
    Object.assign(observations, {
      records: 62,
      packages: 50,
      sourceBackedTaskKeys: allKeys,
      baseline: {
        counts: endpointRow.taskCounts,
        sourceIdentity: endpointTaskSource.contentIdentity,
        exactCrLfUnit: true,
        fencedAndCommentedLookalikesInert: true,
      },
      guards: {
        nullableCountsRetainedDetail: true,
        equalCountsMismatchedSourceWithheld: true,
        delayedFeatureARejectedForB: true,
        removedKeyDismissed: true,
        rootReplacementDismissed: true,
      },
      interaction: {
        oneSelectionRead: true,
        repeatedActivationFocused: true,
        closeReturnedToRow: true,
        filterReturnedToFilter: true,
        keyboardBodyScroll: true,
      },
      responsive: { wideDock: 320, narrowInline: 360, focusMigrated: true },
      retained: { requestDraft: true, reviewFrame: true, reviewCaret: expectedCaret },
      visualCases: output.results.map(result => result.case),
      browser: browserState.version.Browser,
      nativeHostClaimed: false,
    });
    writeEvidenceJson(output, 't003-task-inspection-observation', observations);
    output.results.push({ case: 't003-production-now-task-inspection', pass: true, ...observations });
  } finally {
    factPublication?.controller.abort();
    reviewPublication?.controller.abort();
    if (factPublication) await factPublication.result.catch(() => {});
    if (reviewPublication) await reviewPublication.result.catch(() => {});
    if (fixture) await fixture.close({ removeRoot: fs.existsSync(fixture.root) });
    if (movedRoot) fs.rmSync(movedRoot, { recursive: true, force: true });
    if (browserState) await cleanupBrowserDriver(browserState);
    await board.close();
  }
});

test('T004 contextual requests: exact scope, independent drafts, truthful Browsing, history return, and visual access', {
  timeout: 360_000,
  concurrency: false,
}, async (context) => {
  if (!browserReady(context)) return;
  const output = evidence(context, 't004-contextual-requests');
  const board = installEmptyBoard();
  const fixtures = [];
  const publications = [];
  let browserState;
  const runtimeErrors = [];
  const network = [];
  try {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t004-context-'));
    const featureA = createIdea(root, 801, 'context-feature-a', 'defined', [
      '# Tasks',
      '',
      '## Phase 1: Context',
      '- [~] T001@a801aaaa Inspect request isolation',
      '',
      'Keep task inspection local to feature A.',
      '',
      '- [ ] T002@a801bbbb Return without retargeting',
      '    deps: T001@a801aaaa',
      '',
    ].join('\n'));
    const featureB = createIdea(root, 802, 'request-feature-b', 'defined');
    const draftIdea = createIdea(root, 803, 'idea-scoped-context');
    const previewA = createPreview(root, /** @type {any} */ (featureA));
    const historyA = createSealedHistory(root, /** @type {any} */ ({
      kind: 'feature',
      ideaPath: featureA.ideaPath,
      specPath: featureA.specPath,
    }), previewA, {
      submissionId: '44444444-4444-4444-8444-444444444444',
      label: 'T004 history A',
      revision: hash('t004-history-a-revision'),
    });
    const fixture = await createFixture(root);
    fixtures.push(fixture);

    const sessionRequest = requestFor(fixture, 'fact', { input: { kind: 'text' } });
    sessionRequest.prompt = 'Session request stays independently reachable';
    publications.push(await publish(fixture, sessionRequest));
    const foreignRequest = requestFor(fixture, 'scope_choice', {
      options: [
        { id: 'keep-b', label: 'Keep request B exact', consequence: 'Feature A remains only the browsing selection.' },
        { id: 'move-b', label: 'Move request B', consequence: 'The owner would need a fresh request.' },
      ],
    }, {
      kind: 'feature',
      ideaPath: featureB.ideaPath,
      specPath: featureB.specPath,
    });
    foreignRequest.prompt = 'Choose for feature B while browsing A';
    const foreign = await publish(fixture, foreignRequest);
    publications.push(foreign);

    browserState = await startBrowser();
    const { page } = browserState;
    page.on('Runtime.exceptionThrown', event => runtimeErrors.push(event));
    page.on('Network.requestWillBeSent', event => {
      if (!event.request.url.startsWith(fixture.instance.url)) return;
      network.push({
        method: event.request.method,
        path: new URL(event.request.url).pathname,
        body: event.request.postData ?? null,
      });
    });
    await navigate(page, fixture, 1440, 'light');
    const filterInput = `document.querySelector('input[aria-label="Filter work by number or title"]')`;
    const clearSelection = async () => {
      await click(page, `document.querySelector('header [aria-label^="Find work"]')`);
      await click(page, button('Clear selection'));
    };
    const openWorkItem = async ideaPath => {
      await clickRailTab(page, 'overview');
      await click(page, `document.querySelector('[data-work-path="${ideaPath}"]')`);
      await until(() => evaluate(page, `Boolean(document.querySelector('[aria-label="Work item views"]'))`), 'FeatureView tabs');
    };
    await click(page, `document.querySelector('[data-work-path="${featureA.ideaPath}"]')`);
    await until(() => evaluate(page, `Boolean(document.querySelector('[aria-label="Work item views"]'))`), 'featureA loaded');

    // Session and foreign-feature requests are real and reachable, but neither
    // creates a contextual action or a Review entry for selected feature A.
    assert.equal(await evaluate(page, `document.querySelectorAll('[data-request-entry]').length`), 0);
    assert.equal(await evaluate(page, `document.querySelectorAll('[data-review-entry]').length`), 0);
    assert.equal(await evaluate(page, `document.querySelectorAll('iframe').length`), 0);
    await clickRailTab(page, 'needs');
    await visible(page, sessionRequest.prompt);
    await visible(page, foreignRequest.prompt);
    await openWorkItem(featureA.ideaPath);

    // One exact feature request opens its form directly from FeatureView. Merely
    // opening the response surface does not mount Review.
    const exactRequest = requestFor(fixture, 'fact', { input: { kind: 'text' } }, {
      kind: 'feature',
      ideaPath: featureA.ideaPath,
      specPath: featureA.specPath,
    });
    exactRequest.prompt = 'One exact feature A request opens directly';
    const exact = await publish(fixture, exactRequest);
    publications.push(exact);
    await visible(page, 'Open Inbox (1)');
    assert.equal(await evaluate(page, `document.querySelector('[data-request-entry]')
      ?.getAttribute('data-request-entry')`), exact.record.requestHandle);
    await evaluate(page, `document.querySelector('[data-request-entry]').focus()`);
    await press(page, 'Enter');
    await visible(page, exactRequest.prompt);
    assert.equal(await evaluate(page, `document.querySelector('header [aria-label^="Find work"]')?.getAttribute('aria-label')?.includes('801')`), true);
    assert.equal(await evaluate(page, `document.querySelectorAll('[data-review-workspace]').length`), 0);
    const exactDraft = '  Exact A draft\n\nkeeps literal whitespace.  ';
    await fill(page, `document.querySelector('textarea[aria-label="Write your answer"]')`, exactDraft);

    // Several matches route to the Inbox list; preview capability remains a separate action.
    const ideaRequest = requestFor(fixture, 'fact', { input: { kind: 'text' } }, {
      kind: 'feature',
      ideaPath: featureA.ideaPath,
      specPath: featureA.specPath,
    });
    ideaRequest.prompt = 'Second feature-scoped request for the selected source';
    publications.push(await publish(fixture, ideaRequest));
    const previewRequest = requestFor(fixture, 'preview', previewA, {
      kind: 'feature',
      ideaPath: featureA.ideaPath,
      specPath: featureA.specPath,
    });
    previewRequest.prompt = 'Preview remains a separate contextual capability';
    const previewPublication = await publish(fixture, previewRequest);
    publications.push(previewPublication);
    await openWorkItem(featureA.ideaPath);
    await visible(page, 'Open Inbox (2)');
    assert.equal(await evaluate(page, `document.querySelector('[data-request-entry]')
      ?.getAttribute('data-request-entry')`), 'choices');
    assert.equal(await evaluate(page, `document.querySelector('[data-review-entry]')
      ?.getAttribute('data-review-entry')`), previewPublication.record.requestHandle);
    assert.equal(await evaluate(page, `document.querySelectorAll('[data-review-workspace]').length`), 0);
    await click(page, button('Open Inbox (2)'));
    await visible(page, exactRequest.prompt);
    await visible(page, ideaRequest.prompt);
    await visible(page, previewRequest.prompt);
    await visible(page, sessionRequest.prompt);
    await visible(page, foreignRequest.prompt);
    assert.equal(await evaluate(page, `document.querySelectorAll('[data-review-workspace]').length`), 0);

    // Select B while A remains the committed work context.
    await click(page, `[...document.querySelectorAll('button')].find(node =>
      node.innerText.includes(${JSON.stringify(foreignRequest.prompt)}) && node.getClientRects().length)`);
    // The scope is in the technical details, which start collapsed.
    await until(() => evaluate(page, `document.querySelector('[aria-label="Request scope"]')?.textContent.includes('You are browsing 801 · context feature a')`), 'the browsing note');
    assert.equal(await evaluate(page, `document.querySelector('[aria-label="Request scope"]')
      ?.textContent.includes(${JSON.stringify(featureB.specPath)})`), true);
    await choose(page, 'Alternative', 'Keep request B exact');
    await click(page, `[...document.querySelectorAll('#dude-panel-needs details summary')].find(s => s.textContent.includes('Add a note'))`);
    const foreignDraft = '  B response\n\nretains *literal* context.  ';
    await fill(page, `document.querySelector('textarea[aria-label="Add a note (optional)"]')`, foreignDraft);

    await openWorkItem(featureA.ideaPath);
    await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Tasks'))`);
    await click(page, `document.querySelector('[data-task-key="T001@a801aaaa"]')`);
    await click(page, `[...document.querySelectorAll('[aria-label="Filter tasks by status"] button')].find(b => b.textContent.startsWith('Open'))`);
    await clickRailTab(page, 'needs');
    assert.equal(await evaluate(page, `document.querySelector('textarea[aria-label="Add a note (optional)"]')?.value`), foreignDraft);

    await clickRailTab(page, 'new');
    const newIdeaDraft = '  New work remains unfiled.\n\nDo not attach A or B.  ';
    await fill(page, field('Describe the work'), newIdeaDraft);
    await click(page, button('Cancel'));
    assert.equal(await evaluate(page, `document.querySelector('textarea[aria-label="Add a note (optional)"]')?.value`), foreignDraft);
    await clearSelection();
    assert.equal(await evaluate(page, `document.activeElement === ${filterInput}`), true);
    assert.equal(await evaluate(page, `${filterInput}.value`), '');
    await fill(page, filterInput, '801');
    await click(page, `document.querySelector('[data-work-path="${featureA.ideaPath}"]')`);
    await clickRailTab(page, 'needs');
    assert.equal(await evaluate(page, `document.querySelector('textarea[aria-label="Add a note (optional)"]')?.value`), foreignDraft);
    await clickRailTab(page, 'new');
    assert.equal(await evaluate(page, `${field('Describe the work')}.value`), newIdeaDraft);
    await click(page, button('Cancel'));

    // Fresh visual, geometry, AX-name, target-size, and contrast evidence for
    // the cross-scope form at every required width.
    for (const theme of ['light', 'dark']) {
      for (const width of [360, 768, 1440, 1920]) {
        await viewport(page, width, /** @type {'light'|'dark'} */ (theme));
        assert.equal(await evaluate(page, `document.querySelector('textarea[aria-label="Add a note (optional)"]')?.value`), foreignDraft);
        await audit(page, output, `t004-browsing-form-${width}-${theme}`);
      }
    }
    await viewport(page, 768, 'light');
    await page.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 });
    assert.equal(await until(() => evaluate(page, `visualViewport?.scale === 2 ? visualViewport.scale : null`),
      'T004 200 percent page scale'), 2);
    await audit(page, output, 't004-browsing-form-768-light-page-scale-200');
    await page.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
    await viewport(page, 768, 'dark');
    await page.send('Emulation.setEmulatedMedia', {
      features: [
        { name: 'prefers-color-scheme', value: 'dark' },
        { name: 'prefers-reduced-motion', value: 'reduce' },
      ],
    });
    await audit(page, output, 't004-browsing-form-768-dark-reduced-motion');
    await viewport(page, 1440, 'light');

    const responsePostsBefore = network.filter(entry =>
      entry.method === 'POST' && entry.path === '/api/needs-you/respond').length;
    await click(page, button('Send response'));
    const foreignResult = JSON.parse((await foreign.result).textResultForLlm);
    assert.equal(foreignResult.status, 'awaiting_acknowledgment');
    assert.equal(foreignResult.response.optionId, 'keep-b');
    assert.equal(foreignResult.response.text, foreignDraft);
    assert.deepEqual(foreignResult.receipt.scope, {
      kind: 'feature',
      ideaPath: featureB.ideaPath,
      specPath: featureB.specPath,
    });
    await until(() => network.filter(entry =>
      entry.method === 'POST' && entry.path === '/api/needs-you/respond').length === responsePostsBefore + 1,
    'one cross-scope response POST observed by CDP');
    await acknowledge(fixture, foreignResult.receipt, 'accepted', foreignRequest.source);
    await visible(page, 'The owner accepted this response');

    // Once A's source changes, all of its formerly exact requests become nonpending.
    fs.appendFileSync(path.join(root, ...featureA.ideaPath.split('/')), '\n<!-- T004 source invalidation -->\n');
    fixture.provider.onEvent({ id: randomUUID(), type: 'session.idle', data: { aborted: false } });
    await until(() => fixture.provider.read().requests
      .filter(item => [exactRequest.requestRef, ideaRequest.requestRef, previewRequest.requestRef]
        .includes(item.request.requestRef))
      .every(item => item.phase !== 'pending'), 'A-scoped requests invalidated by their real source');
    await openWorkItem(featureA.ideaPath);
    await until(() => evaluate(page, `document.querySelectorAll('[data-request-entry]').length === 0`),
      'no stale contextual response entry');
    assert.equal(await evaluate(page, `document.querySelectorAll('[data-review-entry]').length`), 0);
    assert.equal(await evaluate(page, `document.querySelectorAll('iframe').length`), 0);

    // A draft's exact idea scope independently receives the same one-request direct entry behavior.
    await clearSelection();
    await fill(page, filterInput, '803');
    await click(page, `document.querySelector('[data-work-path="${draftIdea.ideaPath}"]')`);
    await visible(page, 'Captured');
    const draftIdeaRequest = requestFor(fixture, 'fact', { input: { kind: 'text' } }, {
      kind: 'idea',
      ideaPath: draftIdea.ideaPath,
    });
    draftIdeaRequest.prompt = 'One exact draft-idea request opens directly';
    const draftIdeaPublication = await publish(fixture, draftIdeaRequest);
    publications.push(draftIdeaPublication);
    await visible(page, 'Open Inbox (1)');
    assert.equal(await evaluate(page, `document.querySelector('[data-request-entry]')
      ?.getAttribute('data-request-entry')`), draftIdeaPublication.record.requestHandle);
    assert.equal(await evaluate(page, `document.querySelectorAll('[data-review-entry]').length`), 0);

    // History return remounts FeatureView > Design and restores focus on [data-history-entry].
    await clearSelection();
    await fill(page, filterInput, '801');
    await click(page, `document.querySelector('[data-work-path="${featureA.ideaPath}"]')`);
    await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Design'))`);
    await viewport(page, 768, 'light', 480);
    await visible(page, historyA.submissionId);
    await evaluate(page, `(() => {
      const button = document.querySelector('[data-history-entry="${historyA.submissionId}"]');
      button.scrollIntoView({ block: 'center' });
      button.focus({ preventScroll: true });
      window.__t004HistoryOrigin = button;
      window.__t004HistoryScroll = button.closest('[role="tabpanel"]').scrollTop;
      const activated = event => {
        const node = event.target.closest?.('[data-history-entry="${historyA.submissionId}"]');
        if (!node) return;
        window.__t004HistoryActivation = {
          isTrusted:event.isTrusted, submissionId:node.dataset.historyEntry,
          focused:document.activeElement === node,
          scrollTop:node.closest('[role="tabpanel"]').scrollTop,
        };
        document.removeEventListener('click', activated, true);
      };
      document.addEventListener('click', activated, true);
    })()`);
    await settleFocusPaint(page);
    await clickAtCurrentPosition(page, `document.querySelector('[data-history-entry="${historyA.submissionId}"]')`);
    const historyActivation = await evaluate(page, 'window.__t004HistoryActivation');
    assert.equal(historyActivation?.isTrusted, true, 'the exact history entry receives a native click');
    assert.equal(historyActivation.submissionId, historyA.submissionId);
    assert.equal(historyActivation.focused, true);
    const historyScroll = historyActivation.scrollTop;
    await visible(page, `Submission: ${historyA.submissionId}`);
    await click(page, button('Back'));
    const historyReturn = await until(() => evaluate(page, `(() => {
      const node = document.querySelector('[data-history-entry="${historyA.submissionId}"]');
      const panel = node?.closest('[role="tabpanel"]');
      if (!node || document.activeElement !== node) return null;
      return {
        originConnected: window.__t004HistoryOrigin.isConnected,
        replaced: node !== window.__t004HistoryOrigin,
        focusedSubmission: node.dataset.historyEntry,
        scrollTop: panel.scrollTop,
      };
    })()`), 'T004 history locator focus and scroll return');
    assert.deepEqual({
      originConnected: historyReturn.originConnected,
      replaced: historyReturn.replaced,
      focusedSubmission: historyReturn.focusedSubmission,
    }, {
      originConnected: false,
      replaced: true,
      focusedSubmission: historyA.submissionId,
    });
    assert.ok(Math.abs(historyReturn.scrollTop - historyScroll) <= 2,
      `history return restores ${historyScroll}px scroll, observed ${historyReturn.scrollTop}px`);

    // A current preview on a provider without the Review adapter remains a
    // response request, but cannot manufacture an Open in Review destination.
    const unavailableRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t004-no-review-'));
    const unavailableFeature = createIdea(unavailableRoot, 804, 'review-capability-unavailable', 'defined');
    const unavailablePreview = createPreview(unavailableRoot, /** @type {any} */ (unavailableFeature));
    const unavailableFixture = await createFixture(unavailableRoot, null, () => null);
    fixtures.push(unavailableFixture);
    const unavailableRequest = requestFor(unavailableFixture, 'preview', unavailablePreview, {
      kind: 'feature',
      ideaPath: unavailableFeature.ideaPath,
      specPath: unavailableFeature.specPath,
    });
    unavailableRequest.prompt = 'Preview without a current Review capability';
    const unavailablePublication = await publish(unavailableFixture, unavailableRequest);
    publications.push(unavailablePublication);
    await navigate(page, unavailableFixture, 768, 'dark');
    await click(page, `document.querySelector('[data-work-path="${unavailableFeature.ideaPath}"]')`);
    await visible(page, 'Open Inbox (1)');
    assert.equal(await evaluate(page, `document.querySelectorAll('[data-review-entry]').length`), 0);
    await click(page, button('Open Inbox (1)'));
    await visible(page, unavailableRequest.prompt);
    await visible(page, 'The current preview owner or Review capability is unavailable.');
    assert.equal(await evaluate(page, `document.querySelectorAll('[data-review-workspace]').length`), 0);
    assert.equal(await evaluate(page, `document.querySelectorAll('.dude-review-frame iframe').length`), 0);

    const approved062 = fs.readFileSync(path.join(
      ROOT,
      '.dude/specs/062-dude-canvas-workspace-integration/design/workspace-integration.html',
    ));
    const approved052 = fs.readFileSync(path.join(
      ROOT,
      '.dude/specs/052-dude-canvas-ui/design/fluent-desktop-workspace.html',
    ));
    const comparison = {
      classification: 'matches approved T004 composition',
      approved062: { sha256: sha256(approved062), bytes: approved062.length },
      reference052: { sha256: sha256(approved052), bytes: approved052.length },
      observedAdaptations: [
        'one command-bar Working on or Browsing identity remains distinct from request scope',
        'Needs you and New idea share the retained shell without a second work selector',
        'sealed history returns through the selected-work dock with locator and scroll restoration',
        '360px uses the narrow shell while 768px, 1440px, and 1920px retain fluid available width',
      ],
      visualCases: output.results.map(item => item.case),
      pageScalePercent: 200,
      reducedMotion: true,
      nativeDesktopHostClaimed: false,
      textOnlyZoomClaimed: false,
    };
    assert.equal(comparison.approved062.sha256,
      '1508fe1efaf6a5228784dee8c140a569927bf27eb1dfc9244679b6ae80ec2962');
    assert.equal(comparison.reference052.sha256,
      'd491b002154088f4cc6cac4773a6745ac2f9a02b5f78b5a593c3c88335169d70');
    writeEvidenceJson(output, 't004-approved-comparison', comparison);
    output.results.push({
      case: 't004-contextual-request-loop',
      pass: true,
      browser: browserState.version.Browser,
      zeroContextualWithForeignAndSession: true,
      oneExactDirectEntry: true,
      severalExactChoiceEntry: true,
      foreignScopeDelivered: foreignResult.receipt.scope,
      historyReturn,
      comparison,
    });
    assert.deepEqual(runtimeErrors, []);
  } finally {
    for (const publication of publications) publication.controller.abort();
    if (browserState) await cleanupBrowserDriver(browserState);
    for (const fixture of fixtures.reverse()) await fixture.close({
      removeRoot: fs.existsSync(fixture.root),
    });
    await Promise.allSettled(publications.map(publication => publication.result));
    await board.close();
  }
});

test('T004 Review opening: late success and error cannot override newer navigation or per-open identity', {
  timeout: 300_000,
  concurrency: false,
}, async (context) => {
  if (!browserReady(context)) return;
  const output = evidence(context, 't004-review-open-races');
  const board = installEmptyBoard();
  const publications = [];
  let fixture;
  let browserState;
  let movedRoot = null;
  let fetchEnabled = false;
  const runtimeErrors = [];
  const network = [];
  const paused = [];
  const observations = [];
  try {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t004-open-race-'));
    const feature = createIdea(root, 811, 'review-open-race', 'defined');
    let preview = createPreview(root, /** @type {any} */ (feature));
    fixture = await createFixture(root);
    const scope = {
      kind: 'feature',
      ideaPath: feature.ideaPath,
      specPath: feature.specPath,
    };
    const makePreviewRequest = async (prompt, currentPreview = preview) => {
      const request = requestFor(fixture, 'preview', currentPreview, scope);
      request.prompt = prompt;
      const publication = await publish(fixture, request);
      publications.push(publication);
      return { publication, request };
    };
    const sameRequest = await makePreviewRequest('Same request uses a new opening intent every time');
    const errorRequest = await makePreviewRequest('Late Review error must stay behind New idea');
    const clearRequest = await makePreviewRequest('Clear supersedes this pending Review open');
    const sourceRequest = await makePreviewRequest('Source invalidation supersedes this Review open');

    browserState = await startBrowser();
    const { page } = browserState;
    page.on('Runtime.exceptionThrown', event => runtimeErrors.push(event));
    page.on('Network.requestWillBeSent', event => {
      if (!event.request.url.startsWith(fixture.instance.url)) return;
      network.push({
        method: event.request.method,
        path: new URL(event.request.url).pathname,
        body: event.request.postData ?? null,
      });
    });
    page.on('Fetch.requestPaused', event => {
      if (new URL(event.request.url).pathname === '/api/needs-you/review/open'
        && event.responseStatusCode) paused.push(event);
    });
    await navigate(page, fixture, 1440, 'light');
    const filterInput = `document.querySelector('input[aria-label="Filter work by number or title"]')`;
    const activeScope = () => evaluate(page, `[...document.querySelectorAll('[aria-label="Scope"] button')].find(b => b.getAttribute('aria-pressed') === 'true')?.textContent.trim()`);
    const clearSelection = async () => {
      await click(page, `document.querySelector('header [aria-label^="Find work"]')`);
      await click(page, button('Clear selection'));
    };
    await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
    await visible(page, 'Open in Review');
    await page.send('Fetch.enable', {
      patterns: [{
        urlPattern: '*/api/needs-you/review/open',
        requestStage: 'Response',
      }],
    });
    fetchEnabled = true;

    const requestButton = request => `[...document.querySelectorAll('button')].find(node =>
      node.innerText.includes(${JSON.stringify(request.prompt)}) && node.getClientRects().length)`;
    const showRequest = async request => {
      await clickRailTab(page, 'needs');
      if (await evaluate(page, `Boolean(document.querySelector('[aria-label="Message actions"]'))`)) {
        await click(page, `[...document.querySelectorAll('[aria-label="Message actions"] button')].find(node => node.innerText.trim() === 'Inbox')`);
      }
      await click(page, requestButton(request));
      await visible(page, request.prompt);
    };
    const beginOpen = async (request, label) => {
      await showRequest(request);
      const occurrence = paused.length;
      await click(page, button('Open in Review'));
      return until(() => paused[occurrence], `${label} deferred Review-open response`);
    };
    const continueOpen = async event => {
      await page.send('Fetch.continueRequest', { requestId: event.requestId });
    };
    const failOpen = async event => {
      await page.send('Fetch.failRequest', {
        requestId: event.requestId,
        errorReason: 'ConnectionReset',
      });
    };
    const settle = () => evaluate(page, `new Promise(resolve => requestAnimationFrame(() =>
      Promise.resolve().then(() => requestAnimationFrame(resolve))))`);
    const foreground = () => evaluate(page, `Boolean(document.querySelector('[data-review-workspace]')
      ?.getClientRects().length)`);

    // A valid server success is held after the real adapter allocates its
    // working submission. New work cancels only this foreground intent.
    const first = await beginOpen(sameRequest.request, 'first same-request');
    await clickRailTab(page, 'new');
    const localDraft = '  Newer navigation keeps this draft.\n\nNo late Review may replace it.  ';
    await fill(page, field('Describe the work'), localDraft);
    await continueOpen(first);
    await settle();
    assert.equal(await evaluate(page, `document.querySelector('header h1')?.innerText.trim()`), 'New work');
    assert.equal(await evaluate(page, `${field('Describe the work')}.value`), localDraft);
    assert.equal(await foreground(), false);
    assert.equal(await evaluate(page, `document.body.innerText.includes('Action unavailable')`), false);
    observations.push({ ordering: 'success then New work', foreground: false, draft: localDraft });

    // Leave and reopen the same request twice.
    const second = await beginOpen(sameRequest.request, 'second same-request');
    await clickRailTab(page, 'overview');
    const third = await beginOpen(sameRequest.request, 'third same-request');
    await continueOpen(third);
    await pauseReview(page);
    await evaluate(page, `(() => {
      window.__t004RaceWorkspace = document.querySelector('[data-review-workspace]');
      window.__t004RaceEngineHost = document.querySelector('[data-review-engine-host]');
      window.__t004RaceFrame = document.querySelector('.dude-review-frame');
      window.__t004RaceOverlay = document.querySelector('.dude-review-overlay');
    })()`);
    const newest = await evaluate(page, `(() => ({
      prompt: document.querySelector('[data-review-workspace] h1')?.innerText.trim(),
      framePath: document.querySelector('.dude-review-frame iframe')?.src,
      viewBox: document.querySelector('.dude-review-overlay')?.getAttribute('viewBox'),
    }))()`);
    await continueOpen(second);
    await settle();
    const afterOlderSameRequest = await evaluate(page, `(() => ({
      sameWorkspace: window.__t004RaceWorkspace === document.querySelector('[data-review-workspace]'),
      sameEngineHost: window.__t004RaceEngineHost === document.querySelector('[data-review-engine-host]'),
      sameFrame: window.__t004RaceFrame === document.querySelector('.dude-review-frame'),
      sameOverlay: window.__t004RaceOverlay === document.querySelector('.dude-review-overlay'),
      prompt: document.querySelector('[data-review-workspace] h1')?.innerText.trim(),
      framePath: document.querySelector('.dude-review-frame iframe')?.src,
      viewBox: document.querySelector('.dude-review-overlay')?.getAttribute('viewBox'),
    }))()`);
    assert.deepEqual(afterOlderSameRequest, {
      sameWorkspace: true,
      sameEngineHost: true,
      sameFrame: true,
      sameOverlay: true,
      ...newest,
    });
    observations.push({
      ordering: 'same request older success after newer success',
      newest,
      retainedIdentity: afterOlderSameRequest,
    });

    // A transport error is stale after explicit navigation too.
    await click(page, `document.querySelector('[data-review-return]')`);
    const errorOpen = await beginOpen(errorRequest.request, 'late-error');
    await clickRailTab(page, 'new');
    await failOpen(errorOpen);
    await settle();
    assert.deepEqual(await evaluate(page, `({
      heading: document.querySelector('header h1')?.innerText.trim(),
      draft: ${field('Describe the work')}.value,
      reviewForeground: Boolean(document.querySelector('[data-review-workspace]')?.getClientRects().length),
      actionUnavailable: document.body.innerText.includes('Action unavailable'),
      connectionError: document.body.innerText.includes('The connection was interrupted')
    })`), {
      heading: 'New work',
      draft: localDraft,
      reviewForeground: false,
      actionUnavailable: false,
      connectionError: false,
    });
    observations.push({ ordering: 'error then New work', foreground: false, banner: false });

    // Clear is also a newer navigation intent.
    const clearOpen = await beginOpen(clearRequest.request, 'clear');
    await clearSelection();
    await continueOpen(clearOpen);
    await settle();
    assert.deepEqual({
      heading: await evaluate(page, `document.querySelector('header h1')?.innerText.trim()`),
      search: await evaluate(page, `${filterInput}.value`),
      show: await activeScope(),
      reviewForeground: await evaluate(page, `Boolean(document.querySelector('[data-review-workspace]')?.getClientRects().length)`),
      selected: await evaluate(page, `document.querySelector('header [aria-label^="Find work"]')?.getAttribute('aria-label')?.includes('811') || false`),
    }, {
      heading: 'Workbench',
      search: '',
      show: 'All',
      reviewForeground: false,
      selected: false,
    });
    observations.push({ ordering: 'success then Clear', foreground: false, selected: false });

    // Re-select A, hold its source-sensitive request, then invalidate the canonical preview.
    await fill(page, filterInput, '811');
    await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
    const sourceOpen = await beginOpen(sourceRequest.request, 'source-invalidation');
    fs.appendFileSync(path.join(root, ...preview.artifact.path.split('/')),
      '\n<!-- changed while the first open response was held -->\n');
    const invalidationResponse = await fetch(new URL('/api/needs-you/review/open', fixture.instance.url), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: new URL(fixture.instance.url).origin,
      },
      body: JSON.stringify({
        requestHandle: sourceRequest.publication.record.requestHandle,
        revision: sourceRequest.request.revision,
      }),
    });
    assert.equal(invalidationResponse.ok, false);
    const invalidationBody = await invalidationResponse.json();
    assert.equal(invalidationBody.error, 'source_changed');
    await until(() => fixture.provider.read().requests.find(item =>
      item.request.requestRef === sourceRequest.request.requestRef)?.phase === 'source_changed',
    'source-invalidated request phase');
    await visible(page, 'Stale context');

    // Publish and select a genuinely fresh request while the invalidated response is still held.
    preview = {
      ...preview,
      artifact: {
        ...preview.artifact,
        revision: hash(fs.readFileSync(path.join(root, ...preview.artifact.path.split('/')))),
      },
    };
    const rootRequest = await makePreviewRequest('Root replacement supersedes this valid Review open', preview);
    const rootOpen = await beginOpen(rootRequest.request, 'root-replacement');
    const freshRequestState = await evaluate(page, `(() => {
      const title = [...document.querySelectorAll('*')].find(node =>
        node.childElementCount === 0 && node.textContent.trim() === 'Action unavailable');
      const notice = title?.closest('[role="alert"],[role="status"]') || title?.parentElement?.parentElement;
      return {
        prompt: document.querySelector('#dude-panel-needs h1')?.innerText.trim() || null,
        requestIdentity: [...document.querySelectorAll('main dt')].find(node => node.textContent === 'Request')?.nextElementSibling.textContent.trim() || null,
        actionUnavailable: Boolean(title),
        notice: notice?.innerText.replace(/\\s+/g, ' ').trim() || null,
        reviewForeground: Boolean(document.querySelector('[data-review-workspace]')?.getClientRects().length),
      };
    })()`);
    writeEvidenceJson(output, 't004-fresh-request-after-stale-open', {
      expected: {
        prompt: rootRequest.request.prompt,
        requestIdentity: rootRequest.request.requestRef,
        actionUnavailable: false,
        reviewForeground: false,
      },
      observed: freshRequestState,
      sequence: [
        'hold a real Review-open success',
        'invalidate the bound source through the production endpoint',
        'publish and select a fresh owner-qualified request',
        'start and hold that fresh request open',
        'release the stale response after the fresh intent',
      ],
    });
    assert.equal(freshRequestState.prompt, rootRequest.request.prompt);
    assert.match(freshRequestState.requestIdentity || '', new RegExp(rootRequest.request.requestRef));
    assert.equal(freshRequestState.reviewForeground, false);
    assert.equal(freshRequestState.actionUnavailable, false,
      `the stale Review-open result must not annotate the fresh request: ${JSON.stringify(freshRequestState)}`);
    await continueOpen(sourceOpen);
    await settle();
    const afterLateSource = await evaluate(page, `({
      freshPrompt: document.body.innerText.includes(${JSON.stringify(rootRequest.request.prompt)}),
      stalePrompt: document.body.innerText.includes(${JSON.stringify(sourceRequest.request.prompt)}),
      staleStatus: document.body.innerText.includes('Stale context'),
      actionUnavailable: document.body.innerText.includes('Action unavailable'),
      reviewForeground: Boolean(document.querySelector('[data-review-workspace]')?.getClientRects().length)
    })`);
    assert.deepEqual({
      freshPrompt: afterLateSource.freshPrompt,
      stalePrompt: afterLateSource.stalePrompt,
      actionUnavailable: afterLateSource.actionUnavailable,
      reviewForeground: afterLateSource.reviewForeground,
    }, {
      freshPrompt: true,
      stalePrompt: false,
      actionUnavailable: false,
      reviewForeground: false,
    }, 'a source-invalidated open response cannot annotate a newer request');
    observations.push({
      ordering: 'source-invalidated success after a fresh request started',
      providerPhase: 'source_changed',
      ...afterLateSource,
    });
    writeEvidenceJson(output, 't004-fresh-request-after-stale-open', {
      expected: {
        prompt: rootRequest.request.prompt,
        requestIdentity: rootRequest.request.requestRef,
        actionUnavailable: false,
        reviewForeground: false,
      },
      beforeLateSource: freshRequestState,
      afterLateSource,
      sequence: [
        'hold a real Review-open success',
        'invalidate the bound source through the production endpoint',
        'publish and select a fresh owner-qualified request',
        'start and hold that fresh request open',
        'release the stale response after the fresh intent',
      ],
    });
    await saveRegressionProof(page, output, 't004-fresh-request-after-stale-open', {
      freshRequestState,
      afterLateSource,
    });

    // Keep the fresh valid response held while the owned fixture root first
    // becomes unavailable, then is replaced at the same path. Temporary
    // unavailability retains the explicit target without foregrounding Review;
    // the proven new root key clears the per-open intent before its response
    // can annotate replacement work.
    movedRoot = `${root}-original`;
    fs.renameSync(root, movedRoot);
    await click(page, button('Refresh'));
    await visible(page, 'Current request coverage unavailable');
    assert.equal(await foreground(), false);
    assert.equal(await evaluate(page, `document.body.innerText.includes(
      ${JSON.stringify(rootRequest.request.prompt)}
    )`), true);
    createIdea(root, 812, 'replacement-root-after-review-open', 'defined');
    await click(page, `document.querySelector('[aria-label="Refresh"]')`);
    await until(() => evaluate(page, `document.querySelector('header h1')?.innerText.trim() === 'Workbench'`),
    'replacement root reset while Review response is held');
    await continueOpen(rootOpen);
    await settle();
    const afterRootReplacement = await evaluate(page, `({
      heading: document.querySelector('header h1')?.innerText.trim(),
      replacementVisible: document.body.innerText.includes('replacement root after review open'),
      reviewForeground: Boolean(document.querySelector('[data-review-workspace]')?.getClientRects().length),
      stalePrompt: document.body.innerText.includes(${JSON.stringify(rootRequest.request.prompt)}),
      actionUnavailable: document.body.innerText.includes('Action unavailable')
    })`);
    assert.deepEqual(afterRootReplacement, {
      heading: 'Workbench',
      replacementVisible: true,
      reviewForeground: false,
      stalePrompt: false,
      actionUnavailable: false,
    });
    observations.push({
      ordering: 'root replacement before held success',
      ...afterRootReplacement,
    });

    await page.send('Fetch.disable');
    fetchEnabled = false;
    const openPosts = network.filter(entry =>
      entry.method === 'POST' && entry.path === '/api/needs-you/review/open');
    assert.equal(openPosts.length, 7,
      'each explicit entry creates only its own real Review-open request, including the per-open same-request attempts');
    const proof = {
      browser: browserState.version.Browser,
      observations,
      openPosts: openPosts.map(({ body }) => JSON.parse(body)),
      sameRequestHandle: sameRequest.publication.record.requestHandle,
      retainedSubmissionPath: newest.framePath,
      deterministicDeferral: 'CDP Fetch response-stage continuation/failure; no timeout sleep is a race oracle',
    };
    writeEvidenceJson(output, 't004-review-open-races', proof);
    await saveRegressionProof(page, output, 't004-review-open-races', proof);
    output.results.push({
      case: 't004-review-open-races',
      pass: true,
      browser: browserState.version.Browser,
      observations,
      openPosts: openPosts.length,
    });
    assert.deepEqual(runtimeErrors, []);
  } finally {
    if (fetchEnabled && browserState) {
      await browserState.page.send('Fetch.disable').catch(() => {});
    }
    for (const publication of publications) publication.controller.abort();
    if (browserState) await cleanupBrowserDriver(browserState);
    if (fixture) await fixture.close({ removeRoot: fs.existsSync(fixture.root) });
    if (movedRoot) fs.rmSync(movedRoot, { recursive: true, force: true });
    await Promise.allSettled(publications.map(publication => publication.result));
    await board.close();
  }
});

test('T004 US4: Save as idea and Defer preserve literal unfiled and source-backed outcomes', {
  timeout: 180_000,
  concurrency: false,
}, async (context) => {
  if (!browserReady(context)) return;
  const output = evidence(context, 't004-save-as-idea-defer');
  const board = installEmptyBoard();
  const publications = [];
  let browserState;
  let fixture;
  let root;
  const runtimeErrors = [];
  const network = [];
  try {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t004-us4-'));
    const sourceIdea = createIdea(root, 820, 'source-backed-later-work');
    const sourceFile = path.join(root, ...sourceIdea.ideaPath.split('/'));
    const sourceBytes = fs.readFileSync(sourceFile);
    fixture = await createFixture(root);

    const saveRequest = requestFor(fixture, 'fact', { input: { kind: 'text' } });
    saveRequest.prompt = 'Choose only the literal unfiled intent to retain';
    const savePublication = await publish(fixture, saveRequest);
    publications.push(savePublication);
    const ordinaryRequest = requestFor(fixture, 'fact', { input: { kind: 'text' } });
    ordinaryRequest.prompt = 'Set this unfiled request aside without capture';
    const ordinaryPublication = await publish(fixture, ordinaryRequest);
    publications.push(ordinaryPublication);
    const sourceRequest = requestFor(fixture, 'fact', { input: { kind: 'text' } }, {
      kind: 'idea',
      ideaPath: sourceIdea.ideaPath,
    });
    sourceRequest.prompt = 'Defer this exact source-backed idea without duplication';
    const sourcePublication = await publish(fixture, sourceRequest);
    publications.push(sourcePublication);

    browserState = await startBrowser();
    const { page } = browserState;
    page.on('Runtime.exceptionThrown', event => runtimeErrors.push(event));
    page.on('Network.requestWillBeSent', event => {
      if (!event.request.url.startsWith(fixture.instance.url)) return;
      network.push({
        order:network.length + 1,
        method:event.request.method,
        path:new URL(event.request.url).pathname,
        body:event.request.postData ?? null,
      });
    });
    await navigate(page, fixture, 1440, 'light');

    const ideaPaths = () => fs.readdirSync(path.join(root, '.dude', 'ideas')).sort();
    const openRequest = async prompt => {
      await clickRailTab(page, 'needs');
      if (await evaluate(page, `Boolean(document.querySelector('[aria-label="Message actions"]'))`)) {
        await click(page, `[...document.querySelectorAll('[aria-label="Message actions"] button')].find(node => node.innerText.trim() === 'Inbox')`);
      }
      await click(page, `[...document.querySelectorAll('button')].find(node =>
        node.innerText.includes(${JSON.stringify(prompt)}) && node.getClientRects().length)`);
      await visible(page, prompt);
    };

    // Save as work item is entered through the selected current request.
    await openRequest(saveRequest.prompt);
    await click(page, button('Save as work item'));
    const savedIntent = '  Preserve\u00a0only this selected intent.\n\nKeep *literal* spacing.  ';
    await fill(page, field('Text to save'), savedIntent);
    assert.equal(await evaluate(page, `${field('Text to save')}.value`), savedIntent);
    await click(page, button('Save this text'));
    const saveResult = JSON.parse((await savePublication.result).textResultForLlm);
    assert.deepEqual({
      status:saveResult.status,
      acceptedAnswer:saveResult.acceptedAnswer,
      response:saveResult.response,
      capture:saveResult.capture,
      recognizes:saveResult.receipt.recognizes,
      scope:saveResult.receipt.scope,
    }, {
      status:'capture_intent',
      acceptedAnswer:false,
      response:null,
      capture:{ intent:savedIntent, continuation:'capture_only' },
      recognizes:'capture',
      scope:{ kind:'session' },
    });
    await visible(page, 'Awaiting acknowledgment');
    const deliveredCapture = fixture.provider.read().captures.find(
      item => item.receipt.receiptId === saveResult.receipt.receiptId,
    );
    assert.equal(deliveredCapture.intent, savedIntent);
    assert.equal(deliveredCapture.saved, false,
      'delivery through the original waiter is not a Saved result');
    assert.equal(fixture.sends.length, 0,
      'Save as work item returns through its selected waiter instead of sending ordinary chat');

    const ideasBeforeOwner = ideaPaths();
    const canonicalIdea = createIdea(root, 821, 'saved-literal-request-intent');
    write(root, canonicalIdea.ideaPath, [
      '---',
      'title: saved literal request intent',
      'slug: saved-literal-request-intent',
      'status: draft',
      'spec_path: ',
      '---',
      '',
      '## Idea',
      '',
      savedIntent,
      '',
    ].join('\n'));
    const canonicalFile = path.join(root, ...canonicalIdea.ideaPath.split('/'));
    const canonicalBytes = fs.readFileSync(canonicalFile);
    assert.deepEqual(ideaPaths(), [...ideasBeforeOwner, path.basename(canonicalIdea.ideaPath)].sort(),
      'the test-owned original owner creates exactly one canonical draft');
    assert.equal(canonicalBytes.toString('utf8').split(savedIntent).length - 1, 1,
      'the canonical draft retains the selected literal intent exactly once');
    const canonicalSource = {
      kind:'file',
      path:canonicalIdea.ideaPath,
      revision:hash(canonicalBytes),
    };
    const workReadsBeforeAck = network.filter(entry => entry.path === '/api/work-index').length;
    const saveAck = await acknowledge(
      fixture,
      saveResult.receipt,
      'applied',
      canonicalSource,
    );
    assert.equal(saveAck.saved, true);
    assert.deepEqual({
      path:saveAck.receipt.reread.canonicalIdeaPath,
      source:saveAck.receipt.reread.source,
      durable:saveAck.receipt.reread.durable,
    }, {
      path:canonicalIdea.ideaPath,
      source:canonicalSource,
      durable:true,
    }, 'the fixture owner acknowledgment contains the completed canonical reread');
    await visible(page, canonicalIdea.ideaPath);
    await until(
      () => network.filter(entry => entry.path === '/api/work-index').length > workReadsBeforeAck,
      'post-ack canonical work-index reread',
    );
    assert.equal(
      fixture.provider.read().captures.find(
        item => item.receipt.receiptId === saveResult.receipt.receiptId,
      )?.saved,
      true,
      'Saved presentation follows the current provider reread',
    );
    await saveRegressionProof(page, output, 'save-as-idea-owner-acknowledged', {
      fixtureOwnerSimulation:true,
      userOrAgentApproval:false,
      originalWaiter:saveResult,
      ownerAcknowledgment:saveAck,
      canonicalIdea:{ path:canonicalIdea.ideaPath, revision:canonicalSource.revision },
    });
    await clickRailTab(page, 'overview');
    await visible(page, 'saved literal request intent');
    assert.equal(await evaluate(page, `Boolean(document.querySelector(
      '[data-work-path="${canonicalIdea.ideaPath}"]'
    ))`), true, 'the owner-confirmed canonical draft is discoverable');

    // Ordinary Defer is a response, not intake.
    await openRequest(ordinaryRequest.prompt);
    await click(page, button('Defer'));
    await visible(page, 'This request is not saved');
    const ordinaryNote = '  Revisit this unfiled question later.\n\nDo not capture it.  ';
    await fill(page, field('Deferral note (optional)'), ordinaryNote);
    assert.equal(await evaluate(page, `${field('Deferral note (optional)')}.value`), ordinaryNote);
    const ideasBeforeOrdinaryDefer = ideaPaths();
    const capturesBeforeOrdinaryDefer = fixture.provider.read().captures.length;
    await click(page, button('Request deferral'));
    const ordinaryResult = JSON.parse((await ordinaryPublication.result).textResultForLlm);
    assert.deepEqual({
      status:ordinaryResult.status,
      acceptedAnswer:ordinaryResult.acceptedAnswer,
      response:ordinaryResult.response,
    }, {
      status:'awaiting_acknowledgment',
      acceptedAnswer:false,
      response:{ class:'fact', action:'defer', text:ordinaryNote },
    });
    await visible(page, 'Awaiting acknowledgment');
    const ordinaryAck = await acknowledge(
      fixture,
      ordinaryResult.receipt,
      'deferred',
      ordinaryRequest.source,
    );
    await visible(page, 'This deferral is not confirmed as durable. Nothing was saved as a work item');
    const ordinaryRecord = fixture.provider.read().requests.find(
      item => item.request.requestRef === ordinaryRequest.requestRef,
    );
    assert.deepEqual({
      phase:ordinaryRecord.phase,
      responseAction:ordinaryRecord.responseAction,
      durable:ordinaryRecord.durable,
      captures:fixture.provider.read().captures.length,
      ideas:ideaPaths(),
    }, {
      phase:'deferred',
      responseAction:'defer',
      durable:false,
      captures:capturesBeforeOrdinaryDefer,
      ideas:ideasBeforeOrdinaryDefer,
    });
    await saveRegressionProof(page, output, 'ordinary-defer-owner-acknowledged', {
      fixtureOwnerSimulation:true,
      userOrAgentApproval:false,
      originalWaiter:ordinaryResult,
      ownerAcknowledgment:ordinaryAck,
      durable:ordinaryRecord.durable,
    });

    // Source-backed Defer rereads the existing exact idea. The file, body,
    // canonical path count, and single earlier capture remain unchanged while
    // the durable owner disposition stays visible and discoverable.
    await openRequest(sourceRequest.prompt);
    await click(page, button('Defer'));
    await visible(page, 'Dude waits, and notes in the work item that you decide this later.');
    const sourceNote = '  Preserve this existing\u00a0idea and its context.\n\nNo duplicate.  ';
    await fill(page, field('Deferral note (optional)'), sourceNote);
    assert.equal(await evaluate(page, `${field('Deferral note (optional)')}.value`), sourceNote);
    const ideasBeforeSourceDefer = ideaPaths();
    const canonicalBeforeSourceDefer = fs.readFileSync(canonicalFile);
    await click(page, button('Request deferral'));
    const sourceResult = JSON.parse((await sourcePublication.result).textResultForLlm);
    assert.deepEqual({
      status:sourceResult.status,
      acceptedAnswer:sourceResult.acceptedAnswer,
      response:sourceResult.response,
      scope:sourceResult.receipt.scope,
    }, {
      status:'awaiting_acknowledgment',
      acceptedAnswer:false,
      response:{ class:'fact', action:'defer', text:sourceNote },
      scope:{ kind:'idea', ideaPath:sourceIdea.ideaPath },
    });
    const sourceAck = await acknowledge(
      fixture,
      sourceResult.receipt,
      'deferred',
      sourceRequest.source,
    );
    await visible(page, 'The owner recorded a source-backed deferral');
    const sourceRecord = fixture.provider.read().requests.find(
      item => item.request.requestRef === sourceRequest.requestRef,
    );
    assert.deepEqual({
      phase:sourceRecord.phase,
      responseAction:sourceRecord.responseAction,
      durable:sourceRecord.durable,
      rereadSource:sourceAck.receipt.reread.source,
      rereadDurable:sourceAck.receipt.reread.durable,
    }, {
      phase:'deferred',
      responseAction:'defer',
      durable:true,
      rereadSource:sourceRequest.source,
      rereadDurable:true,
    });
    assert.deepEqual(ideaPaths(), ideasBeforeSourceDefer,
      'source-backed deferral creates no duplicate canonical idea');
    assert.equal(fs.readFileSync(sourceFile).equals(sourceBytes), true,
      'source-backed deferral preserves the existing idea body');
    assert.equal(fs.readFileSync(canonicalFile).equals(canonicalBeforeSourceDefer), true,
      'source-backed deferral preserves the separately captured canonical draft');
    assert.equal(fixture.provider.read().captures.length, 1,
      'only the explicit Save as idea path created capture state');
    await saveRegressionProof(page, output, 'source-backed-defer-owner-acknowledged', {
      fixtureOwnerSimulation:true,
      userOrAgentApproval:false,
      originalWaiter:sourceResult,
      ownerAcknowledgment:sourceAck,
      source:{ path:sourceIdea.ideaPath, revision:sourceRequest.source.revision },
    });
    await clickRailTab(page, 'overview');
    await visible(page, 'source backed later work');
    const finalIdeaPaths = ideaPaths();
    assert.deepEqual(finalIdeaPaths, [
      path.basename(sourceIdea.ideaPath),
      path.basename(canonicalIdea.ideaPath),
    ].sort());
    assert.equal(await evaluate(page, `document.querySelectorAll(
      '[data-work-path="${sourceIdea.ideaPath}"]'
    ).length`), 1, 'the source-backed context remains discoverable exactly once');
    await saveRegressionProof(page, output, 'us4-final-discovery', {
      sourceIdea:sourceIdea.ideaPath,
      capturedIdea:canonicalIdea.ideaPath,
      ideaPaths:finalIdeaPaths,
    });

    assert.equal(network.filter(entry =>
      entry.method === 'POST' && entry.path === '/api/needs-you/capture-receipt').length, 1);
    assert.equal(network.filter(entry =>
      entry.method === 'POST' && entry.path === '/api/needs-you/capture').length, 1);
    assert.equal(network.filter(entry =>
      entry.method === 'POST' && entry.path === '/api/needs-you/respond').length, 2);
    assert.deepEqual(runtimeErrors, []);
    const proof = {
      browser:browserState.version.Browser,
      fixtureOwnerSimulation:true,
      userOrAgentApproval:false,
      literalIntent:savedIntent,
      canonicalIdea:{ path:canonicalIdea.ideaPath, revision:canonicalSource.revision },
      ordinaryDefer:{ response:ordinaryResult.response, acknowledgment:ordinaryAck.status, durable:false },
      sourceBackedDefer:{
        response:sourceResult.response,
        acknowledgment:sourceAck.status,
        durable:sourceRecord.durable,
        path:sourceIdea.ideaPath,
      },
      captures:fixture.provider.read().captures.length,
      ideaPaths:finalIdeaPaths,
      network,
    };
    writeEvidenceJson(output, 't004-us4-effects', proof);
    output.results.push({
      case:'t004-save-as-idea-and-defer',
      pass:true,
      browser:browserState.version.Browser,
      capturePosts:network.filter(entry => entry.path === '/api/needs-you/capture').length,
      responsePosts:network.filter(entry => entry.path === '/api/needs-you/respond').length,
      ideaPaths:finalIdeaPaths,
    });
  } finally {
    for (const publication of publications) publication.controller.abort();
    if (browserState) await cleanupBrowserDriver(browserState);
    if (fixture) await fixture.close({ removeRoot:fs.existsSync(fixture.root) });
    else if (root) fs.rmSync(root, { recursive:true, force:true });
    await Promise.allSettled(publications.map(publication => publication.result));
    board.close();
  }
});

test('T011 browser: complete finder, six owner forms, keyboard context, late reads, and uncertain delivery', {
  timeout: 300_000,
  concurrency: false,
}, async (context) => {
  if (!browserReady(context)) return;
  const output = evidence(context, 't011-work-and-forms');
  const board = installEmptyBoard();
  let browserState;
  let fixture;
  const runtimeErrors = [];
  const network = [];
  try {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t011-mixed-'));
    for (let index = 1; index <= 50; index += 1) {
      createIdea(root, index, `draft-${String(index).padStart(2, '0')}`);
    }
    const currentScope = createIdea(root, 51, 'current-feature', 'defined');
    createIdea(
      root,
      52,
      'completed-feature',
      'defined',
      '# Tasks\n\n- [x] T001@b2222222 Completed source instruction.\n',
    );
    const previewScope = createIdea(root, 53, 'design-feature', 'defined');
    const previewFields = createPreview(root, /** @type {any} */ (previewScope));
    createIdea(root, 54, 'resolved-without-implementation', 'resolved');
    fixture = await createFixture(root);
    browserState = await startBrowser();
    const { page } = browserState;
    page.on('Runtime.exceptionThrown', (event) => runtimeErrors.push(event));
    page.on('Network.requestWillBeSent', (event) => {
      network.push({
        method: event.request.method,
        url: event.request.url,
        body: event.request.postData ?? null,
      });
    });
    await navigate(page, fixture, 1440, 'light');
    const filterInput = `document.querySelector('input[aria-label="Filter work by number or title"]')`;
    const activeScope = () => evaluate(page, `[...document.querySelectorAll('[aria-label="Scope"] button')].find(b => b.getAttribute('aria-pressed') === 'true')?.textContent.trim()`);
    const clearSelection = async () => {
      await click(page, `document.querySelector('header [aria-label^="Find work"]')`);
      await click(page, button('Clear selection'));
    };

    // One complete Workbench includes every draft and keeps uncommitted lookup
    // state across ordinary view navigation.
    await until(() => evaluate(page, `document.querySelectorAll('[data-work-path]').length === 52`), '52 open records visible');
    await fill(page, filterInput, 'draft');
    await until(() => evaluate(page, `document.querySelectorAll('[data-work-path]').length === 50`), '50 filtered drafts');
    await evaluate(page, `document.querySelector('#dude-panel-overview').scrollTop = 640`);
    const entryScroll = await until(() => evaluate(page, `(() => {
      const top = document.querySelector('#dude-panel-overview')?.scrollTop || 0;
      return top > 0 ? { top } : null;
    })()`), 'scrolled workbench before navigation');
    const retainedScroll = entryScroll.top;
    const requestedScroll = entryScroll;
    await clickRailTab(page, 'needs');
    await clickRailTab(page, 'overview');
    assert.equal(await evaluate(page, `${filterInput}.value`), 'draft');
    const restoredScrollState = await until(() => evaluate(page, `(() => {
      const top = document.querySelector('#dude-panel-overview')?.scrollTop || 0;
      return top === ${entryScroll.top} ? { top } : null;
    })()`), 'retained workbench scroll position');
    assert.equal(restoredScrollState.top, entryScroll.top);

    const draftRow = '[data-work-path=".dude/ideas/030-draft-30.md"]';
    await evaluate(page, `document.querySelector(${JSON.stringify(draftRow)}).focus()`);
    await press(page, 'Enter');
    await visible(page, 'Captured');
    await clickRailTab(page, 'overview');
    assert.equal(await evaluate(page, `document.querySelector('[aria-current="true"][data-work-path]')?.getAttribute('data-work-path')`),
      '.dude/ideas/030-draft-30.md');
    await clearSelection();
    assert.equal(await evaluate(page, `${filterInput}.value`), '');
    assert.equal(await activeScope(), 'All');
    assert.equal(await evaluate(page, `document.querySelector('#dude-panel-overview').scrollTop`), 0);
    assert.equal(await evaluate(page, `document.activeElement === ${filterInput}`), true);

    await choose(page, 'Show', 'Closed');
    await until(() => evaluate(page, `document.querySelectorAll('[data-work-path]').length === 2`), '2 closed records');
    await click(page, `document.querySelector('[data-work-path=".dude/ideas/054-resolved-without-implementation.md"]')`);
    await visible(page, 'Closed without a definition package. Activity shows how it ended.');
    await clearSelection();
    await until(() => evaluate(page, `document.querySelectorAll('[data-work-path]').length === 54`), 'all 54 records');

    // A late A response cannot put A's instruction under B's identity.
    let pausedRefresh = null;
    page.on('Fetch.requestPaused', (event) => {
      if (event.request.url.endsWith('/api/refresh')) pausedRefresh = event;
    });
    await page.send('Fetch.enable', {
      patterns: [{ urlPattern: '*/api/refresh', requestStage: 'Response' }],
    });
    await click(page, `document.querySelector('[data-work-path=".dude/ideas/053-design-feature.md"]')`);
    await until(() => pausedRefresh, 'late Context A response');
    await clearSelection();
    await click(page, `document.querySelector('[data-work-path=".dude/ideas/051-current-feature.md"]')`);
    await visible(page, 'current feature');
    assert.equal(await evaluate(page, `document.querySelector('[role=tabpanel]:not([hidden])').innerText
      .includes('Current instruction for design-feature')`), false);
    await page.send('Fetch.continueRequest', { requestId: pausedRefresh.requestId });
    await page.send('Fetch.disable');
    await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Tasks'))`);
    await visible(page, 'Current instruction for current-feature');

    // Reopening the same selected feature from Workbench does not issue a duplicate orientation read.
    await clickRailTab(page, 'overview');
    const readsBeforeTab = network.filter(({ url }) => url.endsWith('/api/refresh')).length;
    await click(page, `document.querySelector('[data-work-path=".dude/ideas/051-current-feature.md"]')`);
    await until(() => evaluate(page, `document.querySelector('#dude-panel-context h1')?.innerText
      .includes('current feature')`), 'reopened FeatureView');
    assert.equal(network.filter(({ url }) => url.endsWith('/api/refresh')).length, readsBeforeTab);
    await clearSelection();
    await until(() => evaluate(page, `document.querySelectorAll('[data-work-path]').length === 54`), '54 records after clear');

    for (const theme of ['light', 'dark']) {
      for (const width of [360, 768, 1440]) {
        await viewport(page, width, /** @type {'light'|'dark'} */ (theme));
        assert.equal(await activeScope(), 'All');
        await audit(page, output, `work-finder-${width}-${theme}`);
      }
    }

    // Publish all six real classes. Inventory/history alone cannot create
    // these records, and selecting one stays within Inbox.
    const literal = '  第一\u00a0line\n\nKeep *literal* wording.  ';
    const requests = [
      requestFor(fixture, 'onboarding', {
        input: {
          kind: 'choice',
          options: [
            { id: 'capture', label: 'Capture one idea' },
            { id: 'define', label: 'Define existing intent' },
          ],
        },
      }),
      requestFor(fixture, 'fact', { input: { kind: 'text' } }),
      requestFor(fixture, 'manual_observation', {
        steps: ['Observe the host-only result.'],
        automationUnavailable: 'The embedded host cannot automate this subjective observation.',
        evidenceRequired: 'Describe the visible result.',
      }),
      requestFor(fixture, 'permission', {
        operation: 'fixture-only-exact-operation',
        targets: [{ target: 'fixture target A', revision: 'target-r1' }],
        consequences: 'Only fixture target A would change.',
        eligibility: 'The operation owner must revalidate every safety condition.',
        confirmation: 'Permit fixture A only',
      }),
      requestFor(fixture, 'scope_choice', {
        options: [
          { id: 'separate', label: 'Keep the scope separate', consequence: 'No unrelated work is reopened.' },
          { id: 'clarify', label: 'Discuss scope first', consequence: 'The owner waits for clarification.' },
        ],
      }),
      requestFor(fixture, 'preview', previewFields, {
        kind: 'feature',
        ideaPath: previewScope.ideaPath,
        specPath: previewScope.specPath,
      }),
    ];
    const pending = [];
    for (const request of requests) pending.push(await publish(fixture, request));
    assert.equal(fixture.provider.read().requests.length, 6,
      'ordinary blockers, inventory, and blank answers manufactured zero requests');
    await clickRailTab(page, 'needs');

    for (let requestIndex = 0; requestIndex < requests.length; requestIndex += 1) {
      const request = requests[requestIndex];
      const publication = pending[requestIndex];
      await click(page, `[...document.querySelectorAll('#dude-panel-needs [data-request-key]')].find((node) =>
        node.innerText.includes(${JSON.stringify(request.prompt)}) && node.getClientRects().length)`);
      await visible(page, request.prompt);
      await visible(page, 'Dude is waiting for this');
      assert.equal(await evaluate(page, `document.querySelector('#dude-panel-needs details.dude-perm-details').open`), false,
        'Technical details starts collapsed');
      await click(page, `document.querySelector('#dude-panel-needs details.dude-perm-details > summary')`);
      await visible(page, request.requestRef);
      if (request.class === 'permission') {
        await visible(page, `From ${request.owner}`);
        await visible(page, 'Action summary');
        await visible(page, request.fields.operation);
      }
      await click(page, `document.querySelector('#dude-panel-needs details.dude-perm-details > summary')`);
      assert.equal(await evaluate(page, `document.querySelector('nav[aria-label="Canvas"] [role=tab][aria-selected=true]')?.innerText.trim().split(/\\s+/)[0]`), 'Inbox');

      for (const theme of ['light', 'dark']) {
        for (const width of [360, 768, 1440]) {
          await viewport(page, width, /** @type {'light'|'dark'} */ (theme));
          await audit(page, output, `form-${request.class}-${width}-${theme}`);
        }
      }
      await viewport(page, 1440, 'light');

      if (request.class === 'preview') {
        assert.equal(await evaluate(page, `${button('Approve this revision')}.disabled`), true);
        assert.equal(await evaluate(page, `document.querySelectorAll('iframe').length`), 0,
          'preview selection does not auto-open Review');
        publication.controller.abort();
        const cancelled = JSON.parse((await publication.result).textResultForLlm);
        assert.equal(cancelled.status, 'cancelled');
        await click(page, `[...document.querySelectorAll('[aria-label="Message actions"] button')].find(node => node.innerText.trim() === 'Inbox')`);
        continue;
      }
      if (request.class === 'onboarding') {
        await choose(page, 'Your answer', 'Capture one idea');
      } else if (request.class === 'fact') {
        await fill(page, `document.querySelector('textarea[aria-label="Write your answer"]')`, literal);
      } else if (request.class === 'manual_observation') {
        await fill(page, `document.querySelector('textarea[aria-label="What you observed"]')`, literal);
      } else if (request.class === 'permission') {
        assert.equal(await evaluate(page, `Boolean(${field('Enter the exact confirmation')})`), false,
          'Canvas permission omits the literal confirmation input');
        assert.equal(await evaluate(page, `document.querySelector('#dude-panel-needs')?.innerText.includes('Required literal confirmation')`), false,
          'Canvas permission omits Required literal confirmation');
        assert.equal(await evaluate(page, `${field('I have reviewed what will change and approve this action.')}.getAttribute('aria-checked')`), 'false',
          'permission consent checkbox starts unchecked');
        await click(page, field('I have reviewed what will change and approve this action.'));
      } else {
        await choose(page, 'Alternative', 'Keep the scope separate');
        await click(page, `[...document.querySelectorAll('#dude-panel-needs details summary')].find(s => s.textContent.includes('Add a note'))`);
        await fill(page, `document.querySelector('textarea[aria-label="Add a note (optional)"]')`, literal);
      }

      const responsePostsBefore = network.filter(({ url }) => url.endsWith('/api/needs-you/respond')).length;
      await click(page, button(request.class === 'permission' ? 'Approve' : 'Send response'));
      await evaluate(page, `(${button(request.class === 'permission' ? 'Approve' : 'Send response')})?.click()`);
      const delivered = JSON.parse((await publication.result).textResultForLlm);
      assert.equal(delivered.status, 'awaiting_acknowledgment');
      assert.equal(
        network.filter(({ url }) => url.endsWith('/api/needs-you/respond')).length,
        responsePostsBefore + 1,
        'synchronous click guard permits one response POST',
      );
      if (['fact', 'manual_observation', 'scope_choice'].includes(request.class)) {
        assert.equal(delivered.response.text, literal);
      }
      if (request.class === 'onboarding') assert.equal(delivered.response.optionId, 'capture');
      if (request.class === 'permission') {
        assert.equal(delivered.response.confirmation, request.fields.confirmation);
        assert.deepEqual(delivered.response.targets, request.fields.targets);
      }
      await visible(page, 'Awaiting acknowledgment');
      const outcome = request.class === 'fact' ? 'accepted' : 'applied';
      await acknowledge(fixture, delivered.receipt, outcome, request.source);
      await visible(page, outcome === 'accepted'
        ? 'The owner accepted this response' : 'The owner confirmed application');
      await click(page, `[...document.querySelectorAll('[aria-label="Message actions"] button')].find(node => node.innerText.trim() === 'Inbox')`);
    }

    // Simulate a response that reached the provider but whose HTTP response was lost.
    const uncertainRequest = requestFor(fixture, 'fact', { input: { kind: 'text' } });
    uncertainRequest.prompt = 'Response whose HTTP result is lost';
    const uncertain = await publish(fixture, uncertainRequest);
    await click(page, `[...document.querySelectorAll('#dude-panel-needs [data-request-key]')].find((node) =>
      node.innerText.includes('Response whose HTTP result is lost') && node.getClientRects().length)`);
    await fill(page, `document.querySelector('textarea[aria-label="Write your answer"]')`, literal);
    let pausedResponse = null;
    page.on('Fetch.requestPaused', (event) => {
      if (event.request.url.endsWith('/api/needs-you/respond')) pausedResponse = event;
    });
    await page.send('Fetch.enable', {
      patterns: [{ urlPattern: '*/api/needs-you/respond', requestStage: 'Response' }],
    });
    const uncertainPostsBefore = network.filter(({ url }) => url.endsWith('/api/needs-you/respond')).length;
    await click(page, button('Send response'));
    await until(() => pausedResponse, 'held response after provider delivery');
    const uncertainTool = JSON.parse((await uncertain.result).textResultForLlm);
    assert.equal(uncertainTool.response.text, literal);
    await page.send('Fetch.failRequest', {
      requestId: pausedResponse.requestId,
      errorReason: 'ConnectionReset',
    });
    await page.send('Fetch.disable');
    await visible(page, 'Awaiting acknowledgment');
    await click(page, `document.querySelector('[aria-label="Refresh"]')`);
    await visible(page, 'Awaiting acknowledgment');
    assert.equal(
      network.filter(({ url }) => url.endsWith('/api/needs-you/respond')).length,
      uncertainPostsBefore + 1,
      'lost HTTP result is reconciled without automatic resubmission',
    );
    await acknowledge(fixture, uncertainTool.receipt, 'declined', uncertainRequest.source);
    await visible(page, 'The owner declined this response');

    assert.deepEqual(runtimeErrors, []);
    assert.equal(fixture.instance.eventClients.size, 1);
    const origins = new Set(network.filter(({ url }) => /^https?:/.test(url)).map(({ url }) => new URL(url).origin));
    assert.deepEqual([...origins], [new URL(fixture.instance.url).origin]);
    const paths = network.filter(({ url }) => /^https?:/.test(url)).map(({ url }) => new URL(url).pathname);
    assert.equal(paths.some((value) => /(?:acknowledge|answer|approval|command|workflow|task-write)/i.test(value)), false,
      'browser invokes no protected workflow mutation or owner acknowledgment route');
    output.results.push({
      case: 'finder-forms-races',
      pass: true,
      retainedScroll,
      finderScrollOrdering: {
        requested: requestedScroll,
        beforeEntry: entryScroll,
        afterReturn: restoredScrollState,
      },
      browser: browserState.version.Browser,
      responsePosts: paths.filter((value) => value === '/api/needs-you/respond').length,
      requestCount: fixture.provider.read().requests.length,
    });
  } finally {
    if (fixture) await fixture.close();
    if (browserState) {
      await cleanupBrowserDriver(browserState);
    }
    await board.close();
  }
});

test('T011 browser: mounted Review seals a real PNG once, acknowledges, preserves history, and requires fresh approval', {
  timeout: 300_000,
  concurrency: false,
}, async (context) => {
  if (!browserReady(context)) return;
  const output = evidence(context, 't011-review');
  const board = installEmptyBoard();
  let browserState;
  const fixtures = [];
  const runtimeErrors = [];
  const network = [];
  const geometryFindings = [];
  const stateFindings = [];
  const mobileToolbar = [];
  try {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t011-review-'));
    createIdea(root, 1, 'draft-without-review');
    const feature = createIdea(root, 2, 'review-feature', 'defined');
    const browsingFeature = createIdea(root, 3, 'history-browsing-context', 'defined');
    const preview = createPreview(root, /** @type {any} */ (feature));
    const fixture = await createFixture(root);
    fixtures.push(fixture);
    // Match the production compositor and sRGB path; disabling GPU only in
    // its owner reference changes Windows text-edge rasterization.
    browserState = await startBrowser(1, false, true);
    const { page } = browserState;
    page.on('Runtime.exceptionThrown', (event) => runtimeErrors.push(event));
    page.on('Network.requestWillBeSent', (event) => {
      network.push({
        method: event.request.method,
        url: event.request.url,
        body: event.request.postData ?? null,
      });
    });

    const scope = {
      kind: 'feature',
      ideaPath: feature.ideaPath,
      specPath: feature.specPath,
    };
    const feedbackRequest = requestFor(fixture, 'preview', preview, scope);
    feedbackRequest.prompt = 'Annotate the exact current revision';
    const feedback = await publish(fixture, feedbackRequest);
    const otherRequest = requestFor(fixture, 'preview', preview, scope);
    otherRequest.prompt = 'Independent second preview request';
    const other = await publish(fixture, otherRequest);

    await navigate(page, fixture, 1440, 'light');
    await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
    await visible(page, 'Open in Review');
    assert.equal(await evaluate(page, `document.querySelectorAll('iframe').length`), 0);
    await click(page, button('Open in Review'));
    await visible(page, 'Annotate the exact current revision');
    assert.equal(await evaluate(page, `document.querySelectorAll('[data-review-workspace]').length`), 0,
      'multiple current matches route to explicit request choice instead of auto-selecting');
    await click(page, `[...document.querySelectorAll('#dude-panel-needs [data-request-key]')].find((node) =>
      node.innerText.includes('Annotate the exact current revision') && node.getClientRects().length)`);
    await click(page, button('Open in Review'));
    await reviewPlays(page, 'mounted production Review engine');

    // 100: in Play a tool pauses first, so it says that instead of its shortcut.
    const toolbarControlNames = [
      'Move tools', 'Pause & capture this screen (P)',
      ...['Select', 'Comment', 'Box', 'Circle', 'Arrow', 'Line', 'Highlight'].map(name => `${name}, pauses first`),
      'Undo on this screen', 'Redo on this screen', 'Switch tools to horizontal',
    ];
    const workflowControlNames = ['Save markup', 'Comments (0)', 'Send annotations'];
    for (const theme of ['light', 'dark']) {
      for (const width of [360, 768, 1440]) {
        await viewport(page, width, /** @type {'light'|'dark'} */ (theme));
        await audit(page, output, `live-review-${width}-${theme}`, geometryFindings);
        if (width === 360) {
          // Arrange: drawing tools stay in the marked floating palette;
          // workflow actions remain in their separate command row.
          const before = await reviewToolbarSnapshot(page);

          // Act: traverse the toolbar in its rendered order, with Undo and
          // Redo focusable while they are off.
          const rovingOrder = before.toolbar.buttons.map(({ name }) => name);
          assert.deepEqual(before.toolbar.buttons.filter(({ disabled }) => disabled).map(({ name }) => name), ['Undo on this screen', 'Redo on this screen']);
          await evaluate(page, `document.querySelector('[aria-label="Select, pauses first"]').focus()`);
          const traversed = [];
          for (let index = 0; index < rovingOrder.length; index += 1) {
            traversed.push(await evaluate(page, `document.activeElement?.getAttribute('aria-label')
              || document.activeElement?.innerText.trim()`));
            await press(page, 'ArrowDown');
          }
          const wrappedFocus = await evaluate(page, `document.activeElement?.getAttribute('aria-label')
            || document.activeElement?.innerText.trim()`);

          // Assert: target sizing and each individual bound use clientWidth,
          // not the wider innerWidth or only a page-overflow proxy.
          assert.deepEqual(before.controls.map(({ name }) => name), toolbarControlNames);
          assert.deepEqual(before.workflow.map(({ name }) => name), workflowControlNames);
          assert.deepEqual(before.workflow.filter(({ missing, inPalette }) => missing || inPalette), [],
            `${theme} workflow actions remain present outside the floating palette`);
          assert.deepEqual(
            { marker: before.palette.marker, role: before.toolbar.role,
              label: before.toolbar.label, orientation: before.toolbar.orientation },
            { marker: true, role: 'toolbar', label: 'Annotation tools', orientation: 'vertical' },
            `${theme} default floating tool semantics are explicitly vertical`,
          );
          assert.deepEqual(traversed, rovingOrder);
          assert.equal(wrappedFocus, 'Select, pauses first',
            `${theme} vertical toolbar ArrowDown navigation wraps to its first control`,
          );
          assert.deepEqual(
            before.controls.filter(({ x, y, right, bottom, width: controlWidth, height }) => (
              x < before.palette.x - 1 || y < before.palette.y - 1
              || right > before.palette.right + 1 || bottom > before.palette.bottom + 1
              || x < -1 || y < -1 || right > before.clientWidth + 1
              || bottom > before.clientHeight + 1 || controlWidth < 24 || height < 24
            )),
            [],
            `${theme} 360px drawing tools fit both the palette and visible viewport at 24px minimum`,
          );
          assert.ok(before.frame.width > 0 && before.palette.right <= before.clientWidth - before.frame.width + 1,
            `${theme} the palette has a lane of its own beside the mock`);
          mobileToolbar.push({ theme, before, traversed, wrappedFocus });
        }
      }
    }
    await viewport(page, 1440, 'light');
    // The last tool pauses, and only then is it selected. The locked screen keeps the size it was played in.
    const played = await reviewToolbarSnapshot(page);
    assert.equal(await evaluate(page, `document.querySelectorAll('[data-review-tools] [aria-pressed="true"]').length`), 0, 'no tool is selected in Play');
    await click(page, `document.querySelector('[aria-label="Highlight, pauses first"]')`);
    await until(() => evaluate(page, `document.querySelector('[aria-label="Highlight (H)"]')
      ?.getAttribute('aria-pressed') === 'true'`), 'Highlight pauses first, then is selected', 60_000);
    assert.deepEqual((await reviewToolbarSnapshot(page)).frame, played.frame);
    const frameWidth = await evaluate(page, `document.querySelector('.dude-review-frame').clientWidth`);
    await click(page, `document.querySelector('[aria-label="Box (B)"]')`);
    await openReviewDetails(page);
    await click(page, button('Add at center'));
    await click(page, button('Comments (1)'));
    const literal = '  第一\u00a0comment\n\nKeep `literal` markup.  ';
    await fill(page, field('Comment (optional)'), literal);
    await until(() => evaluate(page, `${field('Comment (optional)')}.value === ${JSON.stringify(literal)}`), 'rendered literal comment');
    const expectedCaret = { start: 3, end: 24, direction: 'backward' };
    assert.ok(expectedCaret.start >= 0 && expectedCaret.end <= literal.length
      && expectedCaret.start < expectedCaret.end, 'backward caret fixture is a bounded non-collapsed range');
    await evaluate(page, `(() => {
      const node = ${field('Comment (optional)')};
      node.focus();
      node.setSelectionRange(${expectedCaret.start}, ${expectedCaret.end}, ${JSON.stringify(expectedCaret.direction)});
      node.dispatchEvent(new Event('select', { bubbles: true }));
    })()`);
    await evaluate(page, `new Promise((resolve) => requestAnimationFrame(() =>
      Promise.resolve().then(() => requestAnimationFrame(resolve))))`);
    const caretBefore = await evaluate(page, `({
      start: ${field('Comment (optional)')}.selectionStart,
      end: ${field('Comment (optional)')}.selectionEnd,
      direction: ${field('Comment (optional)')}.selectionDirection
    })`);
    assert.deepEqual(caretBefore, expectedCaret);
    await click(page, `document.querySelector('[aria-label="Close comments"]')`);
    assert.equal(await evaluate(page, `document.querySelector('.dude-review-frame').clientWidth`), frameWidth,
      'overlay drawer does not resize the reviewed source frame');

    const workIndexBeforeSave = network.filter(({ url }) => url.endsWith('/api/work-index')).length;
    const workingSave = await saveWorkingMarkup(page, network, output);
    await markupSaved(page);
    await until(() => fixture.provider.read().requests.find((item) => (
      item.request.requestRef === feedbackRequest.requestRef && !item.reviewing
    )), 'provider save completion');
    const liveReviewRecord = fixture.provider.read().requests.find(
      (item) => item.request.requestRef === feedbackRequest.requestRef,
    );
    const savedWorking = JSON.parse(fs.readFileSync(path.join(
      root,
      ...path.posix.dirname(feature.specPath).split('/'),
      'reviews',
      liveReviewRecord.reviewSubmissionId,
      'working.json',
    ), 'utf8'));
    const savedCaret = savedWorking.state.caret
      ? {
        start: savedWorking.state.caret.start,
        end: savedWorking.state.caret.end,
        direction: savedWorking.state.caret.direction,
      }
      : null;
    if (!savedCaret || savedCaret.start !== caretBefore.start || savedCaret.end !== caretBefore.end
      || savedCaret.direction !== caretBefore.direction) {
      stateFindings.push({
        case: `comment caret in ${workingSave.path} working save`,
        expected: caretBefore,
        actual: savedCaret,
      });
    }
    assert.equal(
      network.filter(({ url }) => url.endsWith('/api/work-index')).length,
      workIndexBeforeSave,
      'a Needs You autosave hint does not trigger a full work-index scan',
    );

    await click(page, button('Back'));
    const returnFocus = () => observeRuntime(page, `(() => {
      const node = document.activeElement;
      return {tag:node?.tagName, text:node?.innerText.trim(), id:node?.id,
        hasFocus:document.hasFocus(), visible:document.visibilityState,
        reviewVisible:Boolean(document.querySelector('[data-review-workspace]')?.getClientRects().length)};
    })()`);
    const immediateReturnFocus = await returnFocus();
    await until(() => evaluate(page, `['Open in Review', 'Inbox'].includes(
      document.activeElement?.innerText.trim()
    )`), 'scheduled Back focus restoration');
    await settleFocusPaint(page);
    const framedReturnFocus = await returnFocus();
    writeEvidenceJson(output, 'back-return-focus', { immediate: immediateReturnFocus, postFrame: framedReturnFocus });
    assert.equal(framedReturnFocus.hasFocus, true, 'the returned document receives native focus');
    assert.ok(['Open in Review', 'Inbox'].includes(framedReturnFocus.text),
      'Back restores the exact entry control or its stable Inbox fallback');
    await click(page, button('Open in Review'));
    await visible(page, 'Comments (1)');
    // Review comes back as it was left, on its locked screen.
    await click(page, button('Comments (1)'));
    const restoredCaret = await until(() => evaluate(page, `(() => {
      const node = ${field('Comment (optional)')};
      if (!node || node.disabled || document.activeElement !== node) return null;
      return { start: node.selectionStart, end: node.selectionEnd, direction: node.selectionDirection };
    })()`), 'comment field with its restored backward range');
    if (restoredCaret.start !== caretBefore.start || restoredCaret.end !== caretBefore.end
      || restoredCaret.direction !== caretBefore.direction) {
      stateFindings.push({
        case: 'comment caret after unchanged-source Back and reopen',
        expected: caretBefore,
        actual: restoredCaret,
      });
    }
    await click(page, `document.querySelector('[aria-label="Close comments"]')`);

    for (const [tool, shortcut] of [
      ['Circle', 'O'],
      ['Arrow', 'A'],
      ['Line', 'L'],
      ['Highlight', 'H'],
    ]) {
      await click(page, `document.querySelector('[aria-label="${tool} (${shortcut})"]')`);
      await openReviewDetails(page);
      await click(page, button('Add at center'));
    }
    await click(page, `document.querySelector('[aria-label="Undo on this screen"]')`);
    await visible(page, 'Comments (4)');
    await click(page, `document.querySelector('[aria-label="Redo on this screen"]')`);
    await visible(page, 'Comments (5)');
    await openReviewDetails(page);
    await until(() => evaluate(page, `Boolean(${field('Choose an element')})`),
      'disclosed element chooser');
    await choose(page, 'Choose an element', 'Preserve the current user wording.');
    await click(page, button('Add comment'));
    await fill(page, field('Comment (optional)'), 'Make the selected copy clearer.');
    await fill(page, field('Suggested replacement text'), 'Preserve this exact replacement.');
    await fill(page, field('Suggested style change'), 'Keep body-sized instructions.');
    await fill(page, field('X1'), '70');
    await press(page, 'Tab');
    await click(page, `document.querySelector('[aria-label="Close comments"]')`);
    await visible(page, 'Comments (6)');

    // Return keeps the locked screen and its markup.
    await click(page, button('Back'));
    await click(page, button('Open in Review'));
    await visible(page, 'Comments (6)');
    await audit(page, output, 'locked-screen-retains-markup');

    // Re-enter this still-current Review from Inbox while Context browses
    // a different feature. History belongs to the request scope, not selection.
    await click(page, button('Back'));
    await click(page, `document.querySelector('header [aria-label^="Find work"]')`);
    await click(page, button('Clear selection'));
    await click(page, `document.querySelector('[data-work-path="${browsingFeature.ideaPath}"]')`);
    await until(() => evaluate(page, `document.querySelector('#dude-panel-context h1')?.textContent.includes('003')`), 'browsing feature loaded');
    await clickRailTab(page, 'needs');
    await visible(page, feedbackRequest.prompt);
    await click(page, button('Open in Review'));
    await visible(page, 'Comments (6)');

    // Seal through the real capture process, and verify one typed text+PNG
    // result reaches the original waiter.
    const paletteHomeGeometry = await evaluate(page, `(() => {
      const frame = document.querySelector('.dude-review-frame').getBoundingClientRect();
      const palette = document.querySelector('[data-review-tools]').getBoundingClientRect();
      return {
        frame: frame.toJSON(),
        palette: palette.toJSON(),
        offset: document.querySelector('[data-review-tools]')
          .getAttribute('data-review-tools-offset'),
        clientWidth: document.documentElement.clientWidth,
        clientHeight: document.documentElement.clientHeight,
        deviceScale: devicePixelRatio,
      };
    })()`);
    assert.equal(paletteHomeGeometry.offset, '0,0');
    const ownerHomeCapture = await page.send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: false,
    });
    const ownerAtHome = Buffer.from(ownerHomeCapture.data, 'base64');
    fs.writeFileSync(path.join(output.directory, 'review-send-owner-palette-home.png'), ownerAtHome);
    const ownerHomeDecoded = decodePng(ownerAtHome);
    const ownerScale = {
      x: ownerHomeDecoded.width / paletteHomeGeometry.clientWidth,
      y: ownerHomeDecoded.height / paletteHomeGeometry.clientHeight,
    };
    const rgba = (decoded, x, y) => {
      const px = Math.max(0, Math.min(decoded.width - 1, Math.round(x)));
      const py = Math.max(0, Math.min(decoded.height - 1, Math.round(y)));
      return [...decoded.pixels.subarray((py * decoded.width + px) * 4,
        (py * decoded.width + px) * 4 + 4)];
    };

    // Park with the non-drag pointer path. At its default spot the palette
    // has a lane of its own, so the home screenshot is the source-only
    // reference for the footprint where both the moved palette and its
    // adjacent popup will later be visible.
    const captureGrip = `document.querySelector('[data-review-tools-grip]')`;
    const captureMenu = `document.querySelector('[data-review-tools-menu]')`;
    const captureMenuItem = label => `[...document.querySelectorAll(
      '[data-review-tools-menu] [role="menuitem"]'
    )].find(node => node.textContent.trim() === ${JSON.stringify(label)})`;
    await clickAtCurrentPosition(page, captureGrip);
    await until(() => evaluate(page, `Boolean(${captureMenu}?.getClientRects().length)`),
      'capture position menu opened');
    await until(() => evaluate(page, `document.getAnimations()
      .filter(animation => Number.isFinite(animation.effect?.getComputedTiming().endTime))
      .every(animation => animation.playState === 'finished' || animation.playState === 'idle')`),
    'capture position menu motion');
    await clickAtCurrentPosition(page, captureMenuItem('Bottom right'));
    await until(() => evaluate(page, `!${captureMenu}?.getClientRects().length`),
      'capture position menu selected');
    await evaluate(page,
      'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    const paletteOwnerGeometry = await evaluate(page, `(() => {
      const frame = document.querySelector('.dude-review-frame').getBoundingClientRect();
      const node = document.querySelector('[data-review-tools]');
      const palette = node.getBoundingClientRect();
      const stage = node.parentElement;
      return {
        frame:frame.toJSON(),
        palette:palette.toJSON(),
        offset:node.getAttribute('data-review-tools-offset'),
        expectedOffset:[
          Math.floor(Math.max(stage.clientWidth - node.offsetLeft - node.offsetWidth, 0)),
          Math.floor(Math.max(stage.clientHeight - node.offsetTop - node.offsetHeight, 0)),
        ].join(','),
        clientWidth:document.documentElement.clientWidth,
        clientHeight:document.documentElement.clientHeight,
        deviceScale:devicePixelRatio,
      };
    })()`);
    assert.deepEqual(paletteOwnerGeometry.frame, paletteHomeGeometry.frame,
      'parking the palette over the mock leaves the capture frame byte-identical');
    assert.equal(paletteOwnerGeometry.offset, paletteOwnerGeometry.expectedOffset,
      'Bottom right uses the exact layout-derived clamp limits');
    const channelDistance = (left, right) => Math.max(...left.slice(0, 3)
      .map((channel, index) => Math.abs(channel - right[index])));
    const responsePostsBefore = network.filter(({ url }) => url.endsWith('/api/needs-you/respond')).length;
    let observedToolResult = null;
    let observedToolError = null;
    feedback.result.then(
      result => { observedToolResult = result; },
      error => { observedToolError = error; },
    );
    const sendStartedAt = Date.now();
    await sendAnnotations(page);
    await evaluate(page, `(${button('Send annotations')})?.click()`);
    await clickAtCurrentPosition(page, captureGrip);
    await until(() => evaluate(page, `${captureGrip}.getAttribute('aria-expanded') === 'true'
      && Boolean(${captureMenu}?.getClientRects().length)`), 'capture menu reopened during seal');
    const menuReopenedAt = Date.now();
    assert.equal(observedToolResult, null,
      'the real capture must still be pending when the popup exclusion screenshot is taken');
    assert.equal(observedToolError, null);
    await until(() => evaluate(page, `document.getAnimations()
      .filter(animation => Number.isFinite(animation.effect?.getComputedTiming().endTime))
      .every(animation => animation.playState === 'finished' || animation.playState === 'idle')`),
    'capture popup motion during seal');
    await evaluate(page,
      'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    const paletteMenuOwnerGeometry = await evaluate(page, `(() => ({
      frame:document.querySelector('.dude-review-frame').getBoundingClientRect().toJSON(),
      palette:document.querySelector('[data-review-tools]').getBoundingClientRect().toJSON(),
      menu:${captureMenu}.getBoundingClientRect().toJSON(),
      gripExpanded:${captureGrip}.getAttribute('aria-expanded'),
    }))()`);
    // The progress line takes its own row, so the pinned frame only moves down by it.
    const progressRow = paletteMenuOwnerGeometry.frame.top - paletteHomeGeometry.frame.top;
    assert.ok(progressRow > 0 && Number.isInteger(progressRow), `the frame moves by whole pixels: ${progressRow}`);
    assert.deepEqual([paletteMenuOwnerGeometry.frame.left, paletteMenuOwnerGeometry.frame.width, paletteMenuOwnerGeometry.frame.height],
      [paletteHomeGeometry.frame.left, paletteHomeGeometry.frame.width, paletteHomeGeometry.frame.height]);
    assert.equal(paletteMenuOwnerGeometry.gripExpanded, 'true');
    const ownerCapture = await page.send('Page.captureScreenshot', {
      format:'png',
      captureBeyondViewport:false,
    });
    const ownerWithPaletteMenu = Buffer.from(ownerCapture.data, 'base64');
    fs.writeFileSync(
      path.join(output.directory, 'review-send-owner-with-palette-menu.png'),
      ownerWithPaletteMenu,
    );
    const ownerDecoded = decodePng(ownerWithPaletteMenu);
    const toolResult = await feedback.result;
    const deliveredAt = Date.now();
    assert.equal(await evaluate(page, `${captureGrip}.getAttribute('aria-expanded')`), 'true',
      'the popup remains open through real PNG delivery');
    const delivered = JSON.parse(toolResult.textResultForLlm);
    assert.equal(delivered.status, 'awaiting_acknowledgment');
    assert.equal(delivered.response.action, 'annotations');
    assert.equal(toolResult.binaryResultsForLlm.length, 1);
    assert.equal(toolResult.binaryResultsForLlm[0].mimeType, 'image/png');
    const binaryData = toolResult.binaryResultsForLlm[0].data;
    const png = Buffer.isBuffer(binaryData)
      ? binaryData
      : typeof binaryData === 'string'
        ? Buffer.from(binaryData, 'base64')
        : Buffer.from(binaryData);
    assert.ok(png.length > 1_000);
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    fs.writeFileSync(path.join(output.directory, 'review-send-delivered.png'), png);
    const decodedPng = decodePng(png);
    const pngScale = {
      x:decodedPng.width / paletteOwnerGeometry.frame.width,
      y:decodedPng.height / paletteOwnerGeometry.frame.height,
    };
    const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
    const sourceNeighborhoodSpread = (x, y) => {
      const pixels = [];
      const centerX = Math.round(x * ownerScale.x);
      const centerY = Math.round(y * ownerScale.y);
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
        pixels.push(rgba(ownerHomeDecoded, centerX + dx, centerY + dy));
      }
      return Math.max(...pixels.flatMap((left, index) => (
        pixels.slice(index + 1).map(right => channelDistance(left, right))
      )));
    };
    const stableSourceErrorLimit = 8;
    const assertStableSourceBound = (name, samples) => {
      assert.ok(samples.length > 0, `${name}: the stable-source bound needs a selected pixel`);
      const maximum = Math.max(...samples.map(sample => sample.distanceToMock));
      assert.ok(maximum <= stableSourceErrorLimit,
        `${name}: every flat-painted distinguishing pixel must remain within ${
          stableSourceErrorLimit} channel levels of its source; maximum was ${maximum}`);
      return maximum;
    };

    // Arrange: this translucent-contamination control satisfies the relative
    // classifier (it is closer to source than chrome) but is far from source.
    const syntheticContamination = {
      source:[255, 255, 255, 255],
      chrome:[66, 66, 66, 255],
      delivered:[200, 200, 200, 255],
    };
    syntheticContamination.distanceToMock = channelDistance(
      syntheticContamination.delivered,
      syntheticContamination.source,
    );
    syntheticContamination.distanceToChrome = channelDistance(
      syntheticContamination.delivered,
      syntheticContamination.chrome,
    );
    syntheticContamination.distanceAdvantage = syntheticContamination.distanceToChrome
      - syntheticContamination.distanceToMock;
    syntheticContamination.followingChrome = syntheticContamination.distanceToChrome
      <= stableSourceErrorLimit;

    // Act: exercise the same absolute helper used for the delivered PNG.
    let syntheticBoundFailure = null;
    try {
      assertStableSourceBound('synthetic translucent chrome', [syntheticContamination]);
    } catch (error) {
      syntheticBoundFailure = {name:error.name, message:error.message};
    }

    // Assert: the former relative-only oracle would pass this pixel, while the
    // restored measured eight-level source bound must reject it.
    assert.deepEqual({
      distanceToMock:syntheticContamination.distanceToMock,
      distanceToChrome:syntheticContamination.distanceToChrome,
      distanceAdvantage:syntheticContamination.distanceAdvantage,
      followingChrome:syntheticContamination.followingChrome,
    }, {
      distanceToMock:55,
      distanceToChrome:134,
      distanceAdvantage:79,
      followingChrome:false,
    });
    assert.ok(syntheticBoundFailure,
      'the stable-source oracle must reject synthetic translucent chrome contamination');
    assert.match(syntheticBoundFailure.message, /within 8 channel levels.+maximum was 55/);
    const syntheticCaptureFalsification = {
      ...syntheticContamination,
      priorRelativeOraclePasses:syntheticContamination.distanceAdvantage > 0
        && !syntheticContamination.followingChrome,
      absoluteSourceBound:stableSourceErrorLimit,
      rejectedByAbsoluteBound:true,
      failure:syntheticBoundFailure,
    };
    const judgeSurface = (name, box) => {
      const samples = [];
      for (let y = Math.ceil(box.top) + 3; y < box.bottom - 3; y += 2) {
        for (let x = Math.ceil(box.left) + 3; x < box.right - 3; x += 2) {
          const relative = {
            x:x - paletteMenuOwnerGeometry.frame.left,
            y:y - paletteMenuOwnerGeometry.frame.top,
          };
          if (relative.x < 1 || relative.y < 1
            || relative.x >= paletteOwnerGeometry.frame.width - 1
            || relative.y >= paletteOwnerGeometry.frame.height - 1) continue;
          const home = rgba(ownerHomeDecoded, x * ownerScale.x, (y - progressRow) * ownerScale.y);
          const open = rgba(ownerDecoded, x * ownerScale.x, y * ownerScale.y);
          const chromeDistance = channelDistance(home, open);
          if (chromeDistance <= 40) continue;
          const deliveredPixel = rgba(
            decodedPng,
            relative.x * pngScale.x,
            relative.y * pngScale.y,
          );
          const distanceToMock = channelDistance(deliveredPixel, home);
          const distanceToChrome = channelDistance(deliveredPixel, open);
          samples.push({
            x,
            y,
            relative,
            home,
            open,
            delivered:deliveredPixel,
            chromeDistance,
            sourceNeighborhoodSpread:sourceNeighborhoodSpread(x, y - progressRow),
            distanceToMock,
            distanceToChrome,
            distanceAdvantage:distanceToChrome - distanceToMock,
          });
        }
      }
      const stable = samples.filter(sample => sample.sourceNeighborhoodSpread <= 2);
      const result = {
        name,
        distinguishingSamples:samples.length,
        stableSourceSamples:stable.length,
        unstableEdgeSamplesExcluded:samples.length - stable.length,
        stableCloserToMock:stable.filter(sample => sample.distanceAdvantage > 0).length,
        stableFollowingChrome:stable.filter(
          sample => sample.distanceToChrome <= stableSourceErrorLimit,
        ).length,
        stableSourceErrorLimit,
        minimumStableDistanceAdvantage:Math.min(...stable.map(sample => sample.distanceAdvantage)),
        meanStableDistanceToMock:mean(stable.map(sample => sample.distanceToMock)),
        meanStableDistanceToChrome:mean(stable.map(sample => sample.distanceToChrome)),
        maximumStableDistanceToMock:assertStableSourceBound(name, stable),
        strongestStable:stable.slice()
          .sort((left, right) => right.chromeDistance - left.chromeDistance)[0],
      };
      assert.ok(result.distinguishingSamples > 50 && result.stableSourceSamples > 50,
        `${name}: calibrated exclusion needs at least 50 distinguishing and flat-painted samples`);
      assert.equal(result.stableCloserToMock, result.stableSourceSamples,
        `${name}: every flat-painted distinguishing pixel must be closer to mock than visible chrome`);
      assert.ok(result.minimumStableDistanceAdvantage > 0,
        `${name}: stable source classification must have a positive per-sample margin`);
      assert.equal(result.stableFollowingChrome, 0,
        `${name}: no flat-painted distinguishing pixel may follow the visible surface`);
      return result;
    };
    const chromeExclusion = {
      palette:judgeSurface('palette', paletteMenuOwnerGeometry.palette),
      menu:judgeSurface('menu', paletteMenuOwnerGeometry.menu),
    };

    // Align the independent fresh-render PNG with a text-bearing region that
    // neither visible surface touches. Exact equality is intentionally not the
    // oracle: the matched compositor still permits the existing two-level
    // channel rounding bound. The correct origin must also be the unique
    // nearest physical-pixel offset.
    const control = [];
    for (let y = 40; y < 80; y += 1) for (let x = 100; x < 340; x += 1) {
      const absolute = {
        x:paletteOwnerGeometry.frame.left + x,
        y:paletteOwnerGeometry.frame.top + y,
      };
      control.push({absolute, relative:{x, y}});
    }
    const controlAtOffset = (dx, dy) => {
      const distances = control.map(({absolute, relative}) => {
        const sourcePixel = rgba(
          ownerHomeDecoded,
          absolute.x * ownerScale.x + dx,
          absolute.y * ownerScale.y + dy,
        );
        const deliveredPixel = rgba(
          decodedPng,
          relative.x * pngScale.x,
          relative.y * pngScale.y,
        );
        return channelDistance(sourcePixel, deliveredPixel);
      });
      return {
        dx,
        dy,
        exact:distances.filter(distance => distance === 0).length,
        meanDistance:mean(distances),
        maximumDistance:Math.max(...distances),
      };
    };
    const aligned = controlAtOffset(0, 0);
    const adjacent = [[-1, 0], [1, 0], [0, -1], [0, 1]]
      .map(([dx, dy]) => controlAtOffset(dx, dy));
    const controlColors = new Set();
    let changedWhenMenuOpened = 0;
    for (const {absolute} of control) {
      const home = rgba(ownerHomeDecoded, absolute.x * ownerScale.x, absolute.y * ownerScale.y);
      const open = rgba(ownerDecoded, absolute.x * ownerScale.x, (absolute.y + progressRow) * ownerScale.y);
      controlColors.add(JSON.stringify(home));
      if (channelDistance(home, open) > 0) changedWhenMenuOpened += 1;
    }
    const alignedControl = {
      samples:control.length,
      distinctSourceColors:controlColors.size,
      changedWhenMenuOpened,
      aligned,
      adjacent,
    };
    writeEvidenceJson(output, 'review-send-alignment.metrics', {
      geometry: paletteOwnerGeometry, ownerScale, pngScale, alignedControl, chromeExclusion,
    });
    writeEvidenceJson(output, 'review-send-aligned-control', {
      frame:paletteHomeGeometry.frame,
      ownerScale,
      pngScale,
      alignedControl,
    });
    assert.ok(alignedControl.samples > 100 && alignedControl.distinctSourceColors > 16,
      'the alignment control must contain real text edges rather than a uniform background');
    assert.equal(alignedControl.changedWhenMenuOpened, 0,
      'the palette and popup must not touch the independent alignment control');
    assert.ok(aligned.maximumDistance <= 2,
      'the aligned control must stay within the existing compositor rounding bound');
    assert.ok(adjacent.every(candidate => aligned.meanDistance < candidate.meanDistance
      && aligned.exact > candidate.exact),
    `the true capture origin must beat every adjacent physical-pixel origin: ${
      JSON.stringify(alignedControl)}`);
    const paletteChromeProbe = chromeExclusion.palette.strongestStable;
    writeEvidenceJson(output, 'review-send-palette-exclusion.metrics', {
      geometry: {
        home:paletteHomeGeometry,
        parked:paletteOwnerGeometry,
        openDuringSeal:paletteMenuOwnerGeometry,
      },
      timing:{sendStartedAt, menuReopenedAt, deliveredAt},
      homeScreenshot: {
        bytes: ownerAtHome.length,
        sha256: sha256(ownerAtHome),
        width: ownerHomeDecoded.width,
        height: ownerHomeDecoded.height,
      },
      openDuringSealScreenshot: {
        bytes: ownerWithPaletteMenu.length,
        sha256: sha256(ownerWithPaletteMenu),
        width: ownerDecoded.width,
        height: ownerDecoded.height,
      },
      sourceAlignedPng: {
        bytes: png.length,
        sha256: sha256(png),
        width: decodedPng.width,
        height: decodedPng.height,
      },
      chromeExclusion,
      syntheticCaptureFalsification,
      alignedControl,
      paletteChromeProbe,
    });
    await until(
      () => network.filter(({ url }) => url.endsWith('/api/needs-you/respond')).length === responsePostsBefore + 1,
      'one annotation response POST observed by CDP',
    );
    assert.equal(
      network.filter(({ url }) => url.endsWith('/api/needs-you/respond')).length,
      responsePostsBefore + 1,
      'synchronous Review guard seals and responds once',
    );
    assert.equal(
      fixture.provider.read().requests.find(({ requestHandle }) => requestHandle === other.record.requestHandle).phase,
      'pending',
      'delivery stays with the original waiter and leaves the other request alone',
    );
    await acknowledge(fixture, delivered.receipt, 'applied', feedbackRequest.source, {
      preview: { reviewedRevision: preview.artifact.revision, current: preview },
    });
    await visible(page, 'Feedback applied');
    await openReviewDetails(page);
    await visible(page, 'The owner confirmed application');
    assert.equal(await evaluate(page, `document.body.innerText.includes('They have not been sent or applied.')`), false);
    await audit(page, output, 'review-applied-success');

    const submissionId = delivered.response.submissionId;
    const reviewDirectory = path.join(root, ...path.posix.dirname(feature.specPath).split('/'), 'reviews', submissionId);
    const provenance = JSON.parse(fs.readFileSync(path.join(reviewDirectory, 'provenance.json'), 'utf8'));
    const reportText = fs.readFileSync(path.join(reviewDirectory, 'report.md'), 'utf8');
    assert.equal(delivered.review.report.text, reportText,
      'the original fixture waiter receives the exact sealed report');
    assert.deepEqual(
      { width: decodedPng.width, height: decodedPng.height },
      { width: provenance.snapshots[0].capture.width, height: provenance.snapshots[0].capture.height },
      'the returned PNG is aligned to the reviewed source viewport',
    );
    assert.deepEqual(
      { width: delivered.review.image.width, height: delivered.review.image.height },
      { width: decodedPng.width, height: decodedPng.height },
    );
    assert.equal(sha256(fs.readFileSync(path.join(reviewDirectory, 'snapshot-01.png'))), provenance.snapshots[0].imageRevision.slice(7));
    assert.equal(sha256(fs.readFileSync(path.join(reviewDirectory, 'report.md'))), provenance.reportRevision.slice(7));
    assert.equal(reportText.includes('Make the selected copy clearer.'), true);
    fs.cpSync(reviewDirectory, path.join(output.directory, `sealed-${submissionId}`), { recursive: true });

    // A Review-origin history read is immutable navigation. An unrelated
    // workspace SSE reread must not cancel it, even though browsing selection
    // intentionally names a different feature.
    let pausedReviewHistory = null;
    page.on('Fetch.requestPaused', (event) => {
      const url = new URL(event.request.url);
      if (url.pathname === '/api/needs-you/review/history'
        && url.searchParams.get('submissionId') === submissionId) {
        pausedReviewHistory = event;
      }
    });
    await page.send('Fetch.enable', {
      patterns: [{
        urlPattern: '*review/history*submissionId*',
        requestStage: 'Response',
      }],
    });
    await closeReviewDetails(page);
    const workReadsBeforeHistoryRefresh = network.filter(({ url }) => url.endsWith('/api/work-index')).length;
    await click(page, button('View sealed feedback'));
    const heldHistory = await until(() => pausedReviewHistory, 'held Review-origin history response');
    const historyUrl = new URL(heldHistory.request.url);
    assert.equal(historyUrl.searchParams.get('ideaPath'), feature.ideaPath);
    assert.equal(historyUrl.searchParams.get('specPath'), feature.specPath);
    assert.notEqual(historyUrl.searchParams.get('ideaPath'), browsingFeature.ideaPath,
      'Review history follows the request scope rather than the unrelated browsing selection');
    createIdea(root, 4, 'unrelated-history-refresh');
    fixture.provider.onEvent({ id: randomUUID(), type: 'session.idle', data: { aborted: false } });
    await until(
      () => network.filter(({ url }) => url.endsWith('/api/work-index')).length > workReadsBeforeHistoryRefresh,
      'unrelated workspace SSE work-index reread during held history',
    );
    assert.equal(await evaluate(page, `Boolean(document.querySelector('[data-review-workspace]'))`), true,
      'ordinary workspace refresh leaves the pending Review-origin navigation in its return view');
    await page.send('Fetch.continueRequest', { requestId: heldHistory.requestId });
    await page.send('Fetch.disable');
    await visible(page, `Submission: ${submissionId}`);
    const reviewHistoryRefresh = {
      reviewScope: scope,
      browsingSelection: {
        ideaPath: browsingFeature.ideaPath,
        specPath: browsingFeature.specPath,
      },
      requestUrl: heldHistory.request.url,
      workReadsBefore: workReadsBeforeHistoryRefresh,
      workReadsAfter: network.filter(({ url }) => url.endsWith('/api/work-index')).length,
      displayedSubmission: await evaluate(page, `document.body.innerText.includes(${JSON.stringify(`Submission: ${submissionId}`)})
        ? ${JSON.stringify(submissionId)} : null`),
    };
    assert.equal(reviewHistoryRefresh.displayedSubmission, submissionId,
      'the current held history success remains adoptable after an unrelated SSE refresh');
    writeEvidenceJson(output, 'review-origin-history-refresh.metrics', reviewHistoryRefresh);
    await saveRegressionProof(page, output, 'review-origin-history-refresh', reviewHistoryRefresh);
    await click(page, button('Back'));
    await visible(page, feedbackRequest.prompt);
    assert.equal(await evaluate(page, `Boolean(document.querySelector('[data-review-workspace]'))`), true);
    await click(page, button('Back'));
    await clickRailTab(page, 'overview');
    await click(page, `document.querySelector('[data-work-path="${browsingFeature.ideaPath}"]')`);
    await until(() => evaluate(page, `document.querySelector('#dude-panel-context h1')?.textContent.includes('003')`), 'browsing feature restored');

    other.controller.abort();
    const otherResult = JSON.parse((await other.result).textResultForLlm);
    assert.equal(otherResult.status, 'cancelled');
    write(
      root,
      preview.artifact.path,
      fs.readFileSync(path.join(root, ...preview.artifact.path.split('/')), 'utf8')
        .replace('Source-aligned design', 'Successor source-aligned design'),
    );

    // A fresh provider can inspect old, consumed evidence, but gets no iframe,
    // live handle, send action, or approval authority from it.
    const restarted = await createFixture(root);
    fixtures.push(restarted);
    await navigate(page, restarted, 1440, 'light');
    await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
    await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Design'))`);
    await visible(page, 'Sealed feedback history');
    await visible(page, "The mockup isn't up for review");
    await click(page, `[...document.querySelectorAll('button')].find((node) =>
      node.innerText.includes('Open sealed feedback') && node.getClientRects().length)`);
    await visible(page, 'Sealed review history');
    assert.equal(await evaluate(page, `document.querySelectorAll('iframe').length`), 0);
    assert.equal(restarted.provider.read().requests.length, 0);
    assert.equal(await evaluate(page, `document.body.innerText.includes('Approve this revision')
      || document.body.innerText.includes('Send annotations')`), false);
    await audit(page, output, 'read-only-older-source-history');

    // Viewing then checking an approval cannot survive source drift.
    await click(page, button('Back'));
    const driftPreview = {
      ...preview,
      artifact: {
        path: preview.artifact.path,
        revision: hash(fs.readFileSync(path.join(root, ...preview.artifact.path.split('/')))),
      },
    };
    const driftRequest = requestFor(restarted, 'preview', driftPreview, scope);
    driftRequest.prompt = 'Approval that will become stale';
    const drift = await publish(restarted, driftRequest);
    await clickRailTab(page, 'needs');
    await click(page, `[...document.querySelectorAll('#dude-panel-needs [data-request-key]')].find((node) =>
      node.innerText.includes('Approval that will become stale') && node.getClientRects().length)`);
    assert.equal(await evaluate(page, `${button('Approve this revision')}.disabled`), true);
    await click(page, button('Open in Review'));
    await reviewPlays(page, 'fresh approval view');
    await click(page, button('Back'));
    await click(page, field('I approve the exact revision I reviewed.'));
    fs.appendFileSync(path.join(root, ...preview.artifact.path.split('/')), '\n<!-- drift before approval -->\n');
    restarted.provider.onEvent({ id: randomUUID(), type: 'session.idle', data: { aborted: false } });
    await visible(page, 'Stale context');
    assert.equal(await evaluate(page, `Boolean(${button('Approve this revision')})`), false, 'nothing is left to approve');
    const stale = JSON.parse((await drift.result).textResultForLlm);
    assert.equal(stale.status, 'source_changed');

    const latestPreview = {
      ...driftPreview,
      artifact: {
        path: driftPreview.artifact.path,
        revision: hash(fs.readFileSync(path.join(root, ...driftPreview.artifact.path.split('/')))),
      },
    };

    // The successor revision receives a second independent, real report+PNG
    // feedback round before any approval request exists. Its own original
    // waiter receives exactly the sealed response, then its owner acknowledges
    // application through the provider.
    const secondFeedbackRequest = requestFor(restarted, 'preview', latestPreview, scope);
    secondFeedbackRequest.prompt = 'Annotate the successor revision in a second feedback round';
    const secondFeedback = await publish(restarted, secondFeedbackRequest);
    if (await evaluate(page, `Boolean(document.querySelector('[aria-label="Message actions"]'))`)) {
      await click(page, `[...document.querySelectorAll('[aria-label="Message actions"] button')].find(node => node.innerText.trim() === 'Inbox')`);
    }
    await click(page, `[...document.querySelectorAll('#dude-panel-needs [data-request-key]')].find((node) =>
      node.innerText.includes('Annotate the successor revision in a second feedback round')
      && node.getClientRects().length)`);
    assert.equal(await evaluate(page, `document.querySelectorAll('[data-review-workspace]')
      .length`), 1, 'the stale prior Review remains retained only until the explicit successor entry');
    await click(page, button('Open in Review'));
    await pauseReview(page);
    await click(page, `document.querySelector('[aria-label="Box (B)"]')`);
    await openReviewDetails(page);
    await click(page, button('Add at center'));
    await visible(page, 'Comments (1)');
    await click(page, button('Comments (1)'));
    const secondComment = '  Second revision feedback\n\nretains literal wording.  ';
    await fill(page, field('Comment (optional)'), secondComment);
    await click(page, `document.querySelector('[aria-label="Close comments"]')`);
    const secondResponsePostsBefore = network.filter(({ url }) =>
      url.endsWith('/api/needs-you/respond')).length;
    await sendAnnotations(page);
    await evaluate(page, `(${button('Send annotations')})?.click()`);
    const secondToolResult = await secondFeedback.result;
    const secondDelivered = JSON.parse(secondToolResult.textResultForLlm);
    assert.equal(secondDelivered.status, 'awaiting_acknowledgment');
    assert.equal(secondDelivered.response.action, 'annotations');
    assert.equal(secondDelivered.response.text, undefined);
    assert.equal(secondToolResult.binaryResultsForLlm.length, 1);
    assert.equal(secondToolResult.binaryResultsForLlm[0].mimeType, 'image/png');
    const secondPng = Buffer.isBuffer(secondToolResult.binaryResultsForLlm[0].data)
      ? secondToolResult.binaryResultsForLlm[0].data
      : typeof secondToolResult.binaryResultsForLlm[0].data === 'string'
        ? Buffer.from(secondToolResult.binaryResultsForLlm[0].data, 'base64')
        : Buffer.from(secondToolResult.binaryResultsForLlm[0].data);
    assert.ok(secondPng.length > 1_000);
    assert.equal(secondPng.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    await until(() => network.filter(({ url }) =>
      url.endsWith('/api/needs-you/respond')).length === secondResponsePostsBefore + 1,
    'second feedback response POST observed once');
    const secondSubmissionId = secondDelivered.response.submissionId;
    const secondDirectory = path.join(
      root,
      ...path.posix.dirname(feature.specPath).split('/'),
      'reviews',
      secondSubmissionId,
    );
    const secondReport = fs.readFileSync(path.join(secondDirectory, 'report.md'), 'utf8');
    const secondStoredPng = fs.readFileSync(path.join(secondDirectory, 'snapshot-01.png'));
    const secondProvenance = JSON.parse(fs.readFileSync(
      path.join(secondDirectory, 'provenance.json'),
      'utf8',
    ));
    assert.deepEqual(fs.readdirSync(secondDirectory).sort(), [
      'provenance.json',
      'report.md',
      'snapshot-01.png',
      'working.json',
    ]);
    assert.equal(secondDelivered.review.report.text, secondReport,
      'the second original waiter receives its exact sealed report');
    assert.equal(secondReport.includes(secondComment), true);
    assert.equal(hash(secondReport), secondProvenance.reportRevision);
    assert.equal(hash(secondStoredPng), secondProvenance.snapshots[0].imageRevision);
    assert.equal(hash(secondPng), secondProvenance.snapshots[0].imageRevision,
      'the second original waiter image equals its immutable sealed PNG');
    const secondDecoded = decodePng(secondPng);
    assert.deepEqual(
      { width: secondDecoded.width, height: secondDecoded.height },
      { width: secondProvenance.snapshots[0].capture.width, height: secondProvenance.snapshots[0].capture.height },
    );
    assert.equal(secondProvenance.preview.artifact.revision, latestPreview.artifact.revision);
    fs.cpSync(secondDirectory, path.join(output.directory, `sealed-${secondSubmissionId}`), {
      recursive: true,
    });
    await acknowledge(restarted, secondDelivered.receipt, 'applied', secondFeedbackRequest.source, {
      preview: { reviewedRevision: latestPreview.artifact.revision, current: latestPreview },
    });
    await visible(page, 'Feedback applied');
    await openReviewDetails(page);
    await visible(page, 'The owner confirmed application');
    await closeReviewDetails(page);
    await click(page, `document.querySelector('[data-review-return]')`);

    const secondRound = {
      requestRef: secondFeedbackRequest.requestRef,
      requestHandle: secondFeedback.record.requestHandle,
      submissionId: secondSubmissionId,
      report: { bytes: Buffer.byteLength(secondReport), sha256: sha256(secondReport) },
      image: {
        bytes: secondPng.length,
        sha256: sha256(secondPng),
        width: secondDecoded.width,
        height: secondDecoded.height,
      },
      artifactRevision: latestPreview.artifact.revision,
      originalWaiterStatus: secondDelivered.status,
      ownerAcknowledgment: 'applied',
    };
    writeEvidenceJson(output, 'second-real-feedback-round', secondRound);

    // Approval is a third, separate owner request for the same currently
    // viewed revision. Neither feedback waiter can supply this response.
    const approvalRequest = requestFor(restarted, 'preview', latestPreview, scope);
    approvalRequest.prompt = 'Approve the newly viewed exact revision';
    const approval = await publish(restarted, approvalRequest);
    if (await evaluate(page, `Boolean(document.querySelector('[aria-label="Message actions"]'))`)) {
      await click(page, `[...document.querySelectorAll('[aria-label="Message actions"] button')].find(node => node.innerText.trim() === 'Inbox')`);
    }
    await click(page, `[...document.querySelectorAll('#dude-panel-needs [data-request-key]')].find((node) =>
      node.innerText.includes('Approve the newly viewed exact revision') && node.getClientRects().length)`);
    assert.equal(await evaluate(page, `${field('I approve the exact revision I reviewed.')}.getAttribute('aria-checked') === 'true'`), false);
    await click(page, button('Open in Review'));
    await reviewPlays(page, 'successor Review entry');
    await click(page, button('Back'));
    assert.equal(await evaluate(page, `${field('I approve the exact revision I reviewed.')}.getAttribute('aria-checked') === 'true'`), false);
    await click(page, field('I approve the exact revision I reviewed.'));
    await click(page, button('Approve this revision'));
    const approved = JSON.parse((await approval.result).textResultForLlm);
    assert.equal(approved.response.action, 'approve');
    assert.equal(approved.response.artifactRevision, latestPreview.artifact.revision);
    assert.notEqual(approvalRequest.requestRef, feedbackRequest.requestRef);
    assert.notEqual(approvalRequest.requestRef, secondFeedbackRequest.requestRef);
    assert.notEqual(approved.response.action, secondDelivered.response.action);
    await acknowledge(restarted, approved.receipt, 'applied', approvalRequest.source, {
      preview: { reviewedRevision: latestPreview.artifact.revision, current: latestPreview },
    });
    await visible(page, 'The owner confirmed application');

    // A real page exit is also a cancellation boundary.
    await clickRailTab(page, 'overview');
    await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
    await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Design'))`);
    await visible(page, 'Sealed feedback history');
    let pausedTeardownHistory = null;
    const teardownFailures = [];
    page.on('Network.loadingFailed', (event) => teardownFailures.push({
      requestId: event.requestId,
      errorText: event.errorText,
      canceled: event.canceled ?? false,
    }));
    page.on('Fetch.requestPaused', (event) => {
      const url = new URL(event.request.url);
      if (url.pathname === '/api/needs-you/review/history'
        && url.searchParams.get('submissionId') === submissionId) {
        pausedTeardownHistory = event;
      }
    });
    await page.send('Fetch.enable', {
      patterns: [{
        urlPattern: '*review/history*submissionId*',
        requestStage: 'Response',
      }],
    });
    await evaluate(page, `window.addEventListener('pagehide', () => {
      sessionStorage.setItem('t011-history-pagehide', 'observed');
    }, { once: true })`);
    await click(page, `[...document.querySelectorAll('button')].find((node) =>
      node.innerText.includes(${JSON.stringify(submissionId)}) && node.getClientRects().length)`);
    const heldAtTeardown = await until(() => pausedTeardownHistory, 'held history response before page exit');
    await navigate(page, restarted, 1440, 'light');
    const pagehideObserved = await evaluate(page, `sessionStorage.getItem('t011-history-pagehide')`);
    let lateTeardownResponse;
    try {
      await page.send('Fetch.continueRequest', { requestId: heldAtTeardown.requestId });
      lateTeardownResponse = 'continued after old document teardown';
    } catch (error) {
      lateTeardownResponse = `cancelled before continuation: ${error.message}`;
    }
    await page.send('Fetch.disable');
    await evaluate(page, `new Promise((resolve) => requestAnimationFrame(() =>
      Promise.resolve().then(() => requestAnimationFrame(resolve))))`);
    const afterTeardown = await evaluate(page, `({
      heading: document.querySelector('h1')?.innerText.trim() || null,
      historicalSubmission: document.body.innerText.includes(${JSON.stringify(`Submission: ${submissionId}`)}),
      actionUnavailable: document.body.innerText.includes('Action unavailable')
    })`);
    const teardownHistory = {
      pagehideObserved,
      requestUrl: heldAtTeardown.request.url,
      networkId: heldAtTeardown.networkId,
      lateTeardownResponse,
      loadingFailure: teardownFailures.find(({ requestId }) => requestId === heldAtTeardown.networkId) ?? null,
      afterTeardown,
    };
    writeEvidenceJson(output, 'history-page-teardown.metrics', teardownHistory);
    assert.equal(pagehideObserved, 'observed', 'the held read crossed the real pagehide boundary');
    assert.deepEqual(afterTeardown, {
      heading: 'Workbench',
      historicalSubmission: false,
      actionUnavailable: false,
    }, 'late history completion cannot replace or add an error to the successor document');

    assert.deepEqual(runtimeErrors, []);
    assert.equal(restarted.instance.eventClients.size, 1);
    output.results.push({
      case: 'review-roundtrip-history-approval',
      functionalRoundtrip: true,
      acceptance: geometryFindings.length || stateFindings.length ? 'failed' : 'passed',
      browser: browserState.version.Browser,
      submissionId,
      png: { bytes: png.length, sha256: sha256(png) },
      feedbackRounds: [{
        requestRef: feedbackRequest.requestRef,
        submissionId,
        report: { bytes: Buffer.byteLength(reportText), sha256: sha256(reportText) },
        image: { bytes: png.length, sha256: sha256(png) },
        ownerAcknowledgment: 'applied',
      }, secondRound],
      approval: {
        requestRef: approvalRequest.requestRef,
        artifactRevision: approved.response.artifactRevision,
        ownerAcknowledgment: 'applied',
        separateFromFeedback: true,
      },
      paletteChromeProbe,
      frameWidth,
      caretBefore,
      savedCaret,
      restoredCaret,
      mobileToolbar,
      reviewHistoryRefresh,
      teardownHistory,
      geometryFindings,
      stateFindings,
    });
    assert.deepEqual(
      { geometryFindings, stateFindings },
      { geometryFindings: [], stateFindings: [] },
      'Review controls must fit the usable viewport and unchanged-source return must restore caret state',
    );
  } finally {
    for (const fixture of fixtures.reverse()) {
      await fixture.close({ removeRoot: false });
    }
    const root = fixtures[0]?.root;
    if (root) fs.rmSync(root, { recursive: true, force: true });
    if (browserState) {
      await cleanupBrowserDriver(browserState);
    }
    await board.close();
  }
});

test('T012 Send recovery: retained geometry stays visible and non-consuming while one blank comment delivers', {
  timeout: 180_000,
  concurrency: false,
}, async (context) => {
  if (!browserReady(context)) return;
  const output = evidence(context, 't012-send-blockers');
  const board = installEmptyBoard();
  let browserState;
  let fixture;
  let publication;
  let fetchEnabled = false;
  const runtimeErrors = [];
  const network = [];
  const ids = {
    comment: '6336c676-2b3d-4f31-b385-747991a41cb2',
    arrowFive: '8fa212e9-88bb-4594-a736-ea223b0cf499',
    arrowZero: '3d0bc637-8fad-4537-a369-1be75b669a07',
    blankComment: 'bdf44499-e7fe-45f2-ba4c-c12ca16c4ba2',
    box: '5f67c40c-af25-4afb-9112-643c8a8a0597',
  };
  try {
    // Arrange: create a synthetic owned preview in a disposable provider root.
    // Protected approved-design artifacts and actual reviews are never fixtures.
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t012-send-blockers-'));
    const feature = createIdea(root, 912, 'send-blocker-recovery', 'defined');
    const preview = createPreview(root, /** @type {any} */ (feature));
    fixture = await createFixture(root);
    const scope = {
      kind: 'feature',
      ideaPath: feature.ideaPath,
      specPath: feature.specPath,
    };
    const request = requestFor(fixture, 'preview', preview, scope);
    request.requestRef = 'ship-057-fresh-annotate';
    request.revision = 'fresh-annotate-20260911-2';
    request.prompt = 'Review the retained reported annotations and send corrected feedback.';
    publication = await publish(fixture, request);
    browserState = await startBrowser(2, true);
    const { page } = browserState;
    page.on('Runtime.exceptionThrown', event => runtimeErrors.push(event));
    page.on('Network.requestWillBeSent', event => {
      if (/^https?:/.test(event.request.url)) {
        network.push({
          method: event.request.method,
          path: new URL(event.request.url).pathname,
        });
      }
    });

    await viewport(page, 999, 'light', 905, 2);
    await page.send('Page.navigate', { url: fixture.instance.url });
    await visible(page, 'Connected');
    await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
    await openFeatureReview(page);
    // In Play the mock follows the panel, so the reported size is set before Pause locks it.
    const initialFrame = await until(() => evaluate(page, `(() => {
      const frame = document.querySelector('.dude-review-frame');
      return !document.querySelector('[data-review-tools] [aria-keyshortcuts="P"][aria-disabled="true"]') && frame?.clientWidth
        ? {width:frame.clientWidth,height:frame.clientHeight} : null;
    })()`), 'initial retained-blocker Review engine', 60_000);
    await viewport(
      page,
      999 + 989 - initialFrame.width,
      'light',
      905 + 728 - initialFrame.height,
      2,
    );
    await until(() => evaluate(page, `(() => {
      const mock = document.querySelector('.dude-review-frame iframe');
      return mock.clientWidth === 989 && mock.clientHeight === 728;
    })()`), 'reported 989x728 mock at DPR2', 60_000);
    await pauseReview(page);
    assert.equal(await evaluate(page, `document.querySelector('.dude-review-overlay').getAttribute('viewBox')`), '0 0 989 728');

    const bindEngine = async () => {
      const binding = await evaluate(page, `(() => {
        const start = document.querySelector('[data-review-workspace]');
        const fiberKey = start && Object.keys(start).find(key => key.startsWith('__reactFiber$'));
        let fiber = fiberKey ? start[fiberKey] : null;
        const engines = [];
        while (fiber) {
          for (let hook = fiber.memoizedState; hook; hook = hook.next) {
            const candidate = hook.memoizedState?.current;
            if (candidate && ['update','getState','command','handleKeyDown','dispose']
              .every(name => typeof candidate[name] === 'function')) engines.push(candidate);
          }
          fiber = fiber.return;
        }
        const unique = [...new Set(engines)];
        if (unique.length === 1) window.__t012SendEngine = unique[0];
        return {candidates:unique.length,bound:Boolean(window.__t012SendEngine)};
      })()`);
      assert.deepEqual(binding, { candidates: 1, bound: true },
        'the fixture observes exactly the engine mounted by the production Review UI');
    };
    await bindEngine();
    const engineState = () => evaluate(page, 'window.__t012SendEngine.getState()');
    const waitSaved = label => until(async () => {
      const state = await engineState();
      const record = fixture.provider.read().requests.find(
        item => item.requestHandle === publication.record.requestHandle,
      );
      return state.ready && !state.busy && !state.saving && !state.dirty
        && record && !record.reviewing ? state : null;
    }, label, 60_000);

    // Create one valid native anchored comment only to obtain this fixture's
    // current selector description. The retained fixture below replaces it:
    // both pins lie on that heading, and the arrows and the box keep the
    // reported places at the top edge.
    const nativeState = await evaluate(page, `(async () => {
      const engine = window.__t012SendEngine;
      const target = engine.getState().targets.find(item => item.selector === '#heading');
      if (!target) throw new Error('synthetic fixture heading target is unavailable');
      await engine.command({type:'element',selector:target.selector});
      const id = await engine.command({type:'addComment'});
      await engine.command({
        type:'edit',
        id,
        changes:{comment:'Native anchor template only.'},
      });
      await engine.command({type:'save'});
      return engine.getState();
    })()`);
    assert.equal(nativeState.annotations.length, 1);
    assert.equal(nativeState.annotations[0].tool, 'comment');
    assert.equal(nativeState.view.viewport.width, 989);
    assert.equal(nativeState.view.viewport.height, 728);
    assert.equal(nativeState.view.viewport.deviceScale, 2);
    assert.equal(nativeState.view.viewport.theme, 'light');
    const nativeComment = nativeState.annotations[0];
    await waitSaved('native anchor template saved');
    const activeRecord = fixture.provider.read().requests.find(
      item => item.requestHandle === publication.record.requestHandle,
    );
    const workingFile = path.join(
      root,
      ...path.posix.dirname(feature.specPath).split('/'),
      'reviews',
      activeRecord.reviewSubmissionId,
      'working.json',
    );
    assert.equal(fs.existsSync(workingFile), true);

    await page.send('Page.navigate', { url: 'about:blank' });
    await until(() => evaluate(page, `location.href === 'about:blank' && document.readyState === 'complete'`),
      'about:blank navigation settled');
    const envelope = JSON.parse(fs.readFileSync(workingFile, 'utf8'));
    const anchored = (value) => ({
      ...value,
      element: structuredClone(nativeComment.element),
      ...(Object.hasOwn(nativeComment, 'scrollBasis')
        ? { scrollBasis: structuredClone(nativeComment.scrollBasis) } : {}),
    });
    const retainedAnnotations = [
      anchored({
        id: ids.comment,
        tool: 'comment',
        x1: 292.23828125,
        y1: 50.78515625,
        x2: 292.23828125,
        y2: 50.78515625,
        comment: 'Let’s try to send this note back',
        replacement: '',
        styleNote: '',
      }),
      {
        id: ids.arrowFive,
        tool: 'arrow',
        x1: 758.41015625,
        y1: 136.0625,
        x2: 862.2890625,
        y2: 5.80859375,
        comment: 'No visible ',
        replacement: '',
        styleNote: '',
        element: null,
      },
      {
        id: ids.arrowZero,
        tool: 'arrow',
        x1: 767.73046875,
        y1: 146.484375,
        x2: 861.41796875,
        y2: 0,
        comment: 'No visible',
        replacement: '',
        styleNote: '',
        element: null,
      },
      anchored({
        id: ids.blankComment,
        tool: 'comment',
        x1: 841.6484375,
        y1: 63.421875,
        x2: 841.6484375,
        y2: 63.421875,
        comment: '',
        replacement: '',
        styleNote: '',
      }),
      {
        id: ids.box,
        tool: 'box',
        x1: 899.10546875,
        y1: 1.69921875,
        x2: 487,
        y2: 354.87109375,
        comment: '',
        replacement: '',
        styleNote: '',
        element: null,
      },
    ];
    const retainedState = {
      ...envelope.state,
      snapshots: [{ ...envelope.state.snapshots[0], annotations: retainedAnnotations }],
      notes: '',
      tool: 'box',
      selectedId: null,
      caret: null,
    };
    fs.writeFileSync(workingFile, `${JSON.stringify({
      ...envelope,
      state: retainedState,
    }, null, 2)}\n`);
    const savedAnnotations = () => JSON.parse(fs.readFileSync(workingFile, 'utf8')).state.snapshots[0].annotations;

    await page.send('Page.navigate', { url: fixture.instance.url });
    await until(() => evaluate(page, `location.href !== 'about:blank' && document.readyState === 'complete'`),
      'Canvas reload navigation settled');
    await visible(page, 'Connected');
    await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
    await openFeatureReview(page);
    await visible(page, 'Saved draft reopened');
    await bindEngine();
    // A saved screen opens from the strip once its steps give the same page again.
    await click(page, `document.querySelector('[data-review-snapshots] [data-snapshot-id] button')`);
    await until(async () => (await engineState()).mode === 'pause', 'retained invalid fixture reopened', 60_000);
    const reopened = await engineState();
    assert.deepEqual(reopened.annotations, retainedAnnotations,
      'saved untrusted geometry reopens byte-for-byte instead of being rebased or omitted');
    assert.deepEqual(reopened.hiddenIds, [ids.arrowFive, ids.arrowZero, ids.box]);
    const paintEnvelopes = reopened.annotations.map((annotation, index) => {
      const pad = annotation.tool === 'comment' ? 14
        : annotation.tool === 'arrow' ? 11 : 2;
      return {
        number: index + 1,
        id: annotation.id,
        left: Math.min(annotation.x1, annotation.x2) - pad,
        top: Math.min(annotation.y1, annotation.y2) - pad,
        right: Math.max(annotation.x1, annotation.x2) + pad,
        bottom: Math.max(annotation.y1, annotation.y2) + pad,
      };
    });
    assert.deepEqual(
      paintEnvelopes.filter(envelope => envelope.top < 0).map(({ number, id }) => ({ number, id })),
      [
        { number: 2, id: ids.arrowFive },
        { number: 3, id: ids.arrowZero },
        { number: 5, id: ids.box },
      ],
      'the actual paint envelopes, not error flags, identify the three reported top-edge blockers',
    );
    const renderedIds = await evaluate(page, `[...document.querySelectorAll(
      '.dude-review-overlay [data-annotation]'
    )].map(node => node.getAttribute('data-annotation'))`);
    assert.deepEqual(renderedIds, [ids.comment, ids.blankComment],
      'retained hidden marks paint nothing while every visible retained mark remains numbered');

    const sendText = () => evaluate(page, `document.querySelector('[data-review-feedback]')
      ?.innerText.replace(/\\s+/g, ' ').trim() || ''`);
    const reviewFrame = () => evaluate(page, `(() => {
      const frame = document.querySelector('.dude-review-frame');
      return {
        clientWidth:frame.clientWidth,
        clientHeight:frame.clientHeight,
        pinned:frame.classList.contains('dude-review-frame-pinned'),
        viewBox:document.querySelector('.dude-review-overlay').getAttribute('viewBox'),
      };
    })()`);
    const frameBeforeRefusal = await reviewFrame();
    assert.deepEqual(
      {
        width: frameBeforeRefusal.clientWidth,
        height: frameBeforeRefusal.clientHeight,
        pinned: frameBeforeRefusal.pinned,
        viewBox: frameBeforeRefusal.viewBox,
      },
      { width: 989, height: 728, pinned: true, viewBox: '0 0 989 728' },
    );
    const sealPostsBefore = network.filter(entry => entry.path === '/api/needs-you/review/seal').length;
    const respondPostsBefore = network.filter(entry => entry.path === '/api/needs-you/respond').length;
    let waiterSettlements = 0;
    publication.result.then(() => { waiterSettlements += 1; });

    // Act: Send stops at each mark that cannot be captured, names it, and
    // offers it. Its place is then corrected, or the mark deleted, in Comments.
    const refusals = [];
    const refused = async (mark, id) => {
      const attempts = refusals.length + 1;
      await sendAnnotations(page);
      const text = await until(async () => {
        const value = await sendText();
        return value.startsWith(`Nothing was sent: check Screen A, mark ${mark} `) ? value : null;
      }, `Send names mark ${mark}`, 60_000);
      assert.match(text, /Your draft is unchanged\. Technical details Show the mark$/);
      refusals.push(text);
      // Assert: the check ends before a seal, a receipt, or the waiter.
      assert.equal(network.filter(entry => entry.path === '/api/needs-you/review/seal').length, sealPostsBefore + attempts);
      assert.equal(network.filter(entry => entry.path === '/api/needs-you/respond').length, respondPostsBefore);
      assert.deepEqual(fs.readdirSync(path.dirname(workingFile)), ['working.json']);
      assert.equal(fixture.provider.read().requests.find(
        item => item.requestHandle === publication.record.requestHandle,
      ).phase, 'pending');
      assert.equal(waiterSettlements, 0);
      assert.deepEqual(await reviewFrame(), frameBeforeRefusal,
        'a refused Send does not resize, stale, or rebase the pinned frame');
      await click(page, button('Show the mark'));
      await until(() => evaluate(page, `document.activeElement === document.querySelector('.dude-review-overlay')`), 'the drawing area has the focus');
      assert.equal((await engineState()).selectedId, id, 'the named mark is selected');
      await click(page, `[...document.querySelectorAll('button')]
        .find(node => /^Comments \\(\\d+\\)$/.test(node.innerText.trim()) && node.getClientRects().length)`);
      await until(() => evaluate(page, `document.activeElement === ${field('Comment (optional)')}`), 'Comments goes on in the named mark');
    };
    const noLongerRefused = async (label) => {
      await until(async () => (await sendText()) === '', `${label} clears the line`);
      await click(page, `document.querySelector('[aria-label="Close comments"]')`);
    };
    const editNumber = async (label, value, id, property) => {
      await fill(page, field(label), String(value));
      await press(page, 'Tab');
      await until(async () => {
        const state = await engineState();
        return state.annotations.find(annotation => annotation.id === id)?.[property] === value;
      }, `${label} correction committed`);
    };
    assert.deepEqual(savedAnnotations(), retainedAnnotations);
    await refused(2, ids.arrowFive);
    assert.deepEqual(savedAnnotations(), retainedAnnotations, 'the refusal corrects or deletes nothing by itself');
    const refusalScreenshot = Buffer.from((await page.send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: false,
    })).data, 'base64');
    fs.writeFileSync(path.join(output.directory, 'reported-send-blocked.png'), refusalScreenshot);
    await editNumber('Y2', 24, ids.arrowFive, 'y2');
    await noLongerRefused('the corrected arrow');

    await refused(3, ids.arrowZero);
    await click(page, button('Delete mark'));
    await until(async () => (await engineState()).annotations.length === 4,
      'reported arrow 3 explicitly deleted');
    await until(() => evaluate(page, `document.activeElement?.closest('.dude-review-drawer [data-snapshot-id]') !== null
      && document.activeElement.innerText.includes('Screen A')`), 'deleting a mark keeps the keyboard focus on its screen');
    await noLongerRefused('the deleted arrow');

    await refused(4, ids.box);
    await editNumber('Y1', 16, ids.box, 'y1');
    await noLongerRefused('the corrected box');
    const current = await engineState();
    assert.deepEqual(current.hiddenIds, []);
    assert.deepEqual(
      current.annotations.map(annotation => ({ id: annotation.id, tool: annotation.tool })),
      [
        { id: ids.comment, tool: 'comment' },
        { id: ids.arrowFive, tool: 'arrow' },
        { id: ids.blankComment, tool: 'comment' },
        { id: ids.box, tool: 'box' },
      ],
      'legal blank arrow, comment, and box remain after the geometry blockers clear',
    );
    assert.deepEqual(
      current.annotations.find(annotation => annotation.id === ids.blankComment),
      retainedAnnotations.find(annotation => annotation.id === ids.blankComment),
      'the valid numbered pin stays blank instead of receiving manufactured feedback text',
    );
    assert.deepEqual(await reviewFrame(), frameBeforeRefusal);
    const correctedState = await waitSaved('geometry corrections autosaved');
    assert.deepEqual(correctedState.hiddenIds, []);
    assert.deepEqual(
      correctedState.annotations.find(annotation => annotation.id === ids.blankComment),
      current.annotations.find(annotation => annotation.id === ids.blankComment),
      'saving the corrected geometry preserves the valid pin with optional text blank',
    );
    const correctedWorking = fs.readFileSync(workingFile);
    assert.equal(fixture.provider.read().requests.find(
      item => item.requestHandle === publication.record.requestHandle,
    ).phase, 'pending');
    assert.equal(waiterSettlements, 0);

    // Hold each real production request at its boundary. This proves progress
    // is visible before success, duplicate activation is inert, and receipt
    // success appears only after the original response completes. Install the
    // barriers before the first Send that becomes valid after geometry repair.
    let sealPaused = null;
    let respondPaused = null;
    page.on('Fetch.requestPaused', event => {
      const pathname = new URL(event.request.url).pathname;
      if (pathname === '/api/needs-you/review/seal' && !sealPaused) sealPaused = event;
      if (pathname === '/api/needs-you/respond' && !respondPaused) respondPaused = event;
    });
    await page.send('Fetch.enable', {
      patterns: [
        { urlPattern: '*/api/needs-you/review/seal', requestStage: 'Request' },
        { urlPattern: '*/api/needs-you/respond', requestStage: 'Request' },
      ],
    });
    fetchEnabled = true;
    const frameBeforeSuccess = await reviewFrame();
    const successSealPosts = network.filter(entry => entry.path === '/api/needs-you/review/seal').length;
    const successRespondPosts = network.filter(entry => entry.path === '/api/needs-you/respond').length;
    await sendAnnotations(page);
    await until(() => sealPaused, 'held production seal request');
    const captureProgress = await sendText();
    assert.equal(
      captureProgress,
      'Preparing screens Recreating and checking each marked screen. Nothing is delivered until every screen passes.',
    );
    assert.equal(await evaluate(page, `${button('Send annotations')}.getAttribute('aria-disabled')`), 'true');
    assert.equal(fs.readFileSync(workingFile).equals(correctedWorking), true,
      'the valid Send starts from the exact autosaved geometry and blank pin');
    assert.equal(fixture.provider.read().requests.find(
      item => item.requestHandle === publication.record.requestHandle,
    ).phase, 'pending');
    assert.equal(waiterSettlements, 0);
    assert.deepEqual(await reviewFrame(), frameBeforeSuccess,
      'capture progress does not resize or stale the pinned frame');
    await evaluate(page, `${button('Send annotations')}.click()`);
    await page.send('Fetch.continueRequest', { requestId: sealPaused.requestId });
    await until(() => respondPaused, 'held production response delivery');
    const deliveryProgress = await sendText();
    assert.equal(
      deliveryProgress,
      'Sending annotations Delivering the report and its images to the waiting owner.',
    );
    assert.equal(deliveryProgress.includes('delivered'), false);
    assert.equal(waiterSettlements, 0);
    assert.deepEqual(await reviewFrame(), frameBeforeSuccess,
      'delivery progress does not resize or stale the pinned frame');
    await page.send('Fetch.continueRequest', { requestId: respondPaused.requestId });
    await page.send('Fetch.disable');
    fetchEnabled = false;
    const successText = await until(async () => {
      const text = await sendText();
      return text.includes('The original owner received this sealed submission.') ? text : null;
    }, 'receipt-backed Send success');
    assert.match(successText, /Feedback sent; awaiting acknowledgment/);
    const toolResult = await publication.result;
    const delivered = JSON.parse(toolResult.textResultForLlm);
    assert.equal(waiterSettlements, 1);
    assert.equal(network.filter(entry => entry.path === '/api/needs-you/review/seal').length,
      successSealPosts + 1);
    assert.equal(network.filter(entry => entry.path === '/api/needs-you/respond').length,
      successRespondPosts + 1);
    assert.equal(delivered.status, 'awaiting_acknowledgment');
    assert.equal(delivered.response.action, 'annotations');
    assert.equal(delivered.acceptedAnswer, false);
    assert.equal(toolResult.binaryResultsForLlm.length, 1);
    assert.equal(toolResult.binaryResultsForLlm[0].mimeType, 'image/png');
    const binary = toolResult.binaryResultsForLlm[0].data;
    const png = Buffer.isBuffer(binary)
      ? binary
      : typeof binary === 'string' ? Buffer.from(binary, 'base64') : Buffer.from(binary);
    const decoded = decodePng(png);
    assert.deepEqual({ width: decoded.width, height: decoded.height }, {
      width: 1978,
      height: 1456,
    }, 'the original waiter receives the full 989x728 DPR2 source capture');
    const finalDirectory = path.dirname(workingFile);
    assert.equal(png.equals(fs.readFileSync(path.join(finalDirectory, 'snapshot-01.png'))), true);
    const report = fs.readFileSync(path.join(finalDirectory, 'report.md'), 'utf8');
    assert.equal((report.match(/^### S1-\d+\. /gm) || []).length, 4,
      'the report retains every corrected visible mark instead of omitting hidden entries');
    assert.match(report, /### S1-2\. arrow/);
    assert.match(report, /arrowhead at the second endpoint/);
    assert.match(report, /### S1-3\. comment/);
    const blankCommentSection = report.match(/### S1-3\. comment[\s\S]*?(?=\n### S1-4\. box)/)?.[0];
    assert.ok(blankCommentSection, 'the blank numbered pin has its own delivered report section');
    assert.doesNotMatch(
      blankCommentSection,
      /^(?:Comment|Suggested replacement text|Suggested style change):/m,
      'optional marker text stays blank in the delivered report',
    );
    assert.match(report, /### S1-4\. box/);
    assert.equal(delivered.review.report.text, report,
      'the original waiter receives the exact report containing the blank numbered pin');
    const finalWorking = JSON.parse(fs.readFileSync(workingFile, 'utf8'));
    assert.deepEqual(finalWorking.state.snapshots[0].annotations.map(annotation => annotation.id), [
      ids.comment,
      ids.arrowFive,
      ids.blankComment,
      ids.box,
    ]);
    assert.equal(fixture.provider.read().requests.find(
      item => item.requestHandle === publication.record.requestHandle,
    ).phase, 'awaiting_acknowledgment');
    assert.equal(fixture.sends.length, 0,
      'delivery returns once to the original disposable waiter without session.send or resend');
    assert.deepEqual(runtimeErrors, []);
    const successScreenshot = Buffer.from((await page.send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: false,
    })).data, 'base64');
    fs.writeFileSync(path.join(output.directory, 'corrected-send-success.png'), successScreenshot);
    const result = {
      case: context.name,
      browser: browserState.version.Browser,
      request: {
        requestRef: request.requestRef,
        revision: request.revision,
        phase: 'awaiting_acknowledgment',
      },
      fixture: {
        ids,
        viewport: retainedState.snapshots[0].view.viewport,
        anchorSerialization: 'native equivalent descriptions from the isolated synthetic fixture',
        initialHiddenIndices: [2, 3, 5],
        initialBlankCommentIndex: 4,
        finalBlankCommentIndex: 3,
        finalBlankCommentText: '',
        finalIds: finalWorking.state.snapshots[0].annotations.map(annotation => annotation.id),
      },
      refusal: {
        texts: refusals,
        respondPosts: 0,
        waiterSettlements: 0,
        screenshot: {
          file: 'reported-send-blocked.png',
          bytes: refusalScreenshot.length,
          sha256: sha256(refusalScreenshot),
        },
      },
      finalAnnotationCount: finalWorking.state.snapshots[0].annotations.length,
      delivery: {
        captureProgress,
        deliveryProgress,
        successText,
        sealPosts: 1,
        respondPosts: 1,
        waiterSettlements,
        png: { bytes: png.length, sha256: sha256(png), width: decoded.width, height: decoded.height },
        report: { bytes: Buffer.byteLength(report), sha256: sha256(report) },
        approved: false,
        sessionSendCalls: fixture.sends.length,
        screenshot: {
          file: 'corrected-send-success.png',
          bytes: successScreenshot.length,
          sha256: sha256(successScreenshot),
        },
      },
    };
    writeEvidenceJson(output, 'send-blocker-recovery.metrics', result);
    output.results.push(result);
  } finally {
    if (fetchEnabled && browserState) {
      try { await browserState.page.send('Fetch.disable'); } catch {}
    }
    publication?.controller.abort();
    if (fixture) await fixture.close();
    if (browserState) {
      await cleanupBrowserDriver(browserState);
    }
    await board.close();
  }
});

test('T012 Send acknowledgment precedence: declined and unavailable receipts replace local waiting copy without resending', {
  timeout: 180_000,
  concurrency: false,
}, async (context) => {
  if (!browserReady(context)) return;
  const output = evidence(context, 't012-send-ack-verified');
  const board = installEmptyBoard();
  let browserState;
  let activeFixture;
  let activePublication;
  const runtimeErrors = [];
  const network = [];
  try {
    browserState = await startBrowser(1, true);
    const { page } = browserState;
    page.on('Runtime.exceptionThrown', event => runtimeErrors.push(event));
    page.on('Network.requestWillBeSent', event => {
      if (/^https?:/.test(event.request.url)) {
        network.push({
          method: event.request.method,
          path: new URL(event.request.url).pathname,
        });
      }
    });
    const cases = [
      {
        outcome: 'declined',
        title: 'Feedback sent; declined',
        detail: 'A fresh request is needed before responding again.',
        freshness: 'current',
        current: true,
      },
      {
        outcome: 'unavailable',
        title: 'Feedback sent; current authority unavailable',
        detail: 'Nothing will be resent automatically.',
        freshness: 'unavailable',
        current: false,
      },
    ];

    for (const [index, expectation] of cases.entries()) {
      // Arrange: each owner outcome gets a fresh real request, waiter, and
      // receipt. The production Review UI creates and sends one native mark.
      const root = fs.mkdtempSync(path.join(
        os.tmpdir(),
        `dude-canvas-t012-send-${expectation.outcome}-`,
      ));
      const feature = createIdea(root, 920 + index, `send-${expectation.outcome}`, 'defined');
      const preview = createPreview(root, /** @type {any} */ (feature));
      activeFixture = await createFixture(root);
      const scope = {
        kind: 'feature',
        ideaPath: feature.ideaPath,
        specPath: feature.specPath,
      };
      const request = requestFor(activeFixture, 'preview', preview, scope);
      request.prompt = `Send feedback before the owner reports ${expectation.outcome}.`;
      activePublication = await publish(activeFixture, request);
      let waiterSettlements = 0;
      activePublication.result.then(() => { waiterSettlements += 1; });

      await navigate(page, activeFixture, 1200, 'light');
      await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
      await openFeatureReview(page);
      await pauseReview(page);
      await click(page, `document.querySelector('[aria-label="Box (B)"]')`);
      await openReviewDetails(page);
      await click(page, button('Add at center'));
      await closeReviewDetails(page);
      await visible(page, 'Comments (1)');

      const feedbackText = () => evaluate(page, `document.querySelector('[data-review-feedback]')
        ?.innerText.replace(/\\s+/g, ' ').trim() || ''`);
      const sealPostsBefore = network.filter(entry => entry.path === '/api/needs-you/review/seal').length;
      const respondPostsBefore = network.filter(entry => entry.path === '/api/needs-you/respond').length;

      // Act: complete the actual report+PNG delivery before acknowledging its
      // receipt through the provider's owner-only acknowledgment operation.
      await sendAnnotations(page);
      const received = 'The original owner received this sealed submission. '
        + 'The evidence is read-only; sending feedback did not approve the design.';
      const waitingText = await until(async () => {
        const text = await feedbackText();
        return text.includes(received) ? text : null;
      }, `${expectation.outcome} receipt-backed delivery`);
      assert.equal(waitingText, `Feedback sent; awaiting acknowledgment ${received} View sealed feedback`);
      const toolResult = await activePublication.result;
      const delivered = JSON.parse(toolResult.textResultForLlm);
      assert.equal(waiterSettlements, 1);
      assert.equal(delivered.status, 'awaiting_acknowledgment');
      assert.equal(delivered.response.action, 'annotations');
      assert.equal(delivered.acceptedAnswer, false);
      assert.equal(toolResult.binaryResultsForLlm.length, 1);
      assert.equal(toolResult.binaryResultsForLlm[0].mimeType, 'image/png');
      const binary = toolResult.binaryResultsForLlm[0].data;
      const png = Buffer.isBuffer(binary)
        ? binary
        : typeof binary === 'string' ? Buffer.from(binary, 'base64') : Buffer.from(binary);
      const reviewDirectory = path.join(
        root,
        ...path.posix.dirname(feature.specPath).split('/'),
        'reviews',
        delivered.response.submissionId,
      );
      const report = fs.readFileSync(path.join(reviewDirectory, 'report.md'), 'utf8');
      assert.equal(png.equals(fs.readFileSync(path.join(reviewDirectory, 'snapshot-01.png'))), true,
        'the original waiter receives the one PNG stored with its sealed submission');
      assert.equal((report.match(/^### S\d+-\d+\. /gm) || []).length, 1,
        'the original waiter report contains the one native annotation');
      assert.equal(
        network.filter(entry => entry.path === '/api/needs-you/review/seal').length,
        sealPostsBefore + 1,
      );
      assert.equal(
        network.filter(entry => entry.path === '/api/needs-you/respond').length,
        respondPostsBefore + 1,
      );

      await acknowledge(activeFixture, delivered.receipt, expectation.outcome, request.source, {
        preview: { reviewedRevision: preview.artifact.revision, current: preview },
      });
      const acknowledgedText = await until(async () => {
        const text = await feedbackText();
        return text.includes(expectation.title) ? text : null;
      }, `${expectation.outcome} current receipt outcome beside Send`);

      // Assert: current receipt authority outranks the historical local
      // "sent" phase while the delivery and non-approval facts remain visible.
      assert.equal(acknowledgedText, `${expectation.title} ${received} ${expectation.detail} View sealed feedback`);
      assert.equal(acknowledgedText.includes('Feedback sent; awaiting acknowledgment'), false,
        'a terminal current receipt outcome cannot retain the old waiting title');
      const currentRecord = activeFixture.provider.read().requests.find(
        item => item.requestHandle === activePublication.record.requestHandle,
      );
      assert.equal(currentRecord.phase, expectation.outcome);
      assert.equal(currentRecord.receipt.acknowledgment.outcome, expectation.outcome);
      assert.equal(currentRecord.receipt.receiptId, delivered.receipt.receiptId);
      assert.equal(currentRecord.receipt.freshness, expectation.freshness);
      assert.equal(currentRecord.receipt.current, expectation.current);
      await evaluate(page, `new Promise(resolve => requestAnimationFrame(() =>
        requestAnimationFrame(resolve)))`);
      assert.equal(
        network.filter(entry => entry.path === '/api/needs-you/review/seal').length,
        sealPostsBefore + 1,
        'owner acknowledgment does not seal again',
      );
      assert.equal(
        network.filter(entry => entry.path === '/api/needs-you/respond').length,
        respondPostsBefore + 1,
        'owner acknowledgment does not resend the response',
      );
      assert.equal(activeFixture.sends.length, 0,
        'delivery and acknowledgment never fall back to session.send');
      const screenshot = Buffer.from((await page.send('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: false,
      })).data, 'base64');
      const result = {
        case: expectation.outcome,
        waitingText,
        acknowledgedText,
        requestRef: request.requestRef,
        receiptId: delivered.receipt.receiptId,
        phase: currentRecord.phase,
        freshness: currentRecord.receipt.freshness,
        current: currentRecord.receipt.current,
        waiterSettlements,
        delivery: {
          sealPosts: 1,
          respondPosts: 1,
          sessionSendCalls: activeFixture.sends.length,
          report: { bytes: Buffer.byteLength(report), sha256: sha256(report) },
          png: { bytes: png.length, sha256: sha256(png) },
        },
        screenshot: {
          file: `send-${expectation.outcome}-ack.png`,
          bytes: screenshot.length,
          sha256: sha256(screenshot),
        },
      };
      fs.writeFileSync(path.join(output.directory, result.screenshot.file), screenshot);
      writeEvidenceJson(output, `send-${expectation.outcome}-ack`, result);
      output.results.push(result);

      activePublication = null;
      await activeFixture.close();
      activeFixture = null;
    }
    assert.deepEqual(runtimeErrors, []);
  } finally {
    activePublication?.controller.abort();
    if (activeFixture) await activeFixture.close();
    if (browserState) {
      await cleanupBrowserDriver(browserState);
    }
    await board.close();
  }
});

test('T012 review regression: short-panel floating tools stay inside their palette and remain reachable after workspace navigation', {
  timeout: 120_000,
  concurrency: false,
}, async (context) => {
  await withReview(context, 't012-floating-tools', { width: 1000, height: 900 }, async ({ page, bytes, notice }) => {
    const layout = () => evaluate(page, `(() => {
      const box = node => { const { left, top, right, bottom } = node.getBoundingClientRect(); return { left, top, right, bottom }; };
      const inside = (a, b) => a.left >= b.left - 1 && a.top >= b.top - 1 && a.right <= b.right + 1 && a.bottom <= b.bottom + 1;
      const tools = document.querySelector('[data-review-tools]'), palette = box(tools), band = box(document.querySelector('.dude-canvas-band'));
      const frame = document.querySelector('.dude-review-frame'), at = box(frame), mark = document.querySelector('.dude-review-overlay g[data-annotation] rect');
      const buttons = [...tools.querySelectorAll('button')], places = buttons.map(box);
      return {
        palette, frame: at, size: [frame.clientWidth, frame.clientHeight], offset: tools.dataset.reviewToolsOffset,
        area: document.querySelector('.dude-review-engine').getBoundingClientRect().height,
        mark: mark && [box(mark).left - at.left, box(mark).top - at.top],
        controls: buttons.length, columns: new Set(places.slice(2, 9).map(place => place.left)).size, inBand: inside(palette, band),
        unreachable: buttons.filter((node, index) => {
          const place = places[index], hit = document.elementFromPoint((place.left + place.right) / 2, (place.top + place.bottom) / 2);
          return !inside(place, palette) || place.right - place.left < 24 || place.bottom - place.top < 24 || !node.contains(hit);
        }).map(node => node.getAttribute('aria-label')),
        wider: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    })()`);
    const reachable = async (label, columns) => {
      const now = await layout();
      assert.deepEqual([now.controls, now.columns, now.inBand, now.unreachable, now.wider], [12, columns, true, [], false], label);
      return now;
    };
    const grip = `document.querySelector('[data-review-tools-grip]')`, menu = `document.querySelector('[data-review-tools-menu]')`;
    const pick = async name => {
      await click(page, grip);
      await click(page, `[...document.querySelectorAll('[data-review-tools-menu] [role="menuitem"]')].find(node => node.innerText.trim() === ${JSON.stringify(name)})`);
      await until(() => evaluate(page, `!${menu}`), 'closed tool positions');
    };
    const centerOf = expression => evaluate(page, `(() => { const box = ${expression}.getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2]; })()`);

    // Every control is in reach in Play and in Pause, in one column and, in a short panel, in two.
    await reachable('a tall panel in Play', 1);
    await viewport(page, 1000, 'light', 500);
    const playing = await reachable('a short panel in Play', 2);
    await pauseReview(page);
    assert.equal((await layout()).area, playing.area, 'the first screen in the strip takes no height from the area it was locked in');
    await drawBox(page, [60, 60], [200, 140]);
    await markupSaved(page);
    const home = await reachable('a short panel in Pause', 2), before = bytes();
    const storage = await evaluate(page, 'JSON.stringify([{ ...localStorage }, { ...sessionStorage }])');

    // A narrower panel keeps the locked screen and its mark, and pans it below the tools.
    await viewport(page, 640, 'light', 500);
    const narrow = await reachable('a narrow panel', 2);
    assert.deepEqual([narrow.size, narrow.mark, narrow.offset], [home.size, home.mark, '0,0']);
    await evaluate(page, `document.querySelector('.dude-review-engine').focus({ preventScroll: true })`);
    for (let count = 0; count < 3; count += 1) await press(page, 'ArrowRight');
    const panned = await until(async () => { const now = await layout(); return now.frame.left < narrow.frame.left - 20 && now; }, 'a panned screen');
    assert.deepEqual([panned.mark, panned.palette], [narrow.mark, narrow.palette]);
    await viewport(page, 1000, 'light', 500);

    // The grip's menu is the way to move the tools without a drag. Its keys and a press outside stay out of the markup.
    await click(page, grip);
    assert.deepEqual(await until(() => evaluate(page, `${menu} && [...${menu}.querySelectorAll('[role="menuitem"]')].map(node => node.innerText.trim())`), 'tool positions'),
      ['Top left', 'Top right', 'Bottom left', 'Bottom right', 'Reset to default spot']);
    await until(() => evaluate(page, `${menu}.contains(document.activeElement)`), 'the focus in the tool positions');
    await press(page, 'Delete');
    await onScreen(page, [400, 100]);
    await until(() => evaluate(page, `!${menu}`), 'a press outside closes the menu');
    assert.equal(await evaluate(page, `document.querySelectorAll('.dude-review-overlay g[data-annotation]').length`), 1);
    await pick('Bottom right');
    const parked = await reachable('tools at the bottom right', 2);
    assert.notEqual(parked.offset, '0,0');
    assert.deepEqual(parked.frame, home.frame, 'the tools never move the screen');

    // Source, a narrower panel, and leaving Review all keep that spot.
    await click(page, button('Source'));
    await press(page, 'Escape');
    await until(() => evaluate(page, `document.activeElement === (${button('Source')})`), 'Source closed');
    await viewport(page, 700, 'light', 500);
    await reachable('parked tools in a narrow panel', 2);
    await viewport(page, 1000, 'light', 500);
    await click(page, button('Back'));
    await openFeatureReview(page);
    await until(() => evaluate(page, `Boolean(document.querySelector('.dude-review-overlay g[data-annotation]')?.getClientRects().length)`), 'the locked screen again');
    const returned = await reachable('after Back and Open Review', 2);
    assert.deepEqual([returned.offset, returned.frame, returned.mark], [parked.offset, home.frame, home.mark]);

    // Keys move the tools in steps, a drag moves them freely, and each direction starts at its own home.
    await evaluate(page, `${grip}.focus()`);
    const offsets = [];
    for (const [key, modifiers] of [['Home', 0], ['ArrowRight', 0], ['ArrowRight', 8], ['Home', 0]]) {
      await press(page, key, key, modifiers);
      offsets.push((await layout()).offset);
    }
    assert.deepEqual(offsets, ['0,0', '16,0', '64,0', '0,0']);
    assert.equal(await evaluate(page, `[...document.querySelectorAll('[role="status"]')].some(node => node.textContent.trim() === 'Tools at the default spot.')`), true);
    const from = await centerOf(grip);
    await mouse(page, from, [from[0] + 120, from[1] + 10]);
    await until(async () => (await layout()).offset !== '0,0', 'dragged tools');
    assert.equal(await evaluate(page, `Boolean(${menu})`), false, 'a drag opens no menu');
    await click(page, reviewTool('Switch tools to horizontal'));
    assert.equal((await reachable('horizontal tools', 7)).offset, '0,0');
    await click(page, reviewTool('Switch tools to vertical'));
    assert.deepEqual([(await layout()).palette, bytes(), await evaluate(page, 'JSON.stringify([{ ...localStorage }, { ...sessionStorage }])')], [home.palette, before, storage],
      'moving the tools saves nothing');

    // A screen belongs to the appearance it was locked in. The notice says how to go on, and changing back is enough.
    const marks = `document.querySelectorAll('.dude-review-overlay g[data-annotation]').length`;
    await viewport(page, 1000, 'dark', 500);
    await until(async () => (await notice()).startsWith('The display settings changed'), 'the appearance notice');
    assert.match(await notice(), /Change back, or remove them to go on\.$/);
    assert.deepEqual([await evaluate(page, marks), await evaluate(page, `${reviewTool('Box (B)')}.getAttribute('aria-disabled')`), bytes()], [0, 'true', before]);
    await viewport(page, 1000, 'light', 500);
    await until(async () => await evaluate(page, marks) === 1 && await notice() === '', 'the same screen in its own appearance');
    assert.equal(bytes(), before);
  });
});

test('T012 review regression: master-detail selection and focusable saved state stay non-vacuous', {
  timeout: 120_000,
  concurrency: false,
}, async (context) => {
  await withReview(context, 't012-marks-list', { height: 700 }, async ({ page, saved, bytes, saves, focus, ask }) => {
    const comments = count => button(`Comments (${count})`), save = button('Save markup'), rowButton = index => `document.querySelectorAll('li[data-annotation-id] > button')[${index}]`;
    const list = () => evaluate(page, `(() => {
      const luminance = color => { const [r, g, b] = color.match(/[\\d.]+/g).map(Number).map(value => value / 255).map(value => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const contrast = (a, b) => { const [dark, light] = [luminance(a), luminance(b)].sort((one, two) => one - two); return (light + 0.05) / (dark + 0.05); };
      const drawer = document.querySelector('.dude-review-drawer'), view = drawer.getBoundingClientRect(), paper = getComputedStyle(drawer).backgroundColor;
      const rows = [...drawer.querySelectorAll('li[data-annotation-id]')], chosen = rows.findIndex(row => row.querySelector('button[aria-current="true"]'));
      const box = rows[chosen]?.querySelector('textarea').getBoundingClientRect(), edge = chosen < 0 ? null : getComputedStyle(rows[chosen].firstElementChild).borderTopColor;
      return {
        rows: rows.length, chosen, current: drawer.querySelectorAll('li [aria-current="true"]').length, editors: drawer.querySelectorAll('.dude-mark-editor').length,
        shown: Boolean(box) && box.top >= view.top && box.bottom <= view.bottom + 1, distinct: edge && contrast(edge, paper) >= 3,
        others: rows.some((row, index) => index !== chosen && getComputedStyle(row.firstElementChild).borderTopColor === edge),
        small: [...drawer.querySelectorAll('button, input, textarea')].filter(node => { const { width, height } = node.getBoundingClientRect(); return width < 24 || height < 24; }).length,
      };
    })()`);
    const chosen = async (label, rows, index) => {
      const expected = { rows, chosen: index, current: 1, editors: 1, shown: true, distinct: true, others: false, small: 0 };
      await until(async () => isDeepStrictEqual(await list(), expected), label).catch(async () => assert.deepEqual(await list(), expected, label));
    };
    const settled = () => evaluate(page, 'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');

    for (const theme of /** @type {const} */ (['light', 'dark'])) {
      await viewport(page, 1440, theme, 700);
      await pauseReview(page);
      const home = await evaluate(page, `document.querySelector('.dude-review-frame').getBoundingClientRect().left`);
      for (let index = 0; index < 8; index += 1) await drawBox(page, [60 + index * 150, 60], [100 + index * 150, 100]);
      await markupSaved(page);

      // The last mark is the chosen one. Comments opens on it, with the whole comment field in view and in focus.
      await click(page, comments(8));
      await chosen(`${theme}: opened`, 8, 7);
      await until(async () => await focus() === 'Comment (optional)', 'the comment field has the focus');

      // Focus moves on its own; only a press chooses. Looking back at the first marks is not undone.
      await evaluate(page, `${rowButton(6)}.focus()`);
      await press(page, 'Shift', 'ShiftLeft', 8);
      const ring = await evaluate(page, `(() => { const style = getComputedStyle(document.activeElement); return [style.outlineStyle, style.outlineWidth, document.activeElement.getAttribute('aria-current')]; })()`);
      assert.deepEqual(ring, ['solid', '2px', null], `${theme}: the focused row is not the chosen one`);
      await evaluate(page, `${rowButton(0)}.scrollIntoView()`);
      await settled();
      assert.equal(await evaluate(page, `(() => { const box = ${rowButton(0)}.getBoundingClientRect(); return document.querySelector('.dude-review-drawer').contains(document.elementFromPoint(box.x + 8, box.y + 8)) && box.top > 0; })()`), true, `${theme}: the list stays where it was scrolled`);
      await evaluate(page, `${rowButton(6)}.focus()`);
      await press(page, 'Enter');
      await chosen(`${theme}: chosen by key`, 8, 6);

      // Deleting leaves no row marked, and Undo and Redo do not bring back an old choice.
      await click(page, button('Delete mark'));
      await until(async () => (await list()).rows === 7, `${theme}: deleted mark`);
      assert.deepEqual([(await list()).current, (await list()).editors, await focus()], [0, 0, '1 Screen A'], `${theme}: nothing is chosen after Delete`);
      await click(page, `document.querySelector('[aria-label="Close comments"]')`);
      await until(() => evaluate(page, `document.activeElement === (${comments(7)})`), 'the closed list returns the focus');
      await click(page, reviewTool('Undo on this screen'));
      await until(() => evaluate(page, `Boolean(${comments(8)})`), 'the mark again');
      await click(page, reviewTool('Redo on this screen'));
      await until(() => evaluate(page, `Boolean(${comments(7)})`), 'the mark gone again');
      await click(page, comments(7));
      assert.equal((await list()).current, 0, `${theme}: nothing is chosen after Redo`);
      await click(page, rowButton(2));
      await chosen(`${theme}: chosen by pointer`, 7, 2);

      // A place can be typed. A refused one leaves the mark where it was.
      const x1 = field('X1'), left = async () => evaluate(page, `${x1}.value`);
      const start = await left();
      await fill(page, x1, '999999');
      await press(page, 'Tab');
      await until(async () => await left() === start, `${theme}: a refused place is taken back`);
      await fill(page, x1, String(Number(start) + 7));
      await press(page, 'Tab');
      await until(() => saved()?.snapshots[0].annotations[2].x1 === Number(start) + 7, `${theme}: the typed place is saved`);
      await markupSaved(page);

      // While Comments covers more or less of the screen, the chosen mark at its far end moves beside the list
      // as long as there is room. Closing the list puts the screen back and leaves no empty strip.
      await click(page, rowButton(6));
      for (const width of theme === 'light' ? [1440, 1100, 768, 360] : [1440]) {
        await viewport(page, width, theme, 700);
        await chosen(`${width}px`, 7, 6);
        assert.equal(await evaluate(page, 'document.documentElement.scrollWidth <= document.documentElement.clientWidth'), true, `${width}px has no sideways scrolling`);
        if (width > 360) await until(() => evaluate(page, `(() => {
          const id = document.querySelector('li[data-annotation-id]:has([aria-current="true"])').dataset.annotationId, [mark, band, list] = ['.dude-review-overlay g[data-annotation="' + id + '"] rect', '.dude-review-engine', '.dude-review-drawer']
            .map(selector => document.querySelector(selector).getBoundingClientRect());
          return mark.left >= band.left && mark.right <= list.left;
        })()`), `${width}px: the chosen mark beside Comments`);
      }
      await viewport(page, 1440, theme, 700);
      await click(page, `document.querySelector('[aria-label="Close comments"]')`);
      await until(() => evaluate(page, `document.querySelector('.dude-review-frame').getBoundingClientRect().left === ${home}`), `${theme}: the screen in its place again`);

      // A saved draft keeps Save markup in the Tab order. It says why it is off, and no press saves again.
      await markupSaved(page);
      await click(page, button('Source'));
      await press(page, 'Escape');
      await until(() => evaluate(page, `document.activeElement === (${button('Source')})`), 'focus before Save markup');
      await pressNavigationKey(page, 'Tab');
      const count = saves.length, before = bytes();
      assert.deepEqual([await focus(), await evaluate(page, `document.activeElement.getAttribute('aria-disabled')`), await evaluate(page, describedText(save))],
        ['Save markup', 'true', 'Markup is already saved. Your work is kept as you go, so there is nothing waiting to save.']);
      await press(page, 'Enter');
      await press(page, ' ', 'Space');
      await mouse(page, await evaluate(page, `(() => { const box = ${save}.getBoundingClientRect(); return [box.x + 9, box.y + 9]; })()`));
      await settled();
      assert.deepEqual([saves.length, bytes()], [count, before], `${theme}: a saved draft is not saved again`);

      // A change turns it on, and one press saves at once.
      await evaluate(page, `document.querySelector('.dude-review-overlay').focus()`);
      await press(page, 'ArrowRight');
      await until(() => evaluate(page, `!${save}.matches('[aria-disabled="true"]')`), 'something to save');
      await evaluate(page, `${save}.click()`);
      await markupSaved(page);
      assert.equal(saves.length, count + 1);
      assert.notEqual(bytes(), before);

      // Removing a marked screen asks first, and says how much goes with it.
      await click(page, `document.querySelector('[aria-label="Remove Screen A"]')`);
      await visible(page, 'Screen A has 7 marks.');
      await ask('Remove screen');
      await reviewPlays(page, `${theme}: Play without screens`);
    }
  });
});

test('T012 review regression: double-click opens an annotation comment while drawing, dragging, and empty space stay unchanged', {
  timeout: 180_000,
  concurrency: false,
}, async (context) => {
  if (!browserReady(context)) return;
  const output = evidence(context, 't012-open-comment');
  const board = installEmptyBoard();
  let browserState;
  let fixture;
  let publication;
  const runtimeErrors = [];
  const observations = {
    convention: {
      open: 'Explorer, mail lists, and drawing tools all open the item under a double-click; Enter opens the selected one.',
      badge: 'A numbered annotation badge belongs to the mark it labels, as a PDF review pin does, so pressing the number presses that mark.',
      face: 'A drawn rectangle answers to its whole face like its highlight sibling; topmost-first keeps a later drawing inside an earlier one selectable.',
      pinned: 'The locked screen keeps its size, so revealing a comment must not move, resize, or scroll the mock.',
    },
    face: null,
    badge: null,
    doubleClick: null,
    shape: null,
    keyboard: null,
    emptySpace: null,
    gestureBounds: null,
    drawing: null,
    precedence: null,
    dragAndResize: null,
    dragPriming: null,
    commentField: null,
    commentPin: null,
    pickerAndKeyboard: null,
    accessibility: null,
    frame: null,
    runtimeErrors,
  };
  context.after(() => writeEvidenceJson(output, 'open-comment.metrics', observations));
  try {
    // Arrange: one disposable provider root, a plain review fixture, and an
    // owned browser profile. No user review directory is a fixture.
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t012-open-comment-'));
    const feature = createIdea(
      root,
      903,
      'open-comment-regression',
      'defined',
      '# Tasks\n\n- [x] T001@dddddddd Closed fixture remains review-eligible.\n',
    );
    const preview = createPreview(root, /** @type {any} */ (feature));
    fixture = await createFixture(root);
    const scope = {
      kind: 'feature',
      ideaPath: feature.ideaPath,
      specPath: feature.specPath,
    };
    const request = requestFor(fixture, 'preview', preview, scope);
    request.prompt = 'Comment on the marked regions of this mock.';
    publication = await publish(fixture, request);
    browserState = await startBrowser(2, true);
    const { page } = browserState;
    page.on('Runtime.exceptionThrown', event => runtimeErrors.push(event));
    await viewport(page, 1000, 'light', 900, 2);
    await page.send('Page.navigate', {url:fixture.instance.url});
    await visible(page, 'Connected');
    await choose(page, 'Show', 'Closed');
    await until(() => evaluate(page, `document.querySelectorAll('[data-work-path]').length === 1`), '1 closed work item');
    await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
    await openFeatureReview(page);
    await pauseReview(page);

    const tool = label => `document.querySelector('[data-review-tools] [aria-label="${label}"]')`;
    const workingFile = () => {
      const reviews = path.join(
        root,
        ...path.posix.dirname(feature.specPath).split('/'),
        'reviews',
      );
      if (!fs.existsSync(reviews)) return null;
      const submission = fs.readdirSync(reviews).find(name =>
        fs.existsSync(path.join(reviews, name, 'working.json')));
      return submission ? path.join(reviews, submission, 'working.json') : null;
    };
    const workingState = () => {
      const file = workingFile();
      if (!file) return null;
      const { snapshots, ...state } = JSON.parse(fs.readFileSync(file, 'utf8')).state;
      return { ...state, view: snapshots[0]?.view, annotations: snapshots[0]?.annotations ?? [] };
    };
    const frameSnapshot = () => evaluate(page, `(() => {
      const frame = document.querySelector('.dude-review-frame');
      const overlay = document.querySelector('.dude-review-overlay');
      const box = frame.getBoundingClientRect();
      return {
        rect:{top:box.top,left:box.left,width:box.width,height:box.height},
        clientWidth:frame.clientWidth,clientHeight:frame.clientHeight,
        viewBox:overlay.getAttribute('viewBox'),
      };
    })()`);
    const frame = await frameSnapshot();
    assert.ok(frame.clientWidth >= 900 && frame.clientHeight >= 360,
      `the reviewed frame must hold the marked regions: ${JSON.stringify(frame)}`);
    const descriptions = await evaluate(page, `(() => {
      const root = document.querySelector('.dude-review-engine');
      const overlay = document.querySelector('.dude-review-overlay');
      return {
        root:{
          role:root?.getAttribute('role') || null,
          name:root?.getAttribute('aria-label') || null,
          description:root?.getAttribute('aria-description') || null,
        },
        overlay:{
          role:overlay?.getAttribute('role') || null,
          name:overlay?.getAttribute('aria-label') || null,
          description:overlay?.getAttribute('aria-description') || null,
        },
      };
    })()`);
    assert.deepEqual(descriptions, {
      root:{
        role:'region',
        name:'Review viewport',
        description:'Use arrow keys to pan when the panel is smaller than the locked screen.',
      },
      overlay:{
        role:'group',
        name:'Screen A, locked. Select tool.',
        description:'With the Select tool, double-click an annotation or its number to write its comment. With a drawing tool, the selected annotation keeps its handles for resizing and its border for moving, and two presses on that border write its comment. With the Comment tool, press a pin you already placed to select it, drag it to move it, and press it twice to write its comment, while a press anywhere else places another pin. Enter does the same for the selected annotation. Arrow keys move it, and with Shift they resize a box, circle, or highlight.',
      },
    }, 'pan and annotation-open instructions remain on their separate accessible surfaces');
    const descriptionTree = await page.send('Accessibility.getFullAXTree');
    const describedSurface = name => descriptionTree.nodes.filter(node =>
      !node.ignored && node.name?.value === name).map(node => ({
        role:node.role?.value ?? null,
        description:node.description?.value ?? null,
      }));
    assert.deepEqual(describedSurface('Review viewport'), [{
      role:'region',
      description:descriptions.root.description,
    }], 'the native accessibility tree exposes only the root pan instruction on Review viewport');
    assert.deepEqual(
      describedSurface('Screen A, locked. Select tool.'),
      [{role:'group',description:descriptions.overlay.description}],
      'the native accessibility tree exposes both open gestures only on the reviewed document',
    );
    observations.accessibility = {
      dom:descriptions,
      ax:{
        root:describedSurface('Review viewport'),
        overlay:describedSurface('Screen A, locked. Select tool.'),
      },
    };
    // Every mock point is proved to land on the annotation overlay before it
    // is pressed, so no assertion rests on a guess about where the floating
    // palette, a disclosure, or the mock's own content sits.
    const at = async (x, y) => {
      const point = {x:frame.rect.left + x, y:frame.rect.top + y};
      assert.equal(await evaluate(page, `Boolean(document.elementFromPoint(${point.x}, ${point.y})
        ?.closest('.dude-review-overlay'))`), true,
      `mock point ${x},${y} must land on the reviewed overlay`);
      return point;
    };
    const dragMouse = async (from, to, steps = 6) => {
      await page.send('Input.dispatchMouseEvent', {type:'mouseMoved', ...from});
      await page.send('Input.dispatchMouseEvent', {
        type:'mousePressed', ...from, button:'left', buttons:1, clickCount:1,
      });
      for (let step = 1; step <= steps; step += 1) {
        await page.send('Input.dispatchMouseEvent', {
          type:'mouseMoved',
          x:from.x + (to.x - from.x) * step / steps,
          y:from.y + (to.y - from.y) * step / steps,
          button:'left',
          buttons:1,
        });
      }
      await page.send('Input.dispatchMouseEvent', {
        type:'mouseReleased', ...to, button:'left', buttons:0, clickCount:1,
      });
    };
    const clickMouse = async (point, clicks = 1) => {
      await page.send('Input.dispatchMouseEvent', {type:'mouseMoved', x:point.x, y:point.y});
      for (let clickCount = 1; clickCount <= clicks; clickCount += 1) {
        await page.send('Input.dispatchMouseEvent', {
          type:'mousePressed', x:point.x, y:point.y, button:'left', buttons:1, clickCount,
        });
        await page.send('Input.dispatchMouseEvent', {
          type:'mouseReleased', x:point.x, y:point.y, button:'left', buttons:0, clickCount,
        });
      }
    };
    await evaluate(page, `(() => {
      window.__t012OpenCommentPresses = [];
      document.addEventListener('pointerdown', event => {
        if (!event.isTrusted || !event.target.closest?.('.dude-review-overlay')) return;
        window.__t012OpenCommentPresses.push({
          at:event.timeStamp,
          x:event.clientX,
          y:event.clientY,
          annotation:event.target.closest('g[data-annotation]')?.dataset.annotation || null,
        });
      }, {capture:true});
    })()`);
    const pressCount = () => evaluate(page, 'window.__t012OpenCommentPresses.length');
    const pressesSince = start => evaluate(page,
      `window.__t012OpenCommentPresses.slice(${start})`);
    const pairMetrics = presses => ({
      count:presses.length,
      elapsed:presses.length === 2 ? presses[1].at - presses[0].at : null,
      distance:presses.length === 2
        ? Math.hypot(presses[1].x - presses[0].x, presses[1].y - presses[0].y) : null,
      annotations:presses.map(press => press.annotation),
    });
    const settle = () => evaluate(page,
      'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    const separate = () => new Promise(resolve => setTimeout(resolve, 650));
    // Wait for saved, still chrome before each drawing gesture, the way the
    // rest of this suite waits for autosave before its next annotation.
    const quiet = async label => {
      await markupSaved(page);
      let prior = null;
      let stable = 0;
      await until(async () => {
        const now = JSON.stringify(await frameSnapshot());
        stable = now === prior ? stable + 1 : 0;
        prior = now;
        return stable >= 3;
      }, `stable reviewed frame before ${label}`);
    };
    const commentsOpen = () => evaluate(page,
      `Boolean(document.querySelector('[aria-label="Close comments"]'))`);
    const closeComments = async label => {
      await clickAtCurrentPosition(page, `document.querySelector('[aria-label="Close comments"]')`);
      await until(async () => !await commentsOpen(), `Comments closed after ${label}`);
      await settle();
    };
    const markedRow = () => evaluate(page, `document.querySelector(
      '[data-annotation-id]:has(> [aria-current="true"])'
    )?.dataset.annotationId ?? null`);
    const focusedComment = () => evaluate(page, `(() => {
      const node = ${field('Comment (optional)')};
      return Boolean(node) && !node.disabled && document.activeElement === node;
    })()`);
    const resetPress = async label => {
      assert.ok(workingState()?.selectedId,
        `${label} starts with a selected marker so the empty press has an observable result`);
      await clickMouse(await at(760, 330));
      await until(() => workingState()?.selectedId === null,
        `empty-space reset before ${label}`);
      await settle();
      assert.equal(await commentsOpen(), false, `${label} starts with Comments closed`);
    };
    // Press the number a reviewer actually sees: the painted disc, read from
    // the overlay rather than recomputed, and away from the shape it labels so
    // neither that shape's face nor its tolerance can be the answer.
    const numberPoint = number => evaluate(page, `(() => {
      const label = [...document.querySelectorAll('.dude-review-overlay g[data-annotation] text')]
        .find(node => node.textContent.trim() === '${number}');
      if (!label) return null;
      const group = label.closest('g[data-annotation]');
      const disc = group.querySelector('circle');
      const shape = group.querySelector('rect');
      const badge = disc.getBoundingClientRect();
      const painted = shape.getBoundingClientRect();
      const point = {x:badge.left + badge.width * 0.3, y:badge.top + badge.height * 0.3};
      const hit = document.elementFromPoint(point.x, point.y);
      return {
        ...point,
        id:group.dataset.annotation,
        number:label.textContent.trim(),
        onBadge:hit === disc || hit === label,
        gap:{x:painted.left - point.x, y:painted.top - point.y},
      };
    })()`);

    // Act: draw one wide box, then a smaller one wholly inside it, so the face
    // rule and its topmost-first precedence are both exercised.
    await revealFloatingTool(page, 'Box (B)');
    await clickAtCurrentPosition(page, tool('Box (B)'));
    await quiet('the outer box');
    await dragMouse(await at(160, 90), await at(520, 300));
    await until(() => workingState()?.annotations?.length === 1, 'outer box autosaved');
    await quiet('the inner box');
    await dragMouse(await at(380, 200), await at(470, 280));
    await until(() => workingState()?.annotations?.length === 2, 'inner box autosaved');
    const [outer, inner] = workingState().annotations.map(item => item.id);
    assert.deepEqual(
      workingState().annotations.map(item => ({
        selector:item.element?.selector ?? null,
        scrollBasis:Array.isArray(item.scrollBasis),
      })),
      [
        {selector:'main',scrollBasis:true},
        {selector:'main',scrollBasis:true},
      ],
      'pointer-created boxes still retain their inspected element anchors',
    );
    const pinnedFrame = await frameSnapshot();
    assert.deepEqual(pinnedFrame, frame, 'drawing leaves the locked frame exactly as it is');
    // 100: while Comments covers the opened mark, the locked screen slides
    // aside to show it. Nothing else about the frame may change.
    const frameUnderComments = async () => {
      const next = await frameSnapshot();
      return { ...next, rect: { ...next.rect, left: pinnedFrame.rect.left } };
    };

    await revealFloatingTool(page, 'Select (V)');
    await clickAtCurrentPosition(page, tool('Select (V)'));
    await until(() => workingState()?.tool === 'select', 'select tool chosen');

    // Assert: a rectangle answers to its whole face, and the drawing made
    // inside it still takes its own press.
    await clickMouse(await at(240, 150));
    await until(() => workingState()?.selectedId === outer,
      'a press inside the outer box selects it');
    await clickMouse(await at(425, 240));
    await until(() => workingState()?.selectedId === inner,
      'a press inside both boxes selects the one drawn last');
    observations.face = {outer, inner, selected:workingState().selectedId};

    // Assert: the painted number selects the annotation it labels.
    const badge = await numberPoint(1);
    assert.equal(badge?.id, outer, 'annotation 1 paints its number for the outer box');
    assert.equal(badge.onBadge, true, 'the press lands on the painted number itself');
    assert.ok(badge.gap.x > 8 && badge.gap.y > 8,
      `the number sits beyond the shape face and its tolerance: ${JSON.stringify(badge.gap)}`);
    await clickMouse(badge);
    await until(() => workingState()?.selectedId === outer,
      'pressing the number selects its annotation');
    observations.badge = badge;

    // Assert: double-clicking that number opens its comment, ready to type.
    assert.equal(await commentsOpen(), false, 'Comments is closed before the gesture');
    await resetPress('the exact two-press badge gesture');
    const badgePressStart = await pressCount();
    await clickMouse(badge, 2);
    const badgePresses = pairMetrics(await pressesSince(badgePressStart));
    assert.equal(badgePresses.count, 2, 'the badge gesture contains exactly two trusted presses');
    assert.ok(badgePresses.elapsed >= 0 && badgePresses.elapsed <= 500,
      `the badge presses stay inside 500 ms: ${JSON.stringify(badgePresses)}`);
    assert.ok(badgePresses.distance <= 4,
      `the badge presses stay inside 4 px: ${JSON.stringify(badgePresses)}`);
    assert.deepEqual(badgePresses.annotations, [outer, outer],
      'both trusted presses land on the painted badge for the outer annotation');
    await until(async () => await commentsOpen() && await focusedComment(),
      'double-clicking the number opens its focused comment field');
    assert.equal(await markedRow(), outer, 'the opened comment belongs to the pressed annotation');
    assert.deepEqual(await frameUnderComments(), pinnedFrame,
      'opening Comments from the number keeps the size and height of the locked frame');
    const beside = await evaluate(page, `(() => {
      const mark = document.querySelector('.dude-review-overlay g[data-annotation="${outer}"] rect').getBoundingClientRect();
      const drawer = document.querySelector('.dude-review-drawer').getBoundingClientRect();
      return { mark: mark.right, drawer: drawer.left };
    })()`);
    assert.ok(beside.mark <= beside.drawer, `the opened mark stays visible beside Comments: ${JSON.stringify(beside)}`);
    await page.send('Input.insertText', {text:'Opened from the number.'});
    await until(() => workingState()?.annotations
      .find(item => item.id === outer)?.comment === 'Opened from the number.',
    'typing lands on the double-clicked annotation');
    assert.equal(workingState().annotations.find(item => item.id === inner).comment, '',
      'typing into the focused outer field does not change the other annotation');
    observations.doubleClick = {
      id:outer,
      comment:workingState().annotations.find(item => item.id === outer).comment,
      presses:badgePresses,
      frame:await frameSnapshot(),
    };
    await closeComments('the number gesture');
    assert.deepEqual(await frameSnapshot(), pinnedFrame, 'closing Comments puts the locked screen back');

    // Assert: the same gesture on the shape itself opens that shape's comment.
    await resetPress('the exact two-press shape gesture');
    const shapePoint = await at(425, 240);
    const shapePressStart = await pressCount();
    await clickMouse(shapePoint, 2);
    const shapePresses = pairMetrics(await pressesSince(shapePressStart));
    assert.equal(shapePresses.count, 2, 'the shape gesture contains exactly two trusted presses');
    assert.ok(shapePresses.elapsed >= 0 && shapePresses.elapsed <= 500,
      `the shape presses stay inside 500 ms: ${JSON.stringify(shapePresses)}`);
    assert.ok(shapePresses.distance <= 4,
      `the shape presses stay inside 4 px: ${JSON.stringify(shapePresses)}`);
    await until(async () => await commentsOpen() && await focusedComment(),
      'double-clicking a shape opens its focused comment field');
    assert.equal(await markedRow(), inner, 'the inner shape owns the opened comment');
    assert.deepEqual(await frameUnderComments(), pinnedFrame,
      'opening Comments from the shape keeps the size and height of the locked frame');
    await until(() => workingState()?.selectedId === inner,
      'the shape gesture selection reaches the persisted working state');
    observations.shape = {
      id:inner,
      marked:await markedRow(),
      presses:shapePresses,
      frame:await frameSnapshot(),
    };
    await closeComments('the shape gesture');

    // Assert: Enter on the focused mock is the keyboard twin of that gesture.
    await evaluate(page, `document.querySelector('.dude-review-overlay').focus({preventScroll:true})`);
    await press(page, 'Enter');
    await until(async () => await commentsOpen() && await focusedComment(),
      'Enter opens the selected annotation comment');
    assert.equal(await markedRow(), inner, 'Enter opens the annotation that is selected');
    assert.deepEqual(await frameUnderComments(), pinnedFrame,
      'opening Comments from Enter keeps the size and height of the locked frame');
    observations.keyboard = {
      marked:await markedRow(),
      selected:workingState().selectedId,
      frame:await frameSnapshot(),
    };
    await closeComments('the keyboard gesture');

    // Assert: empty mock space opens nothing.
    const empty = await at(760, 150);
    await clickMouse(empty, 2);
    await settle();
    await until(() => workingState()?.selectedId === null,
      'an empty-space press still clears the selection, exactly as one press always did');
    assert.equal(await commentsOpen(), false, 'double-clicking empty space opens no comment');
    assert.equal(workingState().annotations.length, 2, 'and adds no annotation');
    observations.emptySpace = {point:empty, selectedId:workingState().selectedId};

    // Assert: both heuristic bounds are real gates. A slow second press, a
    // nearby-but-not-4px press, and a fast press on another marker all retain
    // ordinary selection without opening Comments.
    const outerPoint = await at(240, 150);
    const slowStart = await pressCount();
    await clickMouse(outerPoint);
    await new Promise(resolve => setTimeout(resolve, 650));
    await clickMouse(outerPoint);
    const slowPresses = pairMetrics(await pressesSince(slowStart));
    assert.equal(slowPresses.count, 2);
    assert.ok(slowPresses.elapsed > 500,
      `the negative timing probe must cross 500 ms: ${JSON.stringify(slowPresses)}`);
    assert.ok(slowPresses.distance <= 4);
    await until(() => workingState()?.selectedId === outer,
      'slow presses retain ordinary marker selection');
    assert.equal(await commentsOpen(), false, 'a slow second press does not open Comments');

    await resetPress('the displaced same-marker presses');
    const displacedStart = await pressCount();
    await clickMouse(outerPoint);
    await clickMouse(await at(255, 150));
    const displacedPresses = pairMetrics(await pressesSince(displacedStart));
    assert.equal(displacedPresses.count, 2);
    assert.ok(displacedPresses.elapsed >= 0 && displacedPresses.elapsed <= 500,
      `the displaced presses must stay inside 500 ms: ${JSON.stringify(displacedPresses)}`);
    assert.ok(displacedPresses.distance > 4,
      `the negative distance probe must cross 4 px: ${JSON.stringify(displacedPresses)}`);
    await until(() => workingState()?.selectedId === outer,
      'displaced presses on the same marker retain ordinary selection');
    assert.equal(await commentsOpen(), false, 'presses farther than 4 px do not open Comments');

    await resetPress('the different-marker presses');
    const differentStart = await pressCount();
    await clickMouse(outerPoint);
    await clickMouse(shapePoint);
    const differentPresses = pairMetrics(await pressesSince(differentStart));
    assert.equal(differentPresses.count, 2);
    assert.ok(differentPresses.elapsed >= 0 && differentPresses.elapsed <= 500,
      `the different-marker presses must stay inside 500 ms: ${JSON.stringify(differentPresses)}`);
    assert.ok(differentPresses.distance > 4);
    await until(() => workingState()?.selectedId === inner,
      'the second ordinary press selects the different marker');
    assert.equal(await commentsOpen(), false, 'a fast press on a different marker does not open Comments');
    observations.gestureBounds = {
      slow:slowPresses,
      displaced:displacedPresses,
      different:{...differentPresses,selected:workingState().selectedId},
    };

    // Assert: a drawing tool keeps its own double-press, and still draws.
    await revealFloatingTool(page, 'Box (B)');
    await clickAtCurrentPosition(page, tool('Box (B)'));
    await until(() => workingState()?.tool === 'box', 'box tool restored for the drawing check');
    await clickMouse(await at(700, 240), 2);
    await settle();
    assert.equal(await commentsOpen(), false,
      'a drawing-tool double-press on empty space opens no comment');
    assert.equal(workingState().annotations.length, 2, 'and a zero-size double-press draws nothing');
    await dragMouse(await at(640, 60), await at(860, 160));
    await until(() => workingState()?.annotations?.length === 3,
      'drawing still works immediately after a double-press');
    // That new box stays selected, and its corner handle now answers to a
    // drawing-mode press. Clear the selection through the existing tools so the
    // two overlapping badges can still be arranged from the same coordinates.
    await revealFloatingTool(page, 'Select (V)');
    await clickAtCurrentPosition(page, tool('Select (V)'));
    await until(() => workingState()?.tool === 'select',
      'select tool chosen to clear the selection before the badge fixture');
    await clickMouse(await at(760, 330));
    await until(() => workingState()?.selectedId === null,
      'no annotation is selected while the overlapping-badge fixture is drawn');
    await revealFloatingTool(page, 'Box (B)');
    await clickAtCurrentPosition(page, tool('Box (B)'));
    await until(() => workingState()?.tool === 'box', 'box tool re-armed for the second nearby box');
    await settle();
    await dragMouse(await at(644, 64), await at(820, 145));
    await until(() => workingState()?.annotations?.length === 4,
      'a second nearby box supplies two genuinely overlapping badge discs');
    const [, , badgeUnder, badgeOver] = workingState().annotations.map(item => item.id);
    observations.drawing = {annotations:workingState().annotations.length};

    // Assert: where two badge discs overlap away from either box face, the
    // later painted annotation wins the same topmost-first scan as shapes.
    await revealFloatingTool(page, 'Select (V)');
    await clickAtCurrentPosition(page, tool('Select (V)'));
    await until(() => workingState()?.tool === 'select', 'select tool restored for the drag check');
    await clickMouse(outerPoint);
    await until(() => workingState()?.selectedId === outer,
      'a different annotation is selected before the overlapping badge press');
    const overlappingBadges = await evaluate(page, `(() => {
      const groups = [...document.querySelectorAll('.dude-review-overlay g[data-annotation]')];
      const read = id => {
        const group = groups.find(node => node.dataset.annotation === id);
        const disc = group?.querySelector('circle');
        const shape = group?.querySelector('rect');
        if (!group || !disc || !shape) return null;
        const badge = disc.getBoundingClientRect();
        const face = shape.getBoundingClientRect();
        return {
          id,
          center:{x:badge.left + badge.width / 2,y:badge.top + badge.height / 2},
          radius:Math.max(badge.width, badge.height) / 2,
          face:{left:face.left,top:face.top,right:face.right,bottom:face.bottom},
        };
      };
      const under = read(${JSON.stringify(badgeUnder)});
      const over = read(${JSON.stringify(badgeOver)});
      if (!under || !over) return null;
      const point = {
        x:Math.min(under.center.x, over.center.x) - 2,
        y:Math.min(under.center.y, over.center.y) - 2,
      };
      const describe = badge => ({
        ...badge,
        distance:Math.hypot(point.x - badge.center.x, point.y - badge.center.y),
        shapeAnswers:point.x >= badge.face.left - 8 && point.x <= badge.face.right + 8
          && point.y >= badge.face.top - 8 && point.y <= badge.face.bottom + 8,
      });
      const hit = document.elementFromPoint(point.x, point.y);
      return {
        ...point,
        badges:[describe(under),describe(over)],
        paintedAnnotation:hit?.closest('g[data-annotation]')?.dataset.annotation || null,
      };
    })()`);
    assert.ok(overlappingBadges, 'both nearby boxes paint numbered badge discs');
    for (const badgeMetric of overlappingBadges.badges) {
      assert.ok(badgeMetric.distance <= badgeMetric.radius,
        `the probe is inside both painted badge discs: ${JSON.stringify(badgeMetric)}`);
      assert.equal(badgeMetric.shapeAnswers, false,
        `the badge probe is outside box ${badgeMetric.id} and its 8 px shape tolerance`);
    }
    assert.equal(overlappingBadges.paintedAnnotation, badgeOver,
      'the later annotation is visibly on top where the badge discs overlap');
    await clickMouse(overlappingBadges);
    await until(() => workingState()?.selectedId === badgeOver,
      'the topmost overlapping badge selects the annotation painted on top');
    assert.equal(await commentsOpen(), false, 'one overlapping-badge press does not open Comments');
    observations.precedence = {badges:overlappingBadges,selected:workingState().selectedId};

    // Assert: a drag beginning on the qualifying second press still moves the
    // annotation and never reveals Comments.
    await resetPress('the second-press drag');
    const before = workingState().annotations.find(item => item.id === inner);
    const secondDragStart = await pressCount();
    await clickMouse(shapePoint);
    await dragMouse(shapePoint, await at(465, 260));
    const secondDragPresses = pairMetrics(await pressesSince(secondDragStart));
    assert.equal(secondDragPresses.count, 2);
    assert.ok(secondDragPresses.elapsed >= 0 && secondDragPresses.elapsed <= 500,
      `the drag starts on a timely second press: ${JSON.stringify(secondDragPresses)}`);
    assert.ok(secondDragPresses.distance <= 4,
      `the drag starts at the first press position: ${JSON.stringify(secondDragPresses)}`);
    await until(() => {
      const next = workingState()?.annotations.find(item => item.id === inner);
      return next && next.x1 === before.x1 + 40 && next.y1 === before.y1 + 20
        && next.x2 === before.x2 + 40 && next.y2 === before.y2 + 20;
    }, 'a drag beginning on the second face press still moves the annotation');
    assert.equal(await commentsOpen(), false,
      'moving on the qualifying second press suppresses comment reveal');

    // Assert: the selected northwest resize handle wins even at a point inside
    // its 9 px reach that is also visibly on the annotation badge.
    const moved = workingState().annotations.find(item => item.id === inner);
    const movedBounds = {
      left:Math.min(moved.x1, moved.x2),
      top:Math.min(moved.y1, moved.y2),
      right:Math.max(moved.x1, moved.x2),
      bottom:Math.max(moved.y1, moved.y2),
    };
    const handle = await at(movedBounds.left - 6, movedBounds.top - 6);
    const handleOverlap = await evaluate(page, `(() => {
      const point = ${JSON.stringify(handle)};
      const group = [...document.querySelectorAll('.dude-review-overlay g[data-annotation]')]
        .find(node => node.dataset.annotation === ${JSON.stringify(inner)});
      const disc = group?.querySelector('circle');
      const resize = document.querySelector('.dude-review-overlay [data-handle="nw"]');
      if (!disc || !resize) return null;
      const badge = disc.getBoundingClientRect();
      const grip = resize.getBoundingClientRect();
      const hit = document.elementFromPoint(point.x, point.y);
      return {
        point,
        badgeDistance:Math.hypot(
          point.x - badge.left - badge.width / 2,
          point.y - badge.top - badge.height / 2,
        ),
        badgeReach:Math.max(badge.width, badge.height) / 2 + 8,
        handleDistance:Math.hypot(
          point.x - grip.left - grip.width / 2,
          point.y - grip.top - grip.height / 2,
        ),
        paintedAnnotation:hit?.closest('g[data-annotation]')?.dataset.annotation || null,
      };
    })()`);
    assert.ok(handleOverlap);
    assert.ok(handleOverlap.handleDistance <= 9,
      `the resize probe is inside the handle radius: ${JSON.stringify(handleOverlap)}`);
    assert.ok(handleOverlap.badgeDistance <= handleOverlap.badgeReach,
      `the same resize probe is inside the badge grab radius: ${JSON.stringify(handleOverlap)}`);
    assert.equal(handleOverlap.paintedAnnotation, inner,
      'the pointer visibly lands on the numbered badge beneath the geometric handle radius');
    await dragMouse(handle, {x:handle.x - 20, y:handle.y - 15});
    await until(() => {
      const resized = workingState()?.annotations.find(item => item.id === inner);
      return resized && Math.min(resized.x1, resized.x2) === movedBounds.left - 26
        && Math.min(resized.y1, resized.y2) === movedBounds.top - 21
        && Math.max(resized.x1, resized.x2) === movedBounds.right
        && Math.max(resized.y1, resized.y2) === movedBounds.bottom;
    }, 'the corner handle resizes instead of moving the annotation through its badge');
    assert.equal(await commentsOpen(), false, 'resizing through the badge opens no comment');
    observations.dragAndResize = {
      before,
      secondPresses:secondDragPresses,
      moved,
      handleOverlap,
      resized:workingState().annotations.find(item => item.id === inner),
    };

    // Assert: Enter remains owned by Fluent controls outside the overlay. A
    // toolbar button changes tools, the element chooser opens its listbox, and
    // a comment-list option selects its own row without a surface-level open.
    const annotationsBeforeControls = structuredClone(workingState().annotations);
    await evaluate(page, `${tool('Line (L)')}.focus({preventScroll:true})`);
    await press(page, 'Enter');
    await until(() => workingState()?.tool === 'line',
      'Enter on a Fluent palette button activates that tool');
    assert.equal(await commentsOpen(), false, 'palette Enter does not open Comments');
    assert.deepEqual(workingState().annotations, annotationsBeforeControls,
      'palette Enter changes no annotation');

    await clickAtCurrentPosition(page, button('Notes and more'));
    await until(() => evaluate(page, `Boolean(${field('Choose an element')}
      ?.getClientRects().length)`), 'visible element chooser after box interactions');
    await evaluate(page, `${field('Choose an element')}.focus({preventScroll:true})`);
    await press(page, 'Enter');
    await until(() => evaluate(page, `Boolean(document.querySelector('[role="listbox"]')
      ?.getClientRects().length)`), 'Enter on the Fluent chooser opens its listbox');
    assert.equal(await commentsOpen(), false, 'chooser Enter does not open Comments');
    await clickAtCurrentPosition(page, `[...document.querySelectorAll('[role="option"]')]
      .find(node => node.textContent.trim() === 'Preserve the current user wording.')`);
    await until(() => evaluate(page, `!${button('Add comment')}.disabled
      && ${field('Choose an element')}.textContent.includes('Preserve the current user wording.')`),
    'the element picker retains the chosen real mock target');
    assert.equal(await commentsOpen(), false, 'choosing an element does not open an annotation comment');
    await clickAtCurrentPosition(page, button('Add comment'));
    await until(async () => workingState()?.annotations?.length === 5
      && await commentsOpen() && await focusedComment(),
    'the chosen element creates an anchored annotation in the focused editor');
    const anchored = workingState().annotations.at(-1);
    assert.equal(anchored.tool, 'comment');
    assert.equal(anchored.element?.selector, '#target',
      'the new annotation retains the exact chosen element identity');
    assert.equal(anchored.element?.text, 'Preserve the current user wording.');
    assert.ok(Array.isArray(anchored.scrollBasis),
      'the chosen-element annotation retains its verified scroll basis');
    assert.deepEqual(
      workingState().annotations.slice(0, 4).map(item => item.id),
      annotationsBeforeControls.map(item => item.id),
      'anchored creation preserves every existing box after interior hit testing',
    );

    const commentListBefore = structuredClone(workingState().annotations);
    const listOption = await evaluate(page, `(() => {
      const row = document.querySelector('li[data-annotation-id="${outer}"] > button');
      row?.focus({preventScroll:true});
      return row ? {
        focused:document.activeElement === row,
        label:row.innerText.replace(/\\s+/g, ' ').split(' · ')[0],
      } : null;
    })()`);
    assert.deepEqual(listOption, {
      focused:true,
      label:'1 Opened from the number. Box',
    }, 'the Comments list exposes a focused button for annotation 1');
    await press(page, 'Enter');
    await until(() => workingState()?.selectedId === outer,
      'Enter on the comment-list option performs its own row selection');
    assert.equal(await commentsOpen(), true, 'comment-list Enter keeps the existing drawer open');
    assert.equal(await markedRow(), outer, 'comment-list Enter marks the option it activated');
    assert.deepEqual(workingState().annotations, commentListBefore,
      'comment-list Enter edits no comment or geometry');
    observations.pickerAndKeyboard = {
      paletteTool:workingState().tool,
      target:{selector:anchored.element.selector,text:anchored.element.text},
      anchored:{id:anchored.id,scrollBasis:anchored.scrollBasis},
      listOption,
      selected:workingState().selectedId,
    };
    await closeComments('the element picker and comment-list Enter checks');

    // Assert: a press that dragged is not half of a double press. The single
    // press that follows it lands inside both heuristic bounds and must still
    // leave Comments closed.
    await revealFloatingTool(page, 'Select (V)');
    await clickAtCurrentPosition(page, tool('Select (V)'));
    await until(() => workingState()?.tool === 'select',
      'select tool restored after the palette Enter check');
    await resetPress('the drag-primed single press');
    const primedBefore = workingState().annotations.find(item => item.id === inner);
    const primedBounds = {
      left:Math.min(primedBefore.x1, primedBefore.x2),
      top:Math.min(primedBefore.y1, primedBefore.y2),
      right:Math.max(primedBefore.x1, primedBefore.x2),
      bottom:Math.max(primedBefore.y1, primedBefore.y2),
    };
    const primedPoint = await at(
      (primedBounds.left + primedBounds.right) / 2,
      (primedBounds.top + primedBounds.bottom) / 2,
    );
    const primedStart = await pressCount();
    await dragMouse(primedPoint, {x:primedPoint.x + 24, y:primedPoint.y}, 2);
    await clickMouse(primedPoint);
    const primedPresses = pairMetrics(await pressesSince(primedStart));
    assert.equal(primedPresses.count, 2);
    assert.ok(primedPresses.elapsed >= 0 && primedPresses.elapsed <= 500,
      `the press after the drag must land inside 500 ms: ${JSON.stringify(primedPresses)}`);
    assert.ok(primedPresses.distance <= 4,
      `the press after the drag must land within 4 px: ${JSON.stringify(primedPresses)}`);
    await until(() => {
      const next = workingState()?.annotations.find(item => item.id === inner);
      return next && next.x1 === primedBefore.x1 + 24 && next.x2 === primedBefore.x2 + 24
        && next.y1 === primedBefore.y1 && next.y2 === primedBefore.y2;
    }, 'the priming press genuinely dragged the annotation');
    await until(() => workingState()?.selectedId === inner,
      'the following single press answers to the same dragged marker');
    await settle();
    assert.equal(await commentsOpen(), false,
      'a single press straight after a drag opens no comment');
    observations.dragPriming = {presses:primedPresses, moved:24, selected:workingState().selectedId};

    // Assert: the explicit gesture always opens the comment itself, even when
    // the reviewer last left a caret in a suggested replacement field, while an
    // ordinary reopen still returns to that remembered field.
    const markerPoint = await at(anchored.x1, anchored.y1);
    await clickMouse(markerPoint);
    await until(() => workingState()?.selectedId === anchored.id,
      'the anchored marker is selected before the field checks');
    const replacementField = field('Suggested replacement text');
    const commentCount = () => workingState().annotations.length;
    const parkCaretInReplacement = async label => {
      await clickAtCurrentPosition(page, button(`Comments (${commentCount()})`));
      await until(() => evaluate(page, `Boolean(${replacementField})`),
        `the anchored replacement field before ${label}`);
      await clickAtCurrentPosition(page, replacementField);
      await until(() => evaluate(page, `document.activeElement === ${replacementField}`),
        `native focus in the replacement field before ${label}`);
      await closeComments(label);
      await until(() => workingState()?.caret?.id === anchored.id
        && workingState()?.caret?.field === 'replacement',
      `the remembered caret names the replacement field before ${label}`);
    };
    await parkCaretInReplacement('the ordinary reopen');
    await clickAtCurrentPosition(page, button(`Comments (${commentCount()})`));
    await until(() => evaluate(page, `document.activeElement === ${replacementField}`),
      'an ordinary reopen still returns to the remembered replacement field');
    assert.equal(await focusedComment(), false,
      'the ordinary reopen does not claim the comment field');
    await closeComments('the ordinary reopen control');

    await parkCaretInReplacement('the double-press gesture');
    const fieldsBeforeGesture = workingState().annotations.find(item => item.id === anchored.id);
    const gestureStart = await pressCount();
    await clickMouse(markerPoint, 2);
    const gesturePresses = pairMetrics(await pressesSince(gestureStart));
    assert.equal(gesturePresses.count, 2);
    assert.ok(gesturePresses.elapsed >= 0 && gesturePresses.elapsed <= 500,
      `the field gesture must stay inside 500 ms: ${JSON.stringify(gesturePresses)}`);
    await until(async () => await commentsOpen() && await focusedComment(),
      'the double press opens the comment field, not the remembered replacement field');
    assert.equal(await markedRow(), anchored.id, 'the opened comment belongs to the marker');
    assert.equal(await evaluate(page, `document.activeElement === ${replacementField}`), false,
      'the remembered replacement field does not take the gesture focus');
    await page.send('Input.insertText', {text:'Typed into the comment.'});
    await until(() => {
      const marker = workingState()?.annotations.find(item => item.id === anchored.id);
      return marker?.comment === 'Typed into the comment.';
    }, 'the double-press gesture types into the comment');
    assert.equal(
      workingState().annotations.find(item => item.id === anchored.id).replacement,
      fieldsBeforeGesture.replacement,
      'the suggested replacement text is untouched by the gesture',
    );
    await closeComments('the double-press field gesture');

    // Assert: the keyboard twin answers the same way.
    await parkCaretInReplacement('the Enter gesture');
    assert.equal(workingState().selectedId, anchored.id,
      'the marker stays selected for the keyboard gesture');
    await evaluate(page, `document.querySelector('.dude-review-overlay').focus({preventScroll:true})`);
    await press(page, 'Enter');
    await until(async () => await commentsOpen() && await focusedComment(),
      'Enter opens the comment field, not the remembered replacement field');
    assert.equal(await evaluate(page, `document.activeElement === ${replacementField}`), false,
      'the remembered replacement field does not take the keyboard focus');
    await page.send('Input.insertText', {text:'Typed again by keyboard.'});
    await until(() => {
      const marker = workingState()?.annotations.find(item => item.id === anchored.id);
      // The reopened field is a fresh node, so the browser owns where its caret
      // lands; both typed fragments reaching this one comment is the answer.
      return marker?.comment.includes('Typed into the comment.')
        && marker?.comment.includes('Typed again by keyboard.');
    }, 'the keyboard gesture types into the same comment');
    const markerAfterFields = workingState().annotations.find(item => item.id === anchored.id);
    assert.equal(markerAfterFields.replacement, fieldsBeforeGesture.replacement,
      'the keyboard gesture leaves the suggested replacement text unchanged');
    assert.equal(markerAfterFields.styleNote, fieldsBeforeGesture.styleNote,
      'the keyboard gesture leaves the suggested style change unchanged');
    observations.commentField = {
      presses:gesturePresses,
      comment:markerAfterFields.comment,
      replacement:markerAfterFields.replacement,
      styleNote:markerAfterFields.styleNote,
    };
    await closeComments('the keyboard field gesture');

    // Assert: with a drawing tool armed, the selected shape keeps working. Its
    // handles resize, its border moves it, two unmoved border presses open its
    // comment, and its interior still draws.
    await revealFloatingTool(page, 'Select (V)');
    await clickAtCurrentPosition(page, tool('Select (V)'));
    await until(() => workingState()?.tool === 'select',
      'select tool armed to choose the drawing-mode target');
    const armedBounds = () => {
      const shape = workingState().annotations.find(item => item.id === inner);
      return {
        left:Math.min(shape.x1, shape.x2), top:Math.min(shape.y1, shape.y2),
        right:Math.max(shape.x1, shape.x2), bottom:Math.max(shape.y1, shape.y2),
      };
    };
    const armedStart = armedBounds();
    await clickMouse(await at(
      (armedStart.left + armedStart.right) / 2,
      (armedStart.top + armedStart.bottom) / 2,
    ));
    await until(() => workingState()?.selectedId === inner,
      'the shape is selected before its drawing-mode affordances are used');
    await revealFloatingTool(page, 'Box (B)');
    await clickAtCurrentPosition(page, tool('Box (B)'));
    await until(() => workingState()?.tool === 'box', 'box tool armed over the selected shape');
    const annotationsArmed = workingState().annotations.length;
    const overlayCursor = () => evaluate(page, `(() => {
      const overlay = document.querySelector('.dude-review-overlay');
      return {action:overlay.dataset.action ?? null, cursor:getComputedStyle(overlay).cursor};
    })()`);
    // The cursor answers to the same classification the next press uses, so it
    // is read from real pointer movement over the live overlay.
    const hoverCursor = async (point, expected, label) => {
      let observed = null;
      await until(async () => {
        await page.send('Input.dispatchMouseEvent', {type:'mouseMoved', x:point.x, y:point.y});
        await settle();
        observed = await overlayCursor();
        return observed.action === expected.action && observed.cursor === expected.cursor;
      }, label);
      return observed;
    };
    const borderPoint = await at(armedStart.left, (armedStart.top + armedStart.bottom) / 2);
    const cornerPoint = await at(armedStart.left, armedStart.top);
    const interiorPoint = await at(
      (armedStart.left + armedStart.right) / 2,
      (armedStart.top + armedStart.bottom) / 2,
    );
    const armedCursors = {
      border:await hoverCursor(borderPoint, {action:'move', cursor:'move'},
        'a move cursor on the selected border'),
      corner:await hoverCursor(cornerPoint, {action:'nwse-resize', cursor:'nwse-resize'},
        'a diagonal resize cursor on the selected corner handle'),
      interior:await hoverCursor(interiorPoint, {action:null, cursor:'crosshair'},
        'the drawing cursor inside the selected shape'),
    };
    assert.deepEqual(armedCursors, {
      border:{action:'move', cursor:'move'},
      corner:{action:'nwse-resize', cursor:'nwse-resize'},
      interior:{action:null, cursor:'crosshair'},
    }, 'the armed cursor describes the action each press would perform');
    assert.equal(workingState().annotations.length, annotationsArmed,
      'hovering the selected affordances adds no annotation');
    assert.deepEqual(armedBounds(), armedStart, 'and changes no geometry');

    await dragMouse(borderPoint, {x:borderPoint.x + 30, y:borderPoint.y});
    await until(() => {
      const next = armedBounds();
      return next.left === armedStart.left + 30 && next.right === armedStart.right + 30
        && next.top === armedStart.top && next.bottom === armedStart.bottom;
    }, 'dragging the selected border with a drawing tool armed moves the whole shape');
    const armedMoved = armedBounds();
    assert.equal(workingState().annotations.length, annotationsArmed,
      'the border move creates no annotation');
    assert.equal(workingState().tool, 'box', 'and leaves the drawing tool armed');

    const armedCorner = await at(armedMoved.left, armedMoved.top);
    await dragMouse(armedCorner, {x:armedCorner.x - 16, y:armedCorner.y - 12});
    await until(() => {
      const next = armedBounds();
      return next.left === armedMoved.left - 16 && next.top === armedMoved.top - 12
        && next.right === armedMoved.right && next.bottom === armedMoved.bottom;
    }, 'dragging the selected handle with a drawing tool armed resizes that shape');
    const armedResized = armedBounds();
    assert.equal(workingState().annotations.length, annotationsArmed,
      'the handle resize creates no annotation');
    assert.equal(workingState().tool, 'box', 'and leaves the drawing tool armed');

    const armedBorder = await at(armedResized.left, (armedResized.top + armedResized.bottom) / 2);
    const armedPairStart = await pressCount();
    await clickMouse(armedBorder, 2);
    const armedPairPresses = pairMetrics(await pressesSince(armedPairStart));
    assert.equal(armedPairPresses.count, 2,
      'the armed border gesture contains exactly two trusted presses');
    assert.ok(armedPairPresses.elapsed >= 0 && armedPairPresses.elapsed <= 500,
      `the armed border presses stay inside 500 ms: ${JSON.stringify(armedPairPresses)}`);
    assert.ok(armedPairPresses.distance <= 4,
      `the armed border presses stay inside 4 px: ${JSON.stringify(armedPairPresses)}`);
    await until(async () => await commentsOpen() && await focusedComment(),
      'two unmoved presses on the selected border open its focused comment field');
    assert.equal(await markedRow(), inner, 'the opened comment belongs to the pressed shape');
    assert.equal(workingState().annotations.length, annotationsArmed,
      'the border gesture adds no annotation');
    assert.deepEqual(armedBounds(), armedResized, 'and moves nothing');
    assert.equal(workingState().tool, 'box', 'the drawing tool is still armed');
    await closeComments('the armed border gesture');

    const interiorFrom = await at(armedResized.left + 20, armedResized.top + 20);
    const interiorTo = await at(armedResized.left + 60, armedResized.top + 50);
    await dragMouse(interiorFrom, interiorTo);
    await until(() => workingState()?.annotations?.length === annotationsArmed + 1,
      'a press inside the selected shape, away from its border, still draws');
    assert.deepEqual(armedBounds(), armedResized,
      'drawing inside the selected shape leaves it unchanged');
    assert.equal(await commentsOpen(), false, 'the interior drawing opens no comment');
    observations.armedManipulation = {
      cursors:armedCursors,
      start:armedStart,
      moved:armedMoved,
      resized:armedResized,
      pair:armedPairPresses,
      drawn:workingState().annotations.length,
      tool:workingState().tool,
    };

    // Assert the full shell response to the settled Comment-pin convention.
    // The engine-only regression owns movement and history; this existing
    // production UI fixture proves both open gestures reveal the real drawer
    // and focus its comment field without adding or moving the pin.
    await revealFloatingTool(page, 'Comment (C)');
    await clickAtCurrentPosition(page, tool('Comment (C)'));
    await until(() => workingState()?.tool === 'comment',
      'Comment is armed for the existing-pin shell path');
    const existingPinPoint = await at(anchored.x1, anchored.y1);
    const existingPinCursor = await hoverCursor(
      existingPinPoint,
      {action:'move', cursor:'move'},
      'Comment exposes the existing anchored pin as movable',
    );
    const pinCount = workingState().annotations.length;
    const pinBefore = structuredClone(
      workingState().annotations.find(item => item.id === anchored.id),
    );
    await separate();
    await clickMouse(existingPinPoint);
    await until(() => workingState()?.selectedId === anchored.id,
      'one Comment press selects the existing pin');
    assert.equal(workingState().annotations.length, pinCount,
      'one Comment press adds no duplicate pin');
    assert.deepEqual(
      workingState().annotations.find(item => item.id === anchored.id),
      pinBefore,
      'one Comment press changes no pin coordinates or fields',
    );
    assert.equal(await commentsOpen(), false,
      'one Comment press leaves the drawer closed');

    await separate();
    const pinPairStart = await pressCount();
    await clickMouse(existingPinPoint, 2);
    const pinPair = pairMetrics(await pressesSince(pinPairStart));
    assert.equal(pinPair.count, 2,
      'the Comment-pin open gesture contains exactly two trusted presses');
    assert.ok(pinPair.elapsed >= 0 && pinPair.elapsed <= 500,
      `the Comment-pin presses stay inside 500 ms: ${JSON.stringify(pinPair)}`);
    assert.ok(pinPair.distance <= 4,
      `the Comment-pin presses stay inside 4 px: ${JSON.stringify(pinPair)}`);
    assert.deepEqual(pinPair.annotations, [anchored.id, anchored.id],
      'both presses land on the existing pin');
    await until(async () => await commentsOpen() && await focusedComment(),
      'the Comment-pin pair opens the real drawer with comment focus');
    assert.equal(await markedRow(), anchored.id,
      'the drawer marks the pin opened by the pair');
    assert.equal(workingState().annotations.length, pinCount,
      'the opening pair adds no pin');
    assert.deepEqual(
      workingState().annotations.find(item => item.id === anchored.id),
      pinBefore,
      'the opening pair changes no persisted pin data',
    );
    await closeComments('the Comment-pin pair');

    await evaluate(page, `document.querySelector('.dude-review-overlay')
      .focus({preventScroll:true})`);
    await press(page, 'Enter');
    await until(async () => await commentsOpen() && await focusedComment(),
      'Enter on the selected Comment pin opens the real drawer with comment focus');
    assert.equal(await markedRow(), anchored.id,
      'Enter opens the selected pin');
    assert.equal(workingState().annotations.length, pinCount,
      'Enter adds no pin');
    assert.deepEqual(
      workingState().annotations.find(item => item.id === anchored.id),
      pinBefore,
      'Enter changes no persisted pin data',
    );
    observations.commentPin = {
      id:anchored.id,
      cursor:existingPinCursor,
      count:pinCount,
      selectedId:workingState().selectedId,
      tool:workingState().tool,
      pair:pinPair,
      panelOpen:await commentsOpen(),
      commentFocused:await focusedComment(),
      coordinates:{x1:pinBefore.x1,y1:pinBefore.y1,x2:pinBefore.x2,y2:pinBefore.y2},
    };
    await closeComments('the Comment-pin Enter gesture');
    await quiet('the final Comment-pin shell state');

    // Assert: no gesture moved, resized, or scrolled the pinned reviewed view.
    const after = await frameSnapshot();
    assert.deepEqual(after, pinnedFrame,
      'the reviewed frame stays exactly at its locked geometry through every comment gesture');
    assert.deepEqual(
      {x:workingState().view.viewport.scrollX, y:workingState().view.viewport.scrollY},
      {x:0, y:0},
      'the mock was never scrolled',
    );
    observations.frame = {pinned:pinnedFrame, after};
    assert.deepEqual(runtimeErrors, []);
    writeEvidenceJson(output, 'open-comment.metrics', observations);
  } finally {
    if (publication) {
      publication.controller.abort();
      await publication.result.catch(() => {});
    }
    if (browserState) {
      await cleanupBrowserDriver(browserState);
    }
    if (fixture) await fixture.close();
    await board.close();
  }
});

test('T012 accessibility: selected annotation label meets text contrast in fresh light and dark reviews', {
  timeout: 180_000,
  concurrency: false,
}, async (context) => {
  if (!browserReady(context)) return;
  const output = evidence(context, 't012-selected-label-contrast');
  const board = installEmptyBoard();
  const observations = {
    convention: 'The chosen row in Comments keeps the ordinary text color on the selected fill; its text must meet WCAG 4.5:1 and its outline 3:1.',
    cases: [],
  };
  context.after(() => writeEvidenceJson(output, 'selected-label-contrast.metrics', observations));
  try {
    for (const [ordinal, theme] of /** @type {const} */ (['light', 'dark']).entries()) {
      let fixture;
      let publication;
      let browserState;
      const runtimeErrors = [];
      try {
        // Arrange: each theme receives its own fixture, review, and browser.
        // Changing theme after the first annotation is a recorded-view change,
        // so a shared review would turn the dark case stale.
        const root = fs.mkdtempSync(path.join(os.tmpdir(), `dude-canvas-t012-label-${theme}-`));
        const feature = createIdea(
          root,
          904 + ordinal,
          `selected-label-contrast-${theme}`,
          'defined',
          '# Tasks\n\n- [x] T001@dddddddd Closed fixture remains review-eligible.\n',
        );
        const preview = createPreview(root, /** @type {any} */ (feature));
        fixture = await createFixture(root);
        const scope = {
          kind:'feature',
          ideaPath:feature.ideaPath,
          specPath:feature.specPath,
        };
        publication = await publish(fixture, requestFor(fixture, 'preview', preview, scope));
        browserState = await startBrowser(2, true);
        const {page} = browserState;
        page.on('Runtime.exceptionThrown', event => runtimeErrors.push(event));

        // Act: enter Review with the host already in the measured theme, then
        // create two real annotations through native pointer paths.
        await viewport(page, 1000, theme, 400, 2);
        await page.send('Page.navigate', {url:fixture.instance.url});
        await visible(page, 'Connected');
        await choose(page, 'Show', 'Closed');
        await until(() => evaluate(page, `document.querySelectorAll('[data-work-path]').length === 1`), '1 closed work item');
        await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
        await openFeatureReview(page);
        await pauseReview(page);
        await clickAtCurrentPosition(page, `document.querySelector('[aria-label="Box (B)"]')`);
        await openReviewDetails(page);
        await clickAtCurrentPosition(page, button('Add at center'));
        await until(() => evaluate(page, `Boolean(${button('Comments (1)')})`),
          `${theme} first contrast annotation`);
        await press(page, 'Escape');
        await until(() => evaluate(page, `!document.querySelector('[aria-label="Close comments"]')`),
          `${theme} first annotation drawer closed`);
        await openReviewDetails(page);
        await clickAtCurrentPosition(page, button('Add at center'));
        await until(() => evaluate(page, `Boolean(${button('Comments (2)')})`),
          `${theme} second contrast annotation`);
        await press(page, 'Escape');
        await until(() => evaluate(page, `!document.querySelector('[aria-label="Close comments"]')`),
          `${theme} second annotation drawer closed`);
        await clickAtCurrentPosition(page, button('Comments (2)'));
        await until(() => evaluate(page, `Boolean(document.querySelector('[aria-label="Close comments"]'))`),
          `${theme} contrast comments drawer`);
        await settleFocusPaint(page);

        // Assert: measure the chosen row's own texts, with the shared audit's
        // compositing, against the selected fill that is really painted.
        const row = await evaluate(page, `(() => {
          const node = document.querySelector('.dude-review-drawer [data-annotation-id] button[aria-current="true"]');
          return node && { background:getComputedStyle(node).backgroundColor, border:getComputedStyle(node).borderTopColor,
            other:getComputedStyle(document.querySelector('.dude-review-drawer [data-annotation-id] button:not([aria-current])')).backgroundColor,
            texts:[...node.querySelectorAll('.dude-mark-number, .dude-code')].map(text => ({ text:text.innerText.trim(), color:getComputedStyle(text).color })) };
        })()`);
        assert.equal(await evaluate(page, `document.querySelector('[data-review-feedback]')?.innerText ?? null`), null,
          `${theme} contrast is measured before any recorded-view staleness`);
        assert.equal(row?.texts.length, 2, `${theme} chosen row shows its number and what it marks`);
        const channels = value => value.match(/[\d.]+/g).slice(0, 3).map(Number);
        const luminance = value => channels(value).map(channel => channel / 255)
          .map(channel => (channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4))
          .reduce((sum, channel, index) => sum + channel * [.2126, .7152, .0722][index], 0);
        const ratio = (one, other) => (Math.max(luminance(one), luminance(other)) + .05) / (Math.min(luminance(one), luminance(other)) + .05);
        const label = { background:row.background, texts:row.texts.map(({ text, color }) => ({ text, color, ratio:ratio(color, row.background) })), border:ratio(row.border, row.background) };
        for (const { text, ratio:measured } of label.texts) assert.ok(measured >= 4.5, `${theme} chosen row text "${text}" has contrast ${measured}, at least 4.5:1`);
        assert.ok(label.border >= 3, `${theme} chosen row outline has contrast ${label.border}, at least 3:1`);
        assert.equal(row.background, theme === 'light' ? 'rgb(237, 235, 233)' : 'rgb(59, 58, 57)', `${theme} chosen row uses the real selected fill`);
        assert.notEqual(row.background, row.other);
        const screenshotResult = await page.send('Page.captureScreenshot', {
          format:'png',
          captureBeyondViewport:false,
        });
        const image = Buffer.from(screenshotResult.data, 'base64');
        const screenshot = `selected-label-contrast-${theme}.png`;
        fs.writeFileSync(path.join(output.directory, screenshot), image);
        assert.deepEqual(runtimeErrors, []);
        observations.cases.push({
          theme,
          label,
          screenshot:{path:screenshot,bytes:image.length,sha256:sha256(image)},
          runtimeErrors,
        });
      } finally {
        if (publication) {
          publication.controller.abort();
          await publication.result.catch(() => {});
        }
        if (browserState) {
          await cleanupBrowserDriver(browserState);
        }
        if (fixture) await fixture.close();
      }
    }
    assert.deepEqual(
      observations.cases.map(({theme}) => theme),
      ['light', 'dark'],
      'both theme measurements came from separate fresh reviews',
    );
  } finally {
    await board.close();
  }
});

test('T012 review regression: real keyboard focus visibly paints floating tools in both placements and themes', {
  timeout: 120_000,
  concurrency: false,
}, async (context) => {
  if (!browserReady(context)) return;
  const output = evidence(context, 't012-focus-visibility');
  const board = installEmptyBoard();
  let browserState;
  let fixture;
  let publication;
  const runtimeErrors = [];
  const scenarios = [];
  const postReviewScenarios = [];
  const findings = [];
  const metrics = {
    requirement: 'FR-016 visible keyboard focus',
    viewport: { width: 1000, height: 500, deviceScaleFactor: 2 },
    keyboardDispatch: {
      method: 'Input.dispatchKeyEvent',
      sequence: ['keyDown', 'keyUp'],
      virtualKey: 'Tab',
      note: 'The page receives trusted Tab/focus events while forward Tab navigation establishes the toolbar predecessor and then the target.',
    },
    postReviewViewport: { width: 1000, height: 900, deviceScaleFactor: 2 },
    browser: null,
    scenarios,
    postReviewScenarios,
    findings,
    runtimeErrors,
    browserEvents: [],
  };
  context.after(() => writeEvidenceJson(output, 'focus-visibility.metrics', metrics));
  try {
    // Arrange: mount a synthetic owned mock in a disposable provider/root,
    // then enter Review through the production app.
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t012-focus-visibility-'));
    const feature = createIdea(
      root,
      901,
      'focus-visibility-regression',
      'defined',
      '# Tasks\n\n- [x] T001@bbbbbbbb Closed fixture remains review-eligible.\n',
    );
    const preview = createPreview(root, /** @type {any} */ (feature));
    fixture = await createFixture(root);
    const scope = {
      kind: 'feature',
      ideaPath: feature.ideaPath,
      specPath: feature.specPath,
    };
    const request = requestFor(fixture, 'preview', preview, scope);
    request.prompt = 'Review visible keyboard focus on the synthetic workspace mock.';
    publication = await publish(fixture, request);
    browserState = await startBrowser(2);
    metrics.browser = browserState.version;
    const { page } = browserState;
    page.on('Runtime.exceptionThrown', event => runtimeErrors.push(event));
    await page.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `window.addEventListener('keydown', event => {
        const target = event.composedPath()[0];
        window.__recordFocusEvidence?.({
          kind:'event', owner:'window-before-app', type:'keydown', isTrusted:event.isTrusted,
          key:event.key || null, code:event.code || null, shiftKey:Boolean(event.shiftKey),
          target:target?.getAttribute?.('aria-label')
            || target?.innerText?.replace?.(/\\s+/g, ' ')?.trim()?.slice(0, 100)
            || target?.tagName || null,
          active:document.activeElement?.getAttribute?.('aria-label')
            || document.activeElement?.innerText?.replace?.(/\\s+/g, ' ')?.trim()?.slice(0, 100)
            || document.activeElement?.tagName || null,
          targetFocusVisible:target?.matches?.(':focus-visible') || false,
        });
      }, true);`,
    });
    await viewport(page, 1000, 'light', 900, 2);
    await page.send('Page.navigate', { url: fixture.instance.url });
    await visible(page, 'Connected');
    await choose(page, 'Show', 'Closed');
    await until(() => evaluate(page, `document.querySelectorAll('[data-work-path]').length === 1`), '1 closed work item');
    await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
    await until(() => evaluate(page, `Boolean(document.querySelector('[aria-label="Work item views"]'))`), 'feature workspace loaded');
    await evaluate(page, `(() => {
      window.__focusVisibilityProvider = document.querySelector('[data-dude-canvas-root]');
      return true;
    })()`);
    await openFeatureReview(page);
    await reviewPlays(page, 'focus-visibility Review engine');

    // Browser-side logs distinguish CDP native input from Runtime.evaluate
    // focus. `isTrusted` is captured from the events the page actually receives.
    await evaluate(page, `(() => {
      window.__focusEvidenceEvents = [];
      window.__focusEvidenceSequence = 0;
      const label = node => node?.getAttribute?.('aria-label')
        || node?.innerText?.replace?.(/\\s+/g, ' ')?.trim()?.slice(0, 100)
        || node?.tagName || null;
      const save = entry => {
        window.__focusEvidenceSequence += 1;
        window.__focusEvidenceEvents.push({
          sequence:window.__focusEvidenceSequence,
          ...entry,
        });
        if (window.__focusEvidenceEvents.length > 1200) window.__focusEvidenceEvents.shift();
      };
      window.__recordFocusEvidence = save;
      for (const type of ['keydown','keyup','focusin','focusout']) {
        document.addEventListener(type, event => save({
          kind:'event', owner:'document', type, isTrusted:event.isTrusted,
          key:event.key || null, code:event.code || null,
          shiftKey:Boolean(event.shiftKey), target:label(event.target),
          relatedTarget:label(event.relatedTarget),
          programmatic:event.detail?.isFocusedProgrammatically ?? null,
          active:label(document.activeElement),
          targetFocusVisible:event.target?.matches?.(':focus-visible') || false,
          hasFocus:document.hasFocus(), visible:document.visibilityState, at:performance.now(),
          targetDisabled:event.target?.disabled ?? null, activeTag:document.activeElement?.tagName,
        }), true);
      }
      for (const type of ['keydown','keyup']) {
        window.addEventListener(type, event => save({
          kind:'event', owner:'window', type, isTrusted:event.isTrusted,
          key:event.key || null, code:event.code || null,
          shiftKey:Boolean(event.shiftKey), target:label(event.target),
          active:label(document.activeElement),
          targetFocusVisible:event.target?.matches?.(':focus-visible') || false,
        }), true);
      }
      new MutationObserver(records => {
        for (const record of records) {
          if (['disabled','aria-disabled','tabindex'].includes(record.attributeName)) save({
            kind:'attribute', target:label(record.target),
            attribute:record.attributeName, oldValue:record.oldValue,
            disabled:record.target.disabled ?? null, hasFocus:document.hasFocus(), at:performance.now(),
            inactive:record.target.matches(':disabled,[aria-disabled="true"]'), reason:record.target.title,
            active:label(document.activeElement),
          });
        }
      }).observe(document.documentElement, {subtree:true,attributes:true,attributeOldValue:true});
    })()`);

    const tool = label => `document.querySelector('[data-review-tools] [aria-label="${label}"]')`;
    const toggle = `document.querySelector('[data-review-tools] [aria-label^="Switch tools to"]')`;
    const eventMark = () => evaluate(page, 'window.__focusEvidenceSequence');
    const eventsSince = mark => evaluate(page, `window.__focusEvidenceEvents
      .filter(event => event.sequence > ${mark})`);
    const state = async (name, expression) => {
      await settleFocusPaint(page);
      const target = await floatingControlSnapshot(page, expression);
      const screenshot = await captureFocusScreenshot(page, output, name);
      return { target, screenshot };
    };
    const serializableState = value => ({
      target: value.target,
      screenshot: value.screenshot.evidence,
    });
    const hasVisibleFocusOutline = target => target.focus.outlineStyle === 'solid'
      && Number.parseFloat(target.focus.outlineWidth) >= 2;
    const addKeyboardFindings = (scenario, keyboardEvents) => {
      const { id, keyboard, keyboardPaint } = scenario;
      const trustedTabDown = keyboardEvents.some(event => event.kind === 'event'
        && event.type === 'keydown' && event.key === 'Tab' && event.isTrusted);
      if (!trustedTabDown) findings.push({ id, issue: 'page did not receive a trusted Tab keydown' });
      if (!keyboard.target.focused) findings.push({ id, issue: 'native Tab did not focus the target' });
      if (!keyboard.target.focusVisible) {
        findings.push({ id, issue: 'browser :focus-visible did not match after native Tab' });
      }
      const indicatorFailures = [];
      if (!hasVisibleFocusOutline(keyboard.target)) indicatorFailures.push('missing 2px solid focus outline');
      if (keyboardPaint.perimeterChangedPixels < 40) indicatorFailures.push('fewer than 40 changed perimeter pixels');
      if (keyboardPaint.focusTokenPerimeterPixels < 20) indicatorFailures.push('fewer than 20 focus-token perimeter pixels');
      if (keyboardPaint.maxChannelDelta < 24) indicatorFailures.push('maximum RGB-channel delta below 24');
      if (indicatorFailures.length) {
        findings.push({
          id,
          issue: 'native keyboard focus has no visible :focus-visible outline indicator',
          indicatorFailures,
          observed: {
            outline: keyboard.target.focus.outline,
            outlineOffset: keyboard.target.focus.outlineOffset,
            perimeterChangedPixels: keyboardPaint.perimeterChangedPixels,
            focusTokenPerimeterPixels: keyboardPaint.focusTokenPerimeterPixels,
            maxChannelDelta: keyboardPaint.maxChannelDelta,
            focusToken: keyboardPaint.focusToken,
          },
        });
      }
      if (!keyboard.target.inViewport || !keyboard.target.inPanel
        || !keyboard.target.inPalette || !keyboard.target.inScroller
        || !keyboard.target.hits.every(Boolean)) {
        findings.push({ id, issue: 'focused target is clipped or not wholly hit-testable', target: keyboard.target });
      }
    };
    const calibrateFocusPaint = async (id, expression, keyboard) => {
      await evaluate(page, `${expression}.style.setProperty('outline', 'none', 'important')`);
      const negative = await state(`${id}-ring-free-baseline`, expression);
      await evaluate(page, `${expression}.style.removeProperty('outline')`);
      const forced = await state(`${id}-restored-focus-outline`, expression);
      const forcedPaint = focusPaintDifference(
        negative.screenshot,
        forced.screenshot,
        negative.target,
        forced.target,
      );
      await settleFocusPaint(page);
      return { negative, forced, forcedPaint };
    };
    const addCalibrationFindings = scenario => {
      const { id, negative, forced, forcedPaint } = scenario;
      if (!negative.target.focused
        || !negative.target.focusVisible
        || negative.target.focus.outlineStyle !== 'none'
        || !hasVisibleFocusOutline(forced.target)
        || forcedPaint.perimeterChangedPixels < 40
        || forcedPaint.focusTokenPerimeterPixels < 20
        || forcedPaint.maxChannelDelta < 24) {
        findings.push({
          id,
          issue: 'pixel oracle calibration could not detect the isolated :focus-visible outline',
          negative: negative.target,
          forced: forced.target,
          forcedPaint,
        });
      }
    };
    const setPlacement = async placement => {
      const expected = placement === 'vertical'
        ? 'Switch tools to horizontal' : 'Switch tools to vertical';
      if (await evaluate(page, `${toggle}.getAttribute('aria-label') !== ${JSON.stringify(expected)}`)) {
        await clickAtCurrentPosition(page, toggle);
        await until(() => evaluate(page, `${toggle}.getAttribute('aria-label') === ${JSON.stringify(expected)}`),
          `${placement} focus-evidence placement`);
      }
      await settleFocusPaint(page);
    };
    const pointerFocusSource = async id => {
      await clickAtCurrentPosition(page, button('Source'));
      await until(() => evaluate(page, `${button('Source')}.getAttribute('aria-expanded') === 'true'`),
        `${id} Source pointer disclosure`);
      await clickAtCurrentPosition(page, button('Source'));
      await until(() => evaluate(page, `${button('Source')}.getAttribute('aria-expanded') !== 'true'
        && document.activeElement === (${button('Source')})`),
      `${id} Source pointer close`);
    };
    const workspaceState = async (name, expression) => {
      await settleFocusPaint(page);
      const target = await evaluate(page, `(() => {
        const node = ${expression};
        if (!node) return null;
        const box = node.getBoundingClientRect();
        const style = getComputedStyle(node);
        const withinViewport = box.left >= 0 && box.top >= 0
          && box.right <= document.documentElement.clientWidth
          && box.bottom <= document.documentElement.clientHeight;
        const hits = [[.5,.5],[.08,.08],[.92,.08],[.08,.92],[.92,.92]].map(([x,y]) => {
          const hit = document.elementFromPoint(box.x+x*box.width, box.y+y*box.height);
          return Boolean(hit && (hit === node || node.contains(hit)));
        });
        const provider = document.querySelector('[data-dude-canvas-root]');
        const review = document.querySelector('[data-review-workspace]');
        return {
          name:node.getAttribute('aria-label') || node.innerText.trim(),
          tag:node.tagName,
          role:node.getAttribute('role'),
          box:box.toJSON(),
          focused:node === document.activeElement,
          focusVisible:node.matches(':focus-visible'),
          attributes:Object.fromEntries([...node.attributes].map(attribute => [attribute.name, attribute.value])),
          provider:{
            contains:provider?.contains(node) || false,
            focusVisibleScope:true,
            sameInstance:provider === window.__focusVisibilityProvider,
          },
          review:{
            mounted:Boolean(review),
            visible:Boolean(review?.getClientRects().length),
          },
          focusTokens:{
            focus1:style.getPropertyValue('--dude-focus-inner').trim(),
            focus2:style.getPropertyValue('--dude-focus-ring').trim(),
            transparent:'transparent',
          },
          inViewport:withinViewport,
          hits,
          focus:{
            outline:style.outline,
            outlineStyle:style.outlineStyle,
            outlineWidth:style.outlineWidth,
            outlineColor:style.outlineColor,
            outlineOffset:style.outlineOffset,
            shadow:style.boxShadow,
            border:style.border,
          },
        };
      })()`);
      assert.ok(target, `post-Review focus target exists for ${name}`);
      const screenshot = await captureFocusScreenshot(page, output, name);
      return { target, screenshot };
    };
    const runPostReviewScenario = async (theme, view, expectedName) => {
      const id = `${theme}-post-review-${view}`;
      const targetExpression = view === 'context'
        ? `document.querySelector('#dude-panel-context [data-review-entry]')`
        : `document.querySelector('#dude-panel-${view} button:not(:disabled):not([aria-disabled="true"], .dude-next *)')`;
      if (view === 'context') {
        await clickRailTab(page, 'overview');
        await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
        await until(() => evaluate(page, `Boolean(document.querySelector('[aria-label="Work item views"]'))`), `${id} context loaded`);
        if (!await evaluate(page, `Boolean(${targetExpression}?.getClientRects().length)`)) {
          await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Overview'))`);
        }
      } else {
        const alternate = view === 'overview' ? 'new' : 'overview';
        if (await evaluate(page, `!document.querySelector('#dude-panel-${view}')?.hidden`)) {
          await clickRailTab(page, alternate);
        }
        await clickRailTab(page, view);
      }
      await until(() => evaluate(page, `Boolean(${targetExpression}?.getClientRects().length)`),
        `${id} selected view and target rendered`);
      // Place neutral focus on the main landmark (tabIndex=-1) so the target is
      // guaranteed unfocused for its ring-free baseline, then navigate via native Tab.
      await evaluate(page, `(() => {
        const main = document.querySelector('main#dude-main');
        main?.focus({ preventScroll: true });
        return document.activeElement === main;
      })()`);
      await settleFocusPaint(page);
      const focusOrigin = `document.querySelector('main#dude-main')`;
      const before = await workspaceState(`${id}-unfocused`, targetExpression);
      const mark = await eventMark();
      const tabPath = [];
      for (let step = 0; step < 36; step += 1) {
        if (await evaluate(page, `document.activeElement === (${targetExpression})`)) break;
        await pressNavigationKey(page, 'Tab', 'Tab', 0);
        tabPath.push(await evaluate(page, `document.activeElement?.getAttribute('aria-label')
          || document.activeElement?.innerText?.trim()
          || document.activeElement?.tagName`));
      }
      const backwards = false;
      const keyboard = await workspaceState(`${id}-keyboard-focused`, targetExpression);
      const keyboardEvents = await eventsSince(mark);
      const keyboardPaint = focusPaintDifference(
        before.screenshot,
        keyboard.screenshot,
        before.target,
        keyboard.target,
      );
      const scenario = {
        id,
        theme,
        view,
        expectedName,
        navigation: `native ${backwards ? 'backward' : 'forward'} Tab from the destination focus after a real pointer selection of the workspace tab`,
        tabPath,
        before: serializableState(before),
        keyboard: serializableState(keyboard),
        keyboardEvents,
        keyboardPaint,
      };
      postReviewScenarios.push(scenario);
      const trustedTabDown = keyboardEvents.some(event => event.kind === 'event'
        && event.type === 'keydown' && event.key === 'Tab' && event.isTrusted);
      const indicatorFailures = [];
      if (before.target.focused
        || before.target.focusVisible
        || before.target.focus.outlineStyle !== 'none') {
        indicatorFailures.push('unfocused pixel baseline was not ring-free');
      }
      if (!trustedTabDown) indicatorFailures.push('page did not receive a trusted Tab keydown');
      if (!keyboard.target.focused) indicatorFailures.push('native Tab did not focus the target');
      if (!keyboard.target.focusVisible) indicatorFailures.push('browser :focus-visible did not match after native Tab');
      if (!hasVisibleFocusOutline(keyboard.target)) indicatorFailures.push('missing 2px solid focus outline');
      if (keyboardPaint.perimeterChangedPixels < 40) indicatorFailures.push('fewer than 40 changed perimeter pixels');
      if (keyboardPaint.focusTokenPerimeterPixels < 20) indicatorFailures.push('fewer than 20 focus-token perimeter pixels');
      if (keyboardPaint.maxChannelDelta < 24) indicatorFailures.push('maximum RGB-channel delta below 24');
      if (keyboard.target.name !== expectedName) indicatorFailures.push(`focused ${keyboard.target.name} instead of ${expectedName}`);
      if (!keyboard.target.inViewport || !keyboard.target.hits.every(Boolean)) {
        indicatorFailures.push('focused target is clipped or not wholly hit-testable');
      }
      if (!keyboard.target.provider.contains
        || !keyboard.target.provider.sameInstance) {
        indicatorFailures.push('focus target did not remain in the original Canvas root scope');
      }
      if (!keyboard.target.review.mounted || keyboard.target.review.visible) {
        indicatorFailures.push('scenario did not run after returning from the mounted Review workspace');
      }
      if (indicatorFailures.length) {
        findings.push({
          id,
          issue: 'post-Review workspace control has no visible :focus-visible outline indicator',
          indicatorFailures,
          before: before.target,
          keyboard: keyboard.target,
          keyboardPaint,
        });
      }
    };

    const runToolScenario = async theme => {
      const id = `${theme}-vertical-tool`;
      const targetExpression = tool('Highlight (H)');
      await clickAtCurrentPosition(page, targetExpression);
      await settleFocusPaint(page);
      await clickAtCurrentPosition(page, button('Source'));
      await press(page, 'Escape');
      await until(() => evaluate(page, `document.activeElement === (${button('Source')})`),
        `${id} Source returns native focus`);
      const before = await state(`${id}-unfocused`, targetExpression);
      const mark = await eventMark();
      const tabPath = [];
      for (let step = 0; step < 24; step += 1) {
        if (await evaluate(page, `document.activeElement === (${targetExpression})`)) break;
        await pressNavigationKey(page, 'Tab');
        tabPath.push(await evaluate(page, `document.activeElement?.getAttribute('aria-label')
          || document.activeElement?.innerText?.trim()`));
      }
      const keyboard = await state(`${id}-keyboard-focused`, targetExpression);
      const keyboardEvents = await eventsSince(mark);
      const keyboardPaint = focusPaintDifference(
        before.screenshot,
        keyboard.screenshot,
        before.target,
        keyboard.target,
      );
      const calibration = await calibrateFocusPaint(id, targetExpression, keyboard);
      const scenario = {
        id,
        theme,
        placement: 'vertical',
        control: 'Highlight (H)',
        navigation: 'native Tab to the selected roving toolbar item',
        tabPath,
        before: serializableState(before),
        keyboard: serializableState(keyboard),
        keyboardEvents,
        keyboardPaint,
        negative: serializableState(calibration.negative),
        forced: serializableState(calibration.forced),
        forcedPaint: calibration.forcedPaint,
      };
      scenarios.push(scenario);
      addKeyboardFindings(scenario, keyboardEvents);
      addCalibrationFindings(scenario);
    };

    const runToggleScenario = async (theme, placement) => {
      const id = `${theme}-${placement}-pinned-toggle`;
      const selectedTool = tool('Highlight (H)');
      await clickAtCurrentPosition(page, selectedTool);
      const unfocused = await state(`${id}-unfocused`, toggle);

      // Reproduce the hypothesized harness artifact explicitly.
      const programmaticMark = await eventMark();
      await evaluate(page, `${toggle}.focus({preventScroll:true})`);
      const programmatic = await state(`${id}-programmatic-focused`, toggle);
      const programmaticEvents = await eventsSince(programmaticMark);
      const programmaticPaint = focusPaintDifference(
        unfocused.screenshot,
        programmatic.screenshot,
        unfocused.target,
        programmatic.target,
      );

      // Then reset modality with a real pointer trigger and establish the same
      // target through the production forward-Tab path used by the acceptance.
      // Capture the ring-free toggle before navigation so the native sequence
      // from the roving tool to its sibling toggle stays uninterrupted.
      await pointerFocusSource(id);
      const keyboardMark = await eventMark();
      const keyboardBefore = await state(`${id}-keyboard-predecessor`, toggle);
      const tabPath = [];
      for (let step = 0; step < 80; step += 1) {
        if (await evaluate(page, `document.activeElement === (${selectedTool})`)) break;
        await pressNavigationKey(page, 'Tab');
        tabPath.push(await evaluate(page, `document.activeElement?.getAttribute('aria-label')
          || document.activeElement?.innerText?.trim()`));
      }
      const receiver = () => observeRuntime(page, `(() => {
        const selected = ${selectedTool};
        return {at:performance.now(), activeTag:document.activeElement?.tagName,
          active:document.activeElement?.getAttribute('aria-label'),
          hasFocus:document.hasFocus(), visible:document.visibilityState,
          selectedFocused:document.activeElement === selected,
          selectedDisabled:selected.matches(':disabled,[aria-disabled="true"]'),
          selectedNativeDisabled:selected.disabled,
          selectedConnected:selected.isConnected,
          targetDisabled:(${toggle}).disabled};
      })()`);
      const arrivalReceiver = await receiver();
      // Keep the earlier ring-free screenshot: taking another screenshot at
      // the predecessor would interrupt the native selected-tool-to-toggle path.
      const predecessor = await evaluate(page, `document.activeElement?.getAttribute('aria-label')
        || document.activeElement?.innerText?.trim()`);
      const beforeInputReceiver = await receiver();
      await pressNavigationKey(page, 'Tab');
      tabPath.push(await evaluate(page, `document.activeElement?.getAttribute('aria-label')
        || document.activeElement?.innerText?.trim()`));
      const afterInputReceiver = await receiver();
      const keyboard = await state(`${id}-keyboard-focused`, toggle);
      const keyboardEvents = await eventsSince(keyboardMark);
      const keyboardPaint = focusPaintDifference(
        keyboardBefore.screenshot,
        keyboard.screenshot,
        keyboardBefore.target,
        keyboard.target,
      );
      const calibration = await calibrateFocusPaint(id, toggle, keyboard);
      const scenario = {
        id,
        theme,
        placement,
        control: keyboard.target.name,
        navigation: 'native forward Tab path to the selected toolbar item, then the pinned toggle',
        tabPath,
        predecessor,
        arrivalReceiver,
        beforeInputReceiver,
        afterInputReceiver,
        unfocused: serializableState(unfocused),
        programmatic: serializableState(programmatic),
        programmaticEvents,
        programmaticPaint,
        keyboardBefore: serializableState(keyboardBefore),
        keyboard: serializableState(keyboard),
        keyboardEvents,
        keyboardPaint,
        negative: serializableState(calibration.negative),
        forced: serializableState(calibration.forced),
        forcedPaint: calibration.forcedPaint,
      };
      scenarios.push(scenario);
      addKeyboardFindings(scenario, keyboardEvents);
      addCalibrationFindings(scenario);
      const expectedToggle = placement === 'vertical'
        ? 'Switch tools to horizontal' : 'Switch tools to vertical';
      if (predecessor !== 'Highlight (H)'
        || !isDeepStrictEqual(tabPath.slice(-2), ['Highlight (H)', expectedToggle])) {
        findings.push({
          id,
          issue: 'forward Tab did not establish the selected toolbar predecessor',
          predecessor:tabPath.at(-2) || null,
          tabPath,
        });
      }
    };

    // Act: one native DPR2 short panel, with the tools in two columns, covers
    // both placements in both host themes. A screen belongs to the theme it was
    // locked in, so each theme locks its own.
    for (const theme of /** @type {const} */ (['light', 'dark'])) {
      await viewport(page, 1000, theme, 500, 2);
      await setPlacement('vertical');
      await pauseReview(page);
      await runToolScenario(theme);
      await runToggleScenario(theme, 'vertical');
      await setPlacement('horizontal');
      await runToggleScenario(theme, 'horizontal');
      await click(page, `document.querySelector('[aria-label="Remove Screen A"]')`);
      await reviewPlays(page, `${theme} screen removed`);
    }
    await clickAtCurrentPosition(page, `document.querySelector('[data-review-return]')`);
    await until(() => evaluate(page, `!document.querySelector('#dude-panel-context')?.hidden
      && !document.querySelector('[data-review-workspace]')?.getClientRects().length`),
    'returned from Review to Context');
    for (const theme of /** @type {const} */ (['light', 'dark'])) {
      await viewport(page, 1120, theme, 900, 2);
      for (const [view, expectedName] of [
        ['context', 'Open in Review'],
        ['overview', 'Open'],
        ['needs', 'Inbox'],
        ['new', 'Describe work'],
      ]) {
        await runPostReviewScenario(theme, view, expectedName);
      }
    }
    metrics.browserEvents = await evaluate(page, 'window.__focusEvidenceEvents');
    writeEvidenceJson(output, 'focus-visibility.metrics', metrics);

    // Assert: browser keyboard modality, the Fluent focus attribute/style, and
    // a native-pixel perimeter change are all required. Geometry alone cannot
    // satisfy visible focus.
    assert.equal(scenarios.length, 6);
    assert.equal(postReviewScenarios.length, 8);
    assert.deepEqual(runtimeErrors, []);
    assert.deepEqual(
      findings,
      [],
      'real keyboard focus must visibly paint Review controls and every post-Review workspace view in both themes',
    );
  } finally {
    if (publication) {
      publication.controller.abort();
      await publication.result.catch(() => {});
    }
    if (browserState) {
      await cleanupBrowserDriver(browserState);
    }
    if (fixture) await fixture.close();
    await board.close();
  }
});

test('T003 browser: a tool pressed in Play pauses once, says so, and is selected on the locked screen', {
  timeout: 120_000,
  concurrency: false,
}, async (context) => {
  await withReview(context, 't003-tool-in-play', { html: STEPS_MOCK }, async ({ page, names, saved }) => {
    await installNativeAnnouncementProbe(page);
    await evaluate(page, `(() => {
      window.__said = []; window.__shown = [];
      for (const [node, texts] of [[document.querySelector('[data-review-mode-tag]'), window.__shown], [document.querySelector('[data-dude-live-announcer]'), window.__said]]) {
        new MutationObserver(() => texts.push(node.textContent.trim())).observe(node, { subtree: true, childList: true, characterData: true });
      }
    })()`);
    const selected = () => evaluate(page, `[...document.querySelectorAll('[data-review-tools] [aria-pressed="true"]')].map(node => node.getAttribute('aria-label'))`);
    const center = expression => evaluate(page, `(() => { const box = ${expression}.getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2]; })()`);
    const history = `[...document.querySelectorAll('[data-review-tools] :is([aria-label^="Undo"], [aria-label^="Redo"])')].every(node => node.matches(':disabled,[aria-disabled="true"]'))`;
    const lines = [];
    for (const [way, name, key] of [['pointer', 'Box', 'B'], ['touch', 'Arrow', 'A'], ['Enter', 'Line', 'L'], ['Space', 'Highlight', 'H']]) {
      const first = reviewTool(`${name}, pauses first`), at = await center(first), other = await center(reviewTool('Circle, pauses first'));
      assert.deepEqual([await selected(), await evaluate(page, history)], [[], true], 'Play shows no tool as selected and nothing to undo');
      // Letters belong to the mock in Play, so no tool answers to one.
      assert.equal(await evaluate(page, `${first}.hasAttribute('aria-keyshortcuts')`), false);
      if (way === 'pointer') await mouse(page, at);
      else if (way === 'touch') {
        await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at[0], y: at[1] }] });
        await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else {
        await evaluate(page, `${first}.focus()`);
        await press(page, way === 'Space' ? ' ' : way, way);
      }
      // A second tool, while the first one is still being served.
      await mouse(page, other);
      await until(async () => isDeepStrictEqual(await selected(), [`${name} (${key})`]), `${name} by ${way}`, 30_000);
      const letter = String.fromCharCode(65 + lines.length);
      lines.push(`Locking this screen, then ${name.toLowerCase()}…`);
      assert.deepEqual(await names(), [...lines.slice(1).map((_line, index) => `${index + 1}. Screen ${String.fromCharCode(65 + index)}, 0 marks`),
        `${lines.length}. Screen ${letter}, 0 marks, paused here`], `${way} locks one screen`);
      await playOn(page);
      await onScreen(page, MEMBERS);
      await until(() => evaluate(page, `Boolean(${button('Pause & capture this screen')})`), 'a new screen to lock');
    }
    await until(() => saved()?.snapshots.length === 4, 'four saved screens');
    assert.deepEqual(saved().snapshots.map(({ trace }) => trace.length), [0, 1, 2, 3], 'a press on the tools is no step in the mock');
    const { shown, said } = await evaluate(page, `({ shown: window.__shown, said: [...window.__said, ...window.__t011NativeAnnouncements.map(({ message }) => message)].join(' ') })`);
    for (const line of lines) assert.deepEqual([shown.includes(line), said.includes(line)], [true, true], line);
    assert.equal(/then circle/.test(said + shown), false, 'the second press asks for nothing');

    // A press while another screen is being opened asks for nothing either, and no message flashes.
    const strip = name => `[...document.querySelectorAll('[data-review-snapshots] .dude-screen-name')].find(node => node.getAttribute('aria-label').includes('${name}'))`;
    await click(page, strip('Screen A'));
    await until(async () => (await names())[0].endsWith('paused here'), 'Screen A', 30_000);
    await evaluate(page, `(() => { window.__notices = []; new MutationObserver(() => { const node = document.querySelector('[data-review-feedback]'); if (node) window.__notices.push(node.innerText); })
      .observe(document.querySelector('[data-review-workspace]'), { subtree: true, childList: true }); })()`);
    await click(page, strip('Screen B'));
    await until(() => evaluate(page, `document.querySelector('[data-review-mode-tag]').innerText.startsWith('Recreating Screen B')`), 'Screen B on its way');
    await mouse(page, await center(reviewTool('Box (B)')));
    await until(async () => (await names())[1].endsWith('paused here'), 'Screen B', 30_000);
    assert.deepEqual([await selected(), await evaluate(page, 'window.__notices')], [['Highlight (H)'], []]);
  });
});

test('T003 browser: the strip renames, retakes, and removes screens and offers no ninth', {
  timeout: 120_000,
  concurrency: false,
}, async (context) => {
  await withReview(context, 't003-strip', { html: STEPS_MOCK }, async ({ page, names, saved, focus, ask }) => {
    const item = name => `[...document.querySelectorAll('[role="menuitem"]')].find(node => node.innerText.trim() === ${JSON.stringify(name)})`;
    const pick = async (screen, name) => { await click(page, `document.querySelector('[aria-label="Rename or Retake ${screen}"]')`); await click(page, item(name)); };
    const typeName = async text => {
      await until(async () => /^Name for screen/.test(await focus()), 'the name field');
      await evaluate(page, 'document.activeElement.select()');
      await page.send('Input.insertText', { text });
    };
    const capture = button('Pause & capture this screen');
    await pauseReview(page);
    await drawBox(page, ...LIST);

    // A refused name says why and stays open. Escape gives it up, Enter keeps a good one.
    await pick('Screen A', 'Rename');
    await typeName('x'.repeat(81));
    await press(page, 'Enter');
    await until(() => evaluate(page, `document.activeElement.getAttribute('aria-invalid') === 'true' && ${describedText('document.activeElement')}.includes('80')`), 'the refused name');
    await press(page, 'Escape');
    await until(async () => isDeepStrictEqual([await names(), await focus()], [['1. Screen A, 1 mark, paused here'], '1. Screen A, 1 mark, paused here']), 'the old name in focus');
    await pick('Screen A', 'Rename');
    await typeName('Team page');
    await press(page, 'Enter');
    await until(async () => isDeepStrictEqual([await names(), await focus()], [['1. Team page, 1 mark, paused here'], '1. Team page, 1 mark, paused here']), 'the new name in focus');

    // Retake belongs to Play. It keeps the name and the place, and asks before it clears marks.
    await click(page, `document.querySelector('[aria-label="Rename or Retake Team page"]')`);
    await visible(page, 'Play to the view you want, then Retake.');
    assert.equal(await evaluate(page, `${item('Retake with the current view')}.matches('[data-disabled]')`), true);
    await press(page, 'Escape');
    await playOn(page);
    await onScreen(page, MEMBERS);
    await pick('Team page', 'Retake with the current view');
    await visible(page, 'Its 1 mark will be cleared.');
    await ask('Retake screen');
    await until(async () => isDeepStrictEqual(await names(), ['1. Team page, 0 marks, paused here']), 'the retaken screen', 30_000);
    await until(() => saved()?.snapshots[0].trace.length === 1, 'the new view is saved');

    // The eighth screen is the last one. The button stays in reach and says what frees a place.
    for (let count = 2; count <= 8; count += 1) {
      await playOn(page);
      await onScreen(page, MEMBERS);
      await click(page, capture);
      await until(async () => (await names()).length === count, `screen ${count}`, 30_000);
    }
    await playOn(page);
    await onScreen(page, MEMBERS);
    await until(() => evaluate(page, `${capture}?.getAttribute('aria-disabled') === 'true'`), 'no ninth screen');
    assert.match(await evaluate(page, describedText(capture)), /Remove.+Retake/);
    await evaluate(page, `${capture}.focus()`);
    await press(page, 'Enter');
    assert.equal((await names()).length, 8);
    await click(page, `document.querySelector('[aria-label="Rename or Retake Team page"]')`);
    await until(() => evaluate(page, `${item('Retake with the current view')}?.matches(':not([data-disabled])')`), 'Retake needs no free place');
    await press(page, 'Escape');

    // Removing moves the focus to the neighbor, and after the last screen to Pause.
    await click(page, `document.querySelector('[aria-label="Remove Team page"]')`);
    await until(async () => (await names()).length === 7, 'seven screens');
    assert.equal(await focus(), '1. Screen A, 0 marks');
    await until(() => evaluate(page, `${capture}?.getAttribute('aria-disabled') !== 'true'`), 'a free place');
    for (const letter of 'ABCDEFG') await click(page, `document.querySelector('[aria-label="Remove Screen ${letter}"]')`);
    await until(async () => (await names()).length === 0, 'no screens');
    assert.equal(await focus(), 'Pause & capture this screen (P)');
  });
});

test('T003 browser: "Start again" comes before a useless Pause and keeps the whole draft', {
  timeout: 120_000,
  concurrency: false,
}, async (context) => {
  let saving = null;
  const wrap = adapter => ({ ...adapter, saveReview: async input => { await saving?.promise; return adapter.saveReview(input); } });
  await withReview(context, 't003-start-again', { html: STEPS_MOCK, wrap }, async ({ page, names, notice, focus, ask, saved }) => {
    const again = `[...document.querySelectorAll('[data-review-feedback] button')].find(node => node.innerText.trim() === 'Start again')`;
    const write = async text => {
      await click(page, button('Notes and more'));
      await until(async () => await focus() === 'Overall notes', 'the notes');
      await page.send('Input.insertText', { text });
      await press(page, 'Escape');
    };
    const restart = async label => {
      await click(page, again);
      await reviewPlays(page, label);
      await settleFocusPaint(page);
      await until(() => evaluate(page, `!${again}`), `${label}: no notice`);
      assert.equal(await focus(), 'Pause & capture this screen (P)', label);
    };
    // Step 101 turns Pause off. With an empty strip the notice is the only way on, so it comes by itself.
    // Review counts them a moment after they happen.
    let steps = 0;
    for (; steps < 100; steps += 1) await onScreen(page, MEMBERS);
    for (; steps < 105 && !await until(() => evaluate(page, `Boolean(${again})`), 'the notice', 1_500).catch(() => false); steps += 1) await onScreen(page, MEMBERS);
    assert.ok(steps > 100 && steps < 105, `the notice comes with step 101: ${steps}`);
    assert.match(await notice(), /^This screen cannot be locked /);
    assert.deepEqual([await names(), await evaluate(page, `${button('Pause & capture this screen')}.getAttribute('aria-disabled')`)], [[], 'true']);
    await restart('after step 101');

    // Nothing can show a rolled number again: not Pause, not a tool, and not Retake.
    await pauseReview(page);
    await drawBox(page, ...LIST);
    await playOn(page);
    for (const [way, attempt] of Object.entries({
      Pause: () => click(page, button('Pause & capture this screen')),
      tool: () => click(page, reviewTool('Box, pauses first')),
      Retake: async () => {
        await click(page, `document.querySelector('[aria-label="Rename or Retake Screen A"]')`);
        await click(page, `[...document.querySelectorAll('[role="menuitem"]')].find(node => node.innerText.trim() === 'Retake with the current view')`);
        await ask('Retake screen');
      },
    })) {
      // The last notes are not saved yet when the mock starts again.
      if (way === 'Retake') saving = Promise.withResolvers();
      await write(`${way} `);
      await onScreen(page, ROLL);
      await attempt();
      await until(() => evaluate(page, `Boolean(${again})`), `the notice after ${way}`, 60_000);
      assert.equal(await evaluate(page, `document.querySelector('[data-review-workspace]').dataset.reviewMode`), 'play', `${way} leaves the mock playing`);
      await restart(`after ${way}`);
    }
    assert.equal(saved().notes, 'Pause tool ');
    saving.resolve();
    await write('all kept');
    await markupSaved(page);
    assert.deepEqual([await names(), saved().notes, saved().snapshots[0].annotations.length], [['1. Screen A, 1 mark'], 'Pause tool Retake all kept', 1]);
  });
});

test('T003 browser: Send names the failing mark, Back lets saving and sending finish, and history shows every screen', {
  timeout: 180_000,
  concurrency: false,
}, async (context) => {
  let failing = true, seals = 0, gate = null;
  const held = async run => { if (gate) await gate.promise; return run(); };
  const hold = () => { gate = Promise.withResolvers(); gate.waiting = true; };
  const release = () => { gate.resolve(); gate = null; };
  const wrap = adapter => ({
    ...adapter,
    saveReview: input => held(() => adapter.saveReview(input)),
    sealReview: input => held(async () => {
      seals += 1;
      if (!failing) return adapter.sealReview(input);
      const { snapshots: [screen] } = JSON.parse(fs.readFileSync(path.join(current.reviews(), input.submissionId, 'working.json'), 'utf8')).state;
      throw Object.assign(new ReviewError('review_anchor_invalid'), { detail: { snapshotId: screen.id, annotationId: screen.annotations[0].id } });
    }),
  });
  /** @type {any} */
  let current;
  await withReview(context, 't003-send', { html: STEPS_MOCK, wrap }, async (review) => {
    const { page, feature, publication, names, notice, focus, ask, saved } = review;
    current = { reviews: () => path.join(review.fixture.root, ...path.posix.dirname(feature.specPath).split('/'), 'reviews') };
    await pauseReview(page);
    await drawBox(page, ...LIST);
    await playOn(page);
    await onScreen(page, MEMBERS);
    await pauseReview(page);

    // Back while a save is under way: it still lands in its own review, and nothing takes the focus.
    hold();
    await drawBox(page, ...LIST);
    await evaluate(page, `${button('Save markup')}.click()`);
    await click(page, button('Back'));
    await until(() => evaluate(page, `!document.querySelector('[data-review-workspace]')?.getClientRects().length`), 'the work item');
    await until(async () => await focus() === 'Open in Review', 'the focus on the work item');
    release();
    await until(() => saved()?.snapshots[1]?.annotations.length === 1, 'the late save');
    await settleFocusPaint(page);
    assert.equal(await focus(), 'Open in Review');
    await openFeatureReview(page);
    await pauseReview(page);
    assert.deepEqual(await names(), ['1. Screen A, 1 mark', '2. Screen B, 1 mark, paused here']);

    // Send stops at one mark, says which, and leads to it. Changing the mark takes the notice away.
    const send = async () => {
      await click(page, button('Send annotations'));
      await visible(page, 'Dude receives one report and 2 labeled images, in strip order:');
      await ask('Send annotations');
    };
    await send();
    await until(async () => (await notice()).startsWith('Nothing was sent: check Screen A, mark 1'), 'the failing mark');
    assert.match(await notice(), /Your draft is unchanged\./);
    await click(page, `[...document.querySelectorAll('[data-review-feedback] button')].find(node => node.innerText.trim() === 'Show the mark')`);
    await until(() => evaluate(page, `document.activeElement.classList.contains('dude-review-overlay')`), 'the failing mark in focus', 30_000);
    assert.deepEqual(await names(), ['1. Screen A, 1 mark, paused here', '2. Screen B, 1 mark']);
    await press(page, 'ArrowRight');
    await until(async () => await notice() === '', 'the notice of a changed mark');

    // Back during Send: it is delivered once, and again nothing takes the focus.
    failing = false;
    hold();
    await send();
    await until(async () => (await notice()).startsWith('Preparing screens'), 'the running Send');
    await click(page, button('Back'));
    await until(() => evaluate(page, `!document.querySelector('[data-review-workspace]')?.getClientRects().length`), 'the work item again');
    // The button that opened Review goes away with the request, so the heading has the focus.
    const spot = () => evaluate(page, `document.activeElement.tagName + ' ' + document.activeElement.innerText`);
    await until(async () => await spot() === 'H1 906 t003 send', 'the focus on the heading');
    release();
    const { textResultForLlm, binaryResultsForLlm } = await publication.result;
    const provenance = JSON.parse(fs.readFileSync(path.join(review.fixture.root, ...JSON.parse(textResultForLlm).review.provenance.path.split('/')), 'utf8'));
    assert.deepEqual([seals, provenance.snapshots.map(({ label }) => label), binaryResultsForLlm.map(({ data }) => hash(Buffer.from(data, 'base64')))],
      [2, ['Screen A', 'Screen B'], provenance.snapshots.map(({ imageRevision }) => imageRevision)], 'one delivery with both images in strip order');
    await until(() => evaluate(page, `!document.querySelector('[data-review-entry]')`), 'the answered request');
    await settleFocusPaint(page);
    assert.equal(await spot(), 'H1 906 t003 send');

    // The record shows each screen with its own picture. One that cannot be read says so and takes nothing else away.
    const cards = () => evaluate(page, `[...document.querySelectorAll('.dude-history-card')].map(card => {
      const image = card.querySelector('img');
      return [card.querySelector('h3').innerText, image ? image.alt : card.querySelector('[data-slot="notice"]')?.innerText, Boolean(image?.complete && image.naturalWidth)];
    })`);
    const open = async () => {
      await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Design'))`);
      await click(page, `[...document.querySelectorAll('button')].find(node => node.innerText.startsWith('Open sealed feedback') && node.getClientRects().length)`);
    };
    const [{ capture: { width, height } }] = provenance.snapshots;
    const card = (id, name) => [`${id} · ${name}`, `${id}, ${name}: annotated image, ${width} by ${height}, 1 mark`, true];
    await open();
    await until(async () => isDeepStrictEqual(await cards(), [card('S1', 'Screen A'), card('S2', 'Screen B')]), 'both pictures', 30_000)
      .catch(async () => assert.deepEqual(await cards(), [card('S1', 'Screen A'), card('S2', 'Screen B')]));
    assert.match(await evaluate(page, `document.querySelector('.dude-history-report').innerText`), /### S1-1\. box[\s\S]+### S2-1\. box/);
    await click(page, button('Back'));
    await page.send('Network.setCacheDisabled', { cacheDisabled: true });
    await page.send('Network.setBlockedURLs', { urls: ['*snapshotId=S2*'] });
    await open();
    await until(async () => isDeepStrictEqual(await cards(), [card('S1', 'Screen A'), ['S2 · Screen B', 'Image not shown It could not be read, or it is not the image that was sealed.', false]]), 'one missing picture', 30_000)
      .catch(async () => assert.deepEqual(await cards(), [card('S1', 'Screen A'), ['S2 · Screen B', 'Image not shown It could not be read, or it is not the image that was sealed.', false]]));
  });
});

/** 100: a second request that waits for a Review, and a hold on the next save or seal. @param {import('node:test').TestContext} context @param {string} slug @param {(review:any) => Promise<void>} run */
async function withTwoReviews(context, slug, run) {
  let gate = null, seals = 0;
  const held = async call => { const wait = gate; gate = null; await wait?.promise; return call(); };
  const wrap = adapter => ({
    ...adapter,
    saveReview: input => held(() => adapter.saveReview(input)),
    sealReview: input => { seals += 1; return held(() => adapter.sealReview(input)); },
  });
  await withReview(context, slug, { html: STEPS_MOCK, wrap }, async (review) => {
    const { page, fixture } = review;
    const other = createIdea(fixture.root, 907, `${slug}-other`, 'defined', '# Tasks\n\n- [x] T001@eeeeeeee Closed fixture remains review-eligible.\n');
    const request = requestFor(fixture, 'preview', createPreview(fixture.root, /** @type {any} */ (other), STEPS_MOCK), { kind: 'feature', ideaPath: other.ideaPath, specPath: other.specPath });
    request.prompt = 'Review the other mock';
    const second = await publish(fixture, request);
    try {
      await run({
        ...review, second,
        seals: () => seals,
        hold: () => { gate = Promise.withResolvers(); return gate.resolve; },
        openOther: async () => {
          await click(page, button('Back'));
          await clickRailTab(page, 'needs');
          // The Inbox still shows the first message.
          await click(page, `[...document.querySelectorAll('[aria-label="Message actions"] button')].find(node => node.innerText.trim() === 'Inbox')`);
          await click(page, `[...document.querySelectorAll('button')].find(node => node.innerText.includes('Review the other mock') && node.getClientRects().length)`);
          await click(page, button('Open in Review'));
          await reviewPlays(page, 'the other Review');
          await settleFocusPaint(page);
        },
      });
    } finally { second.controller.abort(); await second.result.catch(() => {}); }
  });
}

test('T003 browser: another Review opened during Send does not end it', {
  timeout: 120_000,
  concurrency: false,
}, async (context) => {
  await withTwoReviews(context, 't003-send-and-switch', async ({ page, fixture, publication, second, seals, hold, openOther, names, notice, focus, ask }) => {
    await pauseReview(page);
    await drawBox(page, ...LIST);
    await markupSaved(page);
    const release = hold();
    await click(page, button('Send annotations'));
    await ask('Send annotations');
    await until(async () => (await notice()).startsWith('Preparing screens'), 'the running Send');
    await openOther();
    await pauseReview(page);
    await drawBox(page, ...LIST);
    await markupSaved(page);
    const shown = async () => [await names(), await notice(), await focus(), await evaluate(page, `document.querySelector('[data-review-workspace]').dataset.reviewMode`)], before = await shown();
    release();

    // The first owner gets the report and its image once. The other Review stays as it is, and its request still waits.
    const phase = ({ record }) => fixture.provider.read().requests.find(({ requestHandle }) => requestHandle === record.requestHandle).phase;
    await until(() => phase(publication) !== 'pending', 'the delivery of the first Review');
    const { textResultForLlm, binaryResultsForLlm } = await publication.result;
    assert.match(JSON.parse(textResultForLlm).review.report.text, /### S1-1\. box/);
    assert.deepEqual([seals(), binaryResultsForLlm.length, phase(publication), phase(second)], [1, 1, 'awaiting_acknowledgment', 'pending']);
    await settleFocusPaint(page);
    assert.deepEqual(await shown(), before);
    assert.deepEqual(before[0], ['1. Screen A, 1 mark, paused here']);
  });
});

test('T003 browser: another Review opened during a save keeps every change', {
  timeout: 120_000,
  concurrency: false,
}, async (context) => {
  await withTwoReviews(context, 't003-save-and-switch', async ({ page, hold, openOther, saved, names }) => {
    await pauseReview(page);
    const release = hold();
    await drawBox(page, ...LIST);
    await until(() => evaluate(page, `document.querySelector('.dude-review-footer').innerText.startsWith('Saving')`), 'the running save');
    await drawBox(page, [300, 132], [360, 210]);
    await openOther();
    release();
    await until(() => saved()?.snapshots[0].annotations.length === 2, 'both marks of the first Review');
    assert.deepEqual(await names(), []);
  });
});

test('T003 browser: a newer draft is announced once, lists what would be lost, and replaces the old one', {
  timeout: 120_000,
  concurrency: false,
}, async (context) => {
  await withReview(context, 't003-newer-draft', { html: STEPS_MOCK }, async ({ page, bytes, saved, notice, names, ask, newer }) => {
    await pauseReview(page);
    await drawBox(page, ...LIST);
    await markupSaved(page);
    newer(state => { state.notes = 'Newer notes.'; });

    // Send finds it first. The way out is offered at once.
    await click(page, button('Send annotations'));
    await ask('Send annotations');
    await until(async () => (await notice()).startsWith('A newer draft exists'), 'the newer draft');

    // Saving finds it again after the next change. From then on the notice stays, and typing does not repeat it.
    await click(page, button('Notes and more'));
    await until(() => evaluate(page, `document.activeElement === ${field('Overall notes')}`), 'the notes');
    await page.send('Input.insertText', { text: 'M' });
    await until(() => evaluate(page, `document.querySelector('.dude-review-footer').innerText.startsWith('Not saved')`), 'the refused save');
    await installNativeAnnouncementProbe(page);
    await evaluate(page, `(() => { const node = document.querySelector('[data-dude-live-announcer]'); window.__said = []; new MutationObserver(() => window.__said.push(node.textContent)).observe(node, { subtree: true, childList: true, characterData: true }); })()`);
    for (const letter of 'ine') {
      await page.send('Input.insertText', { text: letter });
      await settleFocusPaint(page);
    }
    assert.deepEqual(await evaluate(page, `[...window.__said, ...window.__t011NativeAnnouncements.map(({ message }) => message)].filter(text => text.includes('newer'))`), []);
    await press(page, 'Escape');

    // The question lists what would be lost, and only the answer replaces it.
    await click(page, button('Load the newer draft'));
    await visible(page, 'Overall notes: \u201cMine\u201d');
    const before = bytes();
    await ask('Load newer draft');
    await until(async () => (await notice()).startsWith('Newer draft loaded'), 'the newer draft in its place', 30_000);
    await reviewPlays(page, 'the newer draft plays');
    assert.deepEqual([await names(), saved().notes, bytes(), await evaluate(page, `document.querySelector('.dude-review-footer').innerText.startsWith('Saved')`)], [['1. Screen A, 1 mark'], 'Newer notes.', before, true]);
    assert.equal(await evaluate(page, `document.querySelectorAll('.dude-review-engine').length`), 1);
  });
});

test('T004 browser: current capture failure keeps Review usable and save-only across platforms', {
  timeout: 240_000,
  concurrency: false,
}, async (context) => {
  if (!browserReady(context)) return;
  const output = evidence(context, 't004-portable-capture-failure');
  const board = installEmptyBoard();
  const incompatibleBrowser = installIncompatibleCaptureBrowser();
  let browserState;
  let fixture;
  let publication;
  let root;
  const runtimeErrors = [];
  const network = [];
  const baseCaptures = [];
  const baseSaves = [];
  const sealCalls = [];
  try {
    const selectedCaptureBrowser = findBrowser();
    assert.equal(path.resolve(selectedCaptureBrowser), path.resolve(incompatibleBrowser.executable),
      'production capture discovery selects the test-owned incompatible native executable');
    assert.equal(incompatibleBrowser.executableSha256, incompatibleBrowser.nodeSha256,
      'the discovered fixture is an exact owned copy of this Node executable');

    root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t004-capture-failure-'));
    const feature = createIdea(root, 713, 'portable-capture-failure', 'defined');
    const preview = createPreview(root, /** @type {any} */ (feature));
    fixture = await createFixture(root, null, base => ({
      ...base,
      async openReview(input) {
        const opened = await base.openReview(input);
        baseCaptures.push({
          requestRef:input.request.requestRef,
          workingRevision:opened.workingRevision,
          capture:structuredClone(opened.capture),
        });
        return opened;
      },
      async saveReview(input) {
        const saved = await base.saveReview(input);
        baseSaves.push(structuredClone(saved));
        return saved;
      },
      async sealReview(input) {
        sealCalls.push(input.request.requestRef);
        return base.sealReview(input);
      },
    }));
    const scope = {
      kind:'feature',
      ideaPath:feature.ideaPath,
      specPath:feature.specPath,
    };
    const request = requestFor(fixture, 'preview', preview, scope);
    request.prompt = 'Keep working markup when native image capture fails';
    publication = await publish(fixture, request);
    browserState = await startBrowser();
    const { page } = browserState;
    page.on('Runtime.exceptionThrown', event => runtimeErrors.push(event));
    page.on('Network.requestWillBeSent', event => {
      if (!event.request.url.startsWith(fixture.instance.url)) return;
      network.push({
        order:network.length + 1,
        url:event.request.url,
        method:event.request.method,
        path:new URL(event.request.url).pathname,
        body:event.request.postData ?? null,
      });
    });

    await navigate(page, fixture, 1440, 'light');
    await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
    await openFeatureReview(page);
    await visible(page, 'Image capture unavailable');
    await pauseReview(page);
    assert.equal(baseCaptures.length, 1);
    const actualCapture = baseCaptures[0].capture;
    assert.deepEqual({
      available:actualCapture.available,
      reason:actualCapture.reason,
      exitCodeAccepted:actualCapture.detail?.exitCode === 9
        || (process.platform === 'darwin' && actualCapture.detail?.signal === 'SIGABRT')
        || (actualCapture.detail?.stage === 'pipe_write' && actualCapture.detail?.exitCode == null),
      stageAccepted:['child_exit', 'pipe_write'].includes(actualCapture.detail?.stage),
    }, {
      available:false,
      reason:'review_capture_failed',
      exitCodeAccepted:true,
      stageAccepted:true,
    }, 'Node exits 9 under the actual capture browser flags at the real adapter boundary');
    const failureWording = actualCapture.detail.stage === 'pipe_write'
      ? 'The capture browser command pipe failed.'
      : 'The capture browser exited before the operation completed.';
    const expectedWarning = `${failureWording} Review cannot send report-only feedback. Working annotations are retained.`;
    await visible(page, expectedWarning);
    const warningProof = await saveRegressionProof(page, output, 'portable-capture-failure-notice', {
      actualCapture, expectedWarning,
    });
    for (const explanation of [failureWording,
      'Review cannot send report-only feedback. Working annotations are retained.']) {
      assert.ok(warningProof.tree.nodes.some(node => !node.ignored && node.name?.value?.includes(explanation)),
        `the capture-failure explanation reaches the accessibility tree: ${explanation}`);
    }

    const current = fixture.provider.read().requests.find(
      ({ requestHandle }) => requestHandle === publication.record.requestHandle,
    );
    const reviewDirectory = path.join(
      root,
      ...path.posix.dirname(feature.specPath).split('/'),
      'reviews',
      current.reviewSubmissionId,
    );
    const workingFile = path.join(reviewDirectory, 'working.json');
    const saveRequests = () => network.filter(entry =>
      entry.method === 'POST' && entry.path === '/api/needs-you/review/save');

    // The locked screen and the tool are persisted edits themselves. Let their
    // autosaves finish before measuring the one annotation save, which Save
    // markup can force or the ordinary autosave can finish before the control
    // is reached.
    await click(page, `document.querySelector('[aria-label="Box (B)"]')`);
    await until(() => baseSaves.length && JSON.parse(fs.readFileSync(workingFile, 'utf8')).state.tool === 'box', 'capture-failed Box tool autosave');
    await markupSaved(page);
    await openReviewDetails(page);
    const savesBefore = saveRequests().length;
    assert.equal(baseSaves.length, savesBefore, 'every save before the annotation is answered');
    const toolSave = JSON.parse(saveRequests().at(-1).body);
    assert.deepEqual({
      requestHandle:toolSave.requestHandle,
      revision:toolSave.revision,
      submissionId:toolSave.submissionId,
      workingRevision:toolSave.workingRevision,
      tool:toolSave.working.tool,
      screens:toolSave.working.snapshots.map(({ label, annotations }) => ({ label, annotations })),
    }, {
      requestHandle:publication.record.requestHandle,
      revision:request.revision,
      submissionId:current.reviewSubmissionId,
      workingRevision:baseSaves.at(-2)?.workingRevision ?? baseCaptures[0].workingRevision,
      tool:'box',
      screens:[{ label:'Screen A', annotations:[] }],
    });
    const toolWorkingBytes = fs.readFileSync(workingFile);
    const toolWorking = JSON.parse(toolWorkingBytes).state;
    assert.deepEqual(toolWorking, toolSave.working);
    assert.deepEqual(baseSaves.at(-1), {
      status:'saved', submissionId:current.reviewSubmissionId,
      workingRevision:hash(toolWorkingBytes),
    }, 'the tool autosave completes at the actual working-file revision');

    await click(page, button('Add at center'));
    await visible(page, 'Comments (1)');
    const annotationId = await evaluate(page,
      `document.querySelector('.dude-review-overlay [data-annotation]')?.getAttribute('data-annotation')`);
    assert.ok(annotationId, 'the native Add at center action draws a box');
    const workingSave = await saveWorkingMarkup(page, network, output);
    await until(() => baseSaves.length === savesBefore + 1, 'capture-failed annotation working save');
    assert.equal(saveRequests().length, savesBefore + 1,
      'exactly one annotation save follows the completed tool autosave');
    const [screen] = toolWorking.snapshots, v = screen.view.viewport;
    const annotationSave = JSON.parse(saveRequests()[savesBefore].body);
    // The box belongs to what the browser finds at its center.
    const { element, scrollBasis, ...box } = annotationSave.working.snapshots[0].annotations[0];
    assert.deepEqual(box, {
      id:annotationId, tool:'box',
      x1:v.scrollX + v.width / 4, y1:v.scrollY + v.height / 3,
      x2:v.scrollX + v.width * 3 / 4, y2:v.scrollY + v.height * 0.6,
      comment:'', replacement:'', styleNote:'',
    });
    assert.equal(element?.selectorMatches ?? 1, 1);
    const expectedBox = annotationSave.working.snapshots[0].annotations[0];
    const expectedState = {
      ...toolWorking, snapshots:[{ ...screen, annotations:[expectedBox] }], selectedId:annotationId, caret:null,
    };
    assert.deepEqual(annotationSave, {
      requestHandle:publication.record.requestHandle,
      revision:request.revision,
      submissionId:current.reviewSubmissionId,
      workingRevision:baseSaves[savesBefore - 1].workingRevision,
      working:expectedState,
    }, 'the annotation request saves the exact drawn box and selected tool in the same working submission');
    const annotationWorkingBytes = fs.readFileSync(workingFile);
    const annotationWorking = JSON.parse(annotationWorkingBytes);
    assert.deepEqual(annotationWorking, {
      version:2, submissionId:current.reviewSubmissionId, scope, preview,
      requestRef:request.requestRef, requestRevision:request.revision, state:expectedState,
    }, 'working.json echoes the exact annotation state and current artifact/request binding');
    assert.deepEqual(baseSaves[savesBefore], {
      status:'saved', submissionId:current.reviewSubmissionId,
      workingRevision:hash(annotationWorkingBytes),
    }, 'the annotation save response binds the actual persisted bytes');
    assert.notEqual(baseSaves[savesBefore].workingRevision, baseSaves[savesBefore - 1].workingRevision,
      'the annotation advances the tool-only working revision');
    await markupSaved(page);
    await closeReviewDetails(page);
    await click(page, button('Comments (1)'));
    const workingComment = '  Capture failed; keep this\u00a0working edit.\nSecond line.  ';
    await fill(page, field('Comment (optional)'), workingComment);
    assert.equal(await evaluate(page, `${field('Comment (optional)')}.value`), workingComment);

    const working = await until(() => {
      if (!fs.existsSync(workingFile)) return null;
      const value = JSON.parse(fs.readFileSync(workingFile, 'utf8'));
      return value.state.snapshots[0].annotations.length === 1
        && value.state.snapshots[0].annotations[0].comment === workingComment ? value : null;
    }, 'capture-failed edited working.json');
    assert.deepEqual(working.state.snapshots[0].annotations, [{ ...expectedBox, comment:workingComment }],
      'comment autosave preserves the exact drawn box');
    assert.equal(working.state.tool, 'box');
    assert.equal(working.state.selectedId, annotationId);
    assert.deepEqual(fs.readdirSync(reviewDirectory), ['working.json'],
      'capture failure retains only mutable working markup');
    await click(page, `document.querySelector('[aria-label="Close comments"]')`);
    await until(() => evaluate(page, `!document.querySelector('[aria-label="Close comments"]')`),
      'capture-failed comment editor closed');
    assert.equal(await evaluate(page, `${button('Send annotations')}.getAttribute('aria-disabled')`), 'true',
      'capture failure exposes no report-only send');
    assert.equal(await evaluate(page, describedText(button('Send annotations'))), 'Image capture is unavailable, so Review cannot send.');
    await click(page, `document.querySelector('[data-review-return]')`);
    await until(() => evaluate(page, `!document.querySelector(
      '[data-review-workspace]'
    )?.getClientRects().length && !document.querySelector(
      '#dude-panel-context'
    )?.hidden`), 'capture-failed Review return');

    // Remount the current app, then reopen the same request through its
    // accessible contextual action. The real adapter must reread working.json
    // while retaining the same honest capture failure and no seal or response.
    await navigate(page, fixture, 1440, 'light');
    await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
    await openFeatureReview(page);
    await visible(page, 'Image capture unavailable');
    await until(() => evaluate(page, `Boolean(${button('Comments (1)')})`), 'capture-failed saved markup restored on reopen', 30_000);
    assert.equal(baseCaptures.length, 2);
    assert.deepEqual(baseCaptures.map(entry => entry.capture), [actualCapture, actualCapture],
      'reopening keeps the provider lifetime negative capture descriptor');
    // A reload opens in Play. Choosing the mark recreates its screen and goes on in its comment.
    await click(page, button('Comments (1)'));
    await click(page, `document.querySelector('[data-annotation-id="${annotationId}"] button')`);
    await until(() => evaluate(page, `document.activeElement === ${field('Comment (optional)')}`), 'the recreated screen with its chosen mark', 30_000);
    assert.equal(await evaluate(page, `${field('Comment (optional)')}.value`), workingComment,
      'the edited working markup returns from working.json');
    await click(page, `document.querySelector('[aria-label="Close comments"]')`);
    await visible(page, 'Image capture unavailable');
    await saveRegressionProof(page, output, 'portable-capture-failure-reopened', {
      selectedCaptureBrowser,
      incompatibleExecutable:{
        source:incompatibleBrowser.nodeExecutable,
        sourceSha256:incompatibleBrowser.nodeSha256,
        copiedPath:incompatibleBrowser.executable,
        copiedSha256:incompatibleBrowser.executableSha256,
      },
      actualCapture,
      expectedWarning,
      working:{
        submissionId:working.submissionId,
        annotations:working.state.snapshots[0].annotations.length,
        comment:working.state.snapshots[0].annotations[0].comment,
      },
    });

    const finalRequest = fixture.provider.read().requests.find(
      ({ requestHandle }) => requestHandle === publication.record.requestHandle,
    );
    assert.equal(finalRequest.phase, 'pending',
      'save-only markup leaves the original owner waiter current');
    assert.deepEqual(fs.readdirSync(reviewDirectory), ['working.json']);
    assert.deepEqual(sealCalls, []);
    assert.equal(network.filter(entry =>
      entry.method === 'POST' && entry.path === '/api/needs-you/review/seal').length, 0);
    assert.equal(network.filter(entry =>
      entry.method === 'POST' && entry.path === '/api/needs-you/respond').length, 0);
    assert.deepEqual(runtimeErrors, []);
    const proof = {
      browser:browserState.version.Browser,
      fixtureRoot:root,
      selectedCaptureBrowser,
      incompatibleExecutableSha256:incompatibleBrowser.executableSha256,
      nodeExecutableSha256:incompatibleBrowser.nodeSha256,
      actualCapture,
      reviewOpens:baseCaptures.length,
      workingSaves:network.filter(entry =>
        entry.method === 'POST' && entry.path === '/api/needs-you/review/save').length,
      workingSave,
      savesBeforeAnnotation:savesBefore,
      toolSave:{ request:toolSave, response:baseSaves[savesBefore - 1] },
      annotationSave:{
        request:annotationSave, response:baseSaves[savesBefore], working:annotationWorking,
      },
      workingAnnotations:working.state.snapshots[0].annotations.length,
      reopenedComment:working.state.snapshots[0].annotations[0].comment,
      requestPhase:finalRequest.phase,
      seals:sealCalls.length,
      responses:network.filter(entry =>
        entry.method === 'POST' && entry.path === '/api/needs-you/respond').length,
    };
    writeEvidenceJson(output, 't004-portable-capture-failure', proof);
    output.results.push({
      case:'t004-portable-capture-failure-save-only',
      pass:true,
      browser:browserState.version.Browser,
      captureFailureStage:actualCapture.detail.stage,
      captureFailureExitCode:actualCapture.detail.exitCode,
      reviewOpens:baseCaptures.length,
      workingSaves:proof.workingSaves,
      seals:proof.seals,
      responses:proof.responses,
    });
  } finally {
    await runCleanupSteps(
      () => publication?.controller.abort(),
      () => publication?.result.catch(() => {}),
      () => browserState ? cleanupBrowserDriver(browserState) : undefined,
      () => fixture
        ? fixture.close({ removeRoot:fs.existsSync(fixture.root) })
        : root ? fs.rmSync(root, { recursive:true, force:true }) : undefined,
      () => incompatibleBrowser.close(),
      () => board.close(),
    );
  }
});

test('T012 browser: published capture warnings are closed, accessible, and retain save-only markup', {
  timeout: 240_000,
  concurrency: false,
}, async (context) => {
  if (!browserReady(context)) return;
  if (process.platform === 'win32') {
    context.skip('The test-owned failing browser uses the POSIX executable contract.');
    return;
  }
  const output = evidence(context, 't012-capture-diagnostics');
  const board = installEmptyBoard();
  const failingBrowser = installFailingCaptureBrowser();
  let browserState;
  let fixture;
  let root;
  const runtimeErrors = [];
  const network = [];
  const baseCaptures = [];
  const sealCalls = [];
  const diagnosticByRequest = new Map();
  const untrusted = 'UNTRUSTED_CAPTURE_DIAGNOSTIC_TEXT_MUST_NOT_RENDER';
  const ownedExitWording = {
    child_exit: 'The capture browser exited before the operation completed.',
    pipe_write: 'The capture browser command pipe failed.',
  };
  const cases = [
    {
      key: 'owned_exit',
      injected: null,
      wording: null,
    },
    {
      key: 'child_exit',
      injected: {
        available: false,
        reason: 'review_capture_failed',
        detail: { stage: 'child_exit', exitCode: 23 },
      },
      wording: 'The capture browser exited before the operation completed.',
    },
    {
      key: 'pipe_write',
      injected: {
        available: false,
        reason: 'review_capture_failed',
        detail: { stage: 'pipe_write', exitCode: 23 },
      },
      wording: 'The capture browser command pipe failed.',
    },
    {
      key: 'browser_missing',
      injected: { available: false, reason: 'review_browser_missing' },
      wording: 'No supported browser was found for image capture.',
    },
    {
      key: 'protocol',
      injected: {
        available: false,
        reason: 'review_capture_failed',
        detail: { stage: 'protocol', signal: 'SIGTERM' },
      },
      wording: 'The capture browser returned an invalid or failed protocol response.',
    },
    {
      key: 'timeout',
      injected: {
        available: false,
        reason: 'review_capture_timeout',
        detail: { stage: 'command_timeout' },
      },
      wording: 'The capture browser did not answer a command before its deadline.',
    },
    {
      key: 'cleanup',
      injected: {
        available: false,
        reason: 'review_capture_failed',
        detail: { stage: 'cleanup', cleanupUncertain: true },
      },
      wording: 'Cleanup of the capture browser or its temporary profile could not be confirmed.',
    },
    {
      key: 'unknown',
      injected: {
        available: false,
        reason: untrusted,
        detail: { stage: untrusted, message: untrusted, raw: untrusted },
        message: untrusted,
      },
      wording: 'Image capture is unavailable; the failure stage is unknown.',
    },
  ];
  try {
    // Arrange: each UI case uses the production adapter and real provider. The
    // first descriptor is the actual result from the owned exit-23 browser.
    // Later closed descriptors isolate the published wording map without
    // spawning more browsers or manufacturing additional transport failures.
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t012-capture-diagnostics-'));
    const feature = createIdea(root, 712, 'capture-diagnostic-warning', 'defined');
    const preview = createPreview(root, /** @type {any} */ (feature));
    fixture = await createFixture(root, null, (base) => ({
      ...base,
      async openReview(input) {
        const opened = await base.openReview(input);
        baseCaptures.push({
          requestRef: input.request.requestRef,
          capture: structuredClone(opened.capture),
        });
        const injected = diagnosticByRequest.get(input.request.requestRef);
        return injected ? { ...opened, capture: structuredClone(injected) } : opened;
      },
      async sealReview(input) {
        sealCalls.push(input.request.requestRef);
        return base.sealReview(input);
      },
    }));
    const scope = { kind: 'feature', ideaPath: feature.ideaPath, specPath: feature.specPath };
    const publications = new Map();
    for (const diagnostic of cases) {
      const request = requestFor(fixture, 'preview', preview, scope);
      request.prompt = `T012 ${diagnostic.key} capture warning`;
      diagnosticByRequest.set(request.requestRef, diagnostic.injected);
      publications.set(diagnostic.key, {
        request,
        publication: await publish(fixture, request),
      });
    }
    browserState = await startBrowser();
    const { page } = browserState;
    page.on('Runtime.exceptionThrown', (event) => runtimeErrors.push(event));
    page.on('Network.requestWillBeSent', (event) => {
      network.push({
        requestId: event.requestId,
        method: event.request.method,
        url: event.request.url,
      });
    });
    const rendered = [];

    // Act + Assert
    for (const diagnostic of cases) {
      const { request, publication } = publications.get(diagnostic.key);
      await navigate(page, fixture, 1440, 'light');
      const nativeProbe = await installNativeAnnouncementProbe(page);
      assert.equal(
        nativeProbe.wrapped,
        nativeProbe.supported,
        'the native announcement probe either delegates the actual API or leaves the DOM fallback untouched',
      );
      await clickRailTab(page, 'needs');
      await click(page, `[...document.querySelectorAll('button')].find((node) =>
        node.innerText.includes(${JSON.stringify(request.prompt)}) && node.getClientRects().length)`);
      await click(page, button('Open in Review'));
      await visible(page, 'Image capture unavailable');
      await pauseReview(page);
      const baseCapture = baseCaptures.find((entry) => entry.requestRef === request.requestRef)?.capture;
      const renderedCapture = diagnostic.injected ?? baseCapture;
      if (diagnostic.key === 'owned_exit') {
        assert.deepEqual(
          {
            available: renderedCapture?.available,
            reason: renderedCapture?.reason,
            stage: renderedCapture?.detail?.stage,
            exitCode: renderedCapture?.detail?.exitCode,
          },
          {
            available: false,
            reason: 'review_capture_failed',
            stage: renderedCapture?.detail?.stage,
            exitCode: 23,
          },
          'the actual owned exit-23 probe returns a closed capture failure with its exit code',
        );
        assert.ok(
          Object.hasOwn(ownedExitWording, renderedCapture.detail.stage),
          `the owned exit race must close as child_exit or pipe_write, not ${renderedCapture.detail.stage}`,
        );
      }
      const wording = diagnostic.wording ?? ownedExitWording[renderedCapture.detail.stage];
      const expected = `${wording} Review cannot send report-only feedback. Working annotations are retained.`;
      await visible(page, expected);
      const announcement = await observeLiveFeedback(page, expected, 2_000);
      const notice = await evaluate(page, `(() => {
        const expected = ${JSON.stringify(expected)};
        const node = [...document.querySelectorAll('[role="group"]')]
          .filter((candidate) => candidate.textContent.includes(expected))
          .sort((left, right) => left.textContent.length - right.textContent.length)[0];
        if (!node) return null;
        const ids = (node.getAttribute('aria-labelledby') || '').trim().split(/\\s+/).filter(Boolean);
        const labels = ids.map((id) => ({
          id,
          exists: Boolean(document.getElementById(id)),
          text: document.getElementById(id)?.textContent.replace(/\\s+/g, ' ').trim() || '',
        }));
        return {
          role: node.getAttribute('role'),
          text: node.textContent.replace(/\\s+/g, ' ').trim(),
          ariaLabel: node.getAttribute('aria-label') || '',
          ariaLabelledby: node.getAttribute('aria-labelledby') || '',
          labels,
          nativeTitleValid: Boolean((node.getAttribute('aria-label') || '').trim())
            || (labels.length > 0 && labels.every((label) => label.exists && label.text)),
        };
      })()`);
      const tree = await page.send('Accessibility.getFullAXTree');
      const axGroup = axGroupsContaining(tree, expected)[0] ?? null;
      const live = {
        channel: announcement.nativeSupported ? 'ariaNotify' : 'live-region',
        dom: announcement.samples.some(({ dom }) => dom.some((entry) => (
          entry.ownerDocument && entry.containsExpected
        ))),
        ax: announcement.samples.some(({ ax }) => ax.some((entry) => (
          entry.text.includes(expected) && ['polite', 'assertive'].includes(entry.live)
        ))),
        native: announcement.samples.some(({ nativeMatch }) => nativeMatch),
        announcerPopulated: announcement.samples.some(({ announcerText }) => Boolean(announcerText)),
      };
      assert.ok(notice, `${diagnostic.key} warning is rendered by the published Fluent MessageBar`);
      assert.equal(notice.nativeTitleValid, true, `${diagnostic.key} warning retains a native title reference`);
      assert.deepEqual(notice.labels.map(({ text }) => text), ['Image capture unavailable']);
      assert.ok(axGroup?.name?.trim(), `${diagnostic.key} warning has a named native AX group`);
      if (live.channel === 'ariaNotify') {
        assert.equal(live.native, true,
          `${diagnostic.key} warning reaches the browser's native high-priority ariaNotify API`);
        assert.equal(live.announcerPopulated, false,
          `${diagnostic.key} warning keeps [data-dude-live-announcer] empty when native ariaNotify succeeds`);
        assert.equal(
          await evaluate(page, `document.querySelector('[data-dude-live-announcer]')?.textContent?.trim() ?? ''`),
          '',
          `${diagnostic.key} warning leaves [data-dude-live-announcer] empty after native ariaNotify`,
        );
      } else {
        assert.deepEqual(
          { dom: live.dom, ax: live.ax },
          { dom: true, ax: true },
          `${diagnostic.key} warning reaches the owner-document DOM and native AX live region`,
        );
      }
      if (diagnostic.key === 'unknown') {
        assert.equal(await evaluate(page, `document.body.innerText.includes(${JSON.stringify(untrusted)})`), false,
          'unknown diagnostic keys and text are never echoed');
      }

      if (diagnostic.key === 'owned_exit') {
        assert.deepEqual(
          baseCapture,
          renderedCapture,
          'the UI oracle is rooted in the actual owned exit-23 preflight',
        );
        const saveCount = () => network.filter(({ url }) => url.endsWith('/api/needs-you/review/save')).length;
        const savePosts = saveCount();
        const sealPosts = network.filter(({ url }) => url.endsWith('/api/needs-you/review/seal')).length;
        const responsePosts = network.filter(({ url }) => url.endsWith('/api/needs-you/respond')).length;
        const saveControl = button('Save markup');
        const alreadySaved = 'Markup is already saved. Your work is kept as you go, so there is nothing waiting to save.';
        const savedState = `${saveControl}.matches('[aria-disabled="true"]')
          && ${describedText(saveControl)} === ${JSON.stringify(alreadySaved)}`;
        await click(page, `document.querySelector('[aria-label="Box (B)"]')`);
        await openReviewDetails(page);
        await click(page, button('Add at center'));
        await visible(page, 'Comments (1)');
        // Tool selection and Add at center each arm Review's 700 ms autosave,
        // which may already have saved or be saving this markup. Poll until the
        // explicit control is either truly enabled and hit-tested, or inactive
        // only because the markup is saved. The trusted press follows the
        // enabled observation with no intervening wait. An autosave landing in
        // that gap replaces the explicit save and does not add to it, because
        // save() awaits the in-flight save and posts only a dirty revision.
        const activation = await until(async () => {
          const savesBefore = saveCount();
          const observed = await evaluate(page, `(() => {
            const node = ${saveControl};
            const rect = node.getBoundingClientRect();
            const x = rect.left + rect.width / 2;
            const y = rect.top + rect.height / 2;
            const hit = document.elementFromPoint(x, y);
            const state = {
              enabled: !node.disabled && node.getAttribute('aria-disabled') !== 'true',
              saved: ${savedState},
              disabled: node.disabled,
              ariaDisabled: node.getAttribute('aria-disabled'),
              description: ${describedText(saveControl)},
              x, y,
              hit: Boolean(hit && (node === hit || node.contains(hit))),
            };
            if (state.enabled && state.hit) {
              const events = [];
              const receive = (event) => events.push({ type: event.type, isTrusted: event.isTrusted,
                intended: node.contains(event.target) });
              for (const type of ['pointerdown', 'click']) document.addEventListener(type, receive, true);
              window.__t012ReadSaveActivation = () => {
                for (const type of ['pointerdown', 'click']) document.removeEventListener(type, receive, true);
                delete window.__t012ReadSaveActivation;
                return events;
              };
            }
            return state;
          })()`);
          return (observed.enabled && observed.hit) || observed.saved ? { ...observed, savesBefore } : null;
        }, 'capture-unavailable Save markup enabled or already saved');
        if (activation.enabled) {
          await page.send('Input.dispatchMouseEvent', {
            type: 'mousePressed', x: activation.x, y: activation.y, button: 'left', buttons: 1, clickCount: 1,
          });
          await page.send('Input.dispatchMouseEvent', {
            type: 'mouseReleased', x: activation.x, y: activation.y, button: 'left', buttons: 0, clickCount: 1,
          });
          const delivered = await observeRuntime(page, 'window.__t012ReadSaveActivation()');
          assert.ok(delivered.some((event) => event.type === 'pointerdown' && event.isTrusted && event.intended),
            `the trusted Save markup press reaches the enabled control: ${JSON.stringify({ activation, delivered })}`);
        }
        const savesRequired = activation.enabled ? activation.savesBefore + 1 : savePosts + 1;
        await until(
          async () => saveCount() >= savesRequired && await evaluate(page, savedState),
          'capture-unavailable working markup saved',
        );
        if (activation.enabled) {
          assert.equal(saveCount(), activation.savesBefore + 1,
            'one enabled Save markup activation performs exactly one working save');
        } else {
          assert.deepEqual(
            { disabled: activation.disabled, ariaDisabled: activation.ariaDisabled, description: activation.description },
            { disabled: false, ariaDisabled: 'true', description: alreadySaved },
            'an autosaved Save markup stays focusable and is inactive only because the markup is saved',
          );
        }
        assert.ok(saveCount() > savePosts, 'capture-unavailable markup reaches at least one working save');
        await markupSaved(page);
        const sendDisabled = await evaluate(page, `(() => {
          const node = ${button('Send annotations')};
          const disabled = node.getAttribute('aria-disabled');
          node.click();
          return disabled;
        })()`);
        await evaluate(page, 'new Promise((resolve) => setTimeout(resolve, 100))');
        assert.equal(sendDisabled, 'true', 'capture-unavailable markup cannot be sent');
        assert.equal(await evaluate(page, `Boolean(document.querySelector('[role="alertdialog"]'))`), false, 'the disabled send asks nothing');
        assert.equal(
          network.filter(({ url }) => url.endsWith('/api/needs-you/review/seal')).length,
          sealPosts,
          'the disabled send performs no seal',
        );
        assert.equal(
          network.filter(({ url }) => url.endsWith('/api/needs-you/respond')).length,
          responsePosts,
          'capture-unavailable markup performs no report-only response',
        );
        const current = fixture.provider.read().requests.find(
          ({ requestHandle }) => requestHandle === publication.record.requestHandle,
        );
        assert.equal(current.phase, 'pending', 'the owner waiter remains current after a working save');
        const reviewDirectory = path.join(
          root,
          ...path.posix.dirname(feature.specPath).split('/'),
          'reviews',
          current.reviewSubmissionId,
        );
        assert.deepEqual(fs.readdirSync(reviewDirectory), ['working.json']);
        const working = JSON.parse(fs.readFileSync(path.join(reviewDirectory, 'working.json'), 'utf8'));
        assert.equal(working.state.snapshots[0].annotations.length, 1, 'Save markup retains the working annotation');
        await visible(page, expected);
        await saveRegressionProof(page, output, 'capture-diagnostic-owned-exit', {
          test: 'T012 browser: published capture warnings are closed, accessible, and retain save-only markup',
          browser: browserState.version.Browser,
          expected,
          notice,
          axGroup,
          live,
          baseCapture: baseCaptures.find((entry) => entry.requestRef === request.requestRef)?.capture,
          workingAnnotations: working.state.snapshots[0].annotations.length,
          saveActivation: {
            path: activation.enabled ? 'explicit' : 'autosaved',
            savesBeforeMutation: savePosts,
            savesBeforeActivation: activation.savesBefore,
            savesAfter: saveCount(),
          },
        });
      }
      rendered.push({
        key: diagnostic.key,
        expected,
        notice,
        axGroup,
        live,
      });
    }

    const probe = failingBrowser.read();
    assert.equal(probe.count, 1,
      'all later Review allocations reuse the first negative capability result without an automatic retry');
    assert.throws(
      () => process.kill(probe.pid, 0),
      (error) => error.code === 'ESRCH',
      'the one test-owned failing process has exited',
    );
    assert.equal(fs.existsSync(probe.profile), false, 'the actual failed preflight removed its owned profile');
    assert.equal(baseCaptures.length, cases.length);
    const actualCapture = baseCaptures[0].capture;
    assert.deepEqual(
      baseCaptures.map(({ capture }) => capture),
      cases.map(() => actualCapture),
      'the production adapter keeps one unchanged negative descriptor for its provider lifetime',
    );
    const injectedCases = cases.filter(({ injected }) => injected);
    assert.equal(new Set(injectedCases.map(({ wording }) => wording)).size, injectedCases.length,
      'browser missing, child exit, pipe write, protocol, timeout, cleanup, and unknown have distinct wording');
    assert.deepEqual(sealCalls, []);
    assert.deepEqual(runtimeErrors, []);
    writeEvidenceJson(output, 'capture-diagnostic-warning-matrix', {
      browser: browserState.version.Browser,
      executable: failingBrowser.executable,
      probe: { count: probe.count, profileRemoved: !fs.existsSync(probe.profile) },
      baseCaptures,
      rendered,
      sealCalls,
    });
    output.results.push({
      case: 't012-capture-diagnostic-warning-matrix',
      pass: true,
      browser: browserState.version.Browser,
      warningCases: rendered.map(({ key }) => key),
      browserProbes: probe.count,
      workingSaves: network.filter(({ url }) => url.endsWith('/api/needs-you/review/save')).length,
      seals: sealCalls.length,
    });
  } finally {
    await runCleanupSteps(
      () => fixture?.close({ removeRoot: false }),
      () => { if (root) fs.rmSync(root, { recursive: true, force: true }); },
      () => browserState ? cleanupBrowserDriver(browserState) : undefined,
      () => failingBrowser.close(),
      () => board.close(),
    );
  }
});

test('T011 review regression: dynamic status notices reach native live regions', {
  timeout: 180_000,
  concurrency: false,
}, async (context) => {
  if (!browserReady(context)) return;
  const output = evidence(context, 't011-review-status-announcements');
  const board = installEmptyBoard();
  let browserState;
  let fixture;
  const runtimeErrors = [];
  const network = [];
  try {
    // Arrange
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t011-review-live-'));
    const feature = createIdea(root, 701, 'review-live-feedback', 'defined');
    const preview = createPreview(root, /** @type {any} */ (feature));
    fixture = await createFixture(root);
    const factRequest = requestFor(fixture, 'fact', { input: { kind: 'text' } });
    factRequest.prompt = 'Receipt outcome announcement control';
    const fact = await publish(fixture, factRequest);
    const scope = { kind: 'feature', ideaPath: feature.ideaPath, specPath: feature.specPath };
    const previewRequest = requestFor(fixture, 'preview', preview, scope);
    previewRequest.prompt = 'Capture refusal announcement control';
    const review = await publish(fixture, previewRequest);

    browserState = await startBrowser();
    const { page } = browserState;
    page.on('Runtime.exceptionThrown', (event) => runtimeErrors.push(event));
    page.on('Network.requestWillBeSent', (event) => {
      network.push({ requestId: event.requestId, method: event.request.method, url: event.request.url });
    });
    await navigate(page, fixture, 1440, 'light');
    const nativeProbe = await installNativeAnnouncementProbe(page);
    assert.equal(
      nativeProbe.wrapped,
      nativeProbe.supported,
      'the native announcement probe either delegates the actual API or leaves the DOM fallback untouched',
    );
    await clickRailTab(page, 'needs');
    await click(page, `[...document.querySelectorAll('button')].find((node) =>
      node.innerText.includes('Receipt outcome announcement control') && node.getClientRects().length)`);
    await fill(page, `document.querySelector('textarea[aria-label="Write your answer"]')`, 'Decline this fixture response after owner review.');

    // Act: first exercise an actual owner-matched receipt outcome.
    await click(page, button('Send response'));
    const delivered = JSON.parse((await fact.result).textResultForLlm);
    assert.equal(delivered.status, 'awaiting_acknowledgment');
    await evaluate(page, `[...document.querySelectorAll('[aria-label="Message actions"] button')].find(node => node.innerText.trim() === 'Inbox')?.focus()`);
    const declinedFocusBefore = await evaluate(page, `document.activeElement?.innerText.trim() || null`);
    await acknowledge(fixture, delivered.receipt, 'declined', factRequest.source);
    const declinedText = 'The owner declined this response. A fresh request is needed before responding again.';
    await visible(page, declinedText);
    const declined = await observeLiveFeedback(page, declinedText);
    const declinedAnnouncerAfter = await evaluate(page, `document.querySelector('[data-dude-live-announcer]')?.textContent?.trim() ?? ''`);
    const declinedFocusAfter = await evaluate(page, `document.activeElement?.innerText.trim() || null`);
    fs.writeFileSync(
      path.join(output.directory, 'declined-outcome.live.ax.json'),
      `${JSON.stringify(declined.tree, null, 2)}\n`,
    );
    writeEvidenceJson(output, 'declined-outcome.live', {
      expected: declined.expected,
      samples: declined.samples,
      best: declined.best,
      focus: { before: declinedFocusBefore, after: declinedFocusAfter },
    });

    // Act again through the mounted Review engine: an annotation keeps its
    // place when the typed one is outside the reviewed viewport.
    await click(page, `[...document.querySelectorAll('[aria-label="Message actions"] button')].find(node => node.innerText.trim() === 'Inbox')`);
    const refusalText = await triggerReviewRefusal(page, previewRequest.prompt);
    await settleFocusPaint(page);
    await closeReviewDetails(page);
    await settleFocusPaint(page);
    await evaluate(page, `document.querySelector('[data-review-return]')?.focus()`);
    await until(
      () => evaluate(page, `document.activeElement === document.querySelector('[data-review-return]')`),
      'Back focus after capture refusal notice settles',
    );
    await settleFocusPaint(page);
    const focus = await evaluate(page, `({
      name: document.activeElement?.getAttribute('aria-label')
        || document.activeElement?.innerText?.trim() || null,
      isBack: document.activeElement === document.querySelector('[data-review-return]')
    })`);
    const refusal = await observeLiveFeedback(page, refusalText);
    const refusalAnnouncerAfter = await evaluate(page, `document.querySelector('[data-dude-live-announcer]')?.textContent?.trim() ?? ''`);
    fs.writeFileSync(
      path.join(output.directory, 'capture-refusal.live.ax.json'),
      `${JSON.stringify(refusal.tree, null, 2)}\n`,
    );
    writeEvidenceJson(output, 'capture-refusal.live', {
      expected: refusal.expected,
      samples: refusal.samples,
      best: refusal.best,
      focus,
    });

    const assertiveMatch = (observation, announcerAfter) => {
      const dom = observation.samples.some(({ dom }) => dom.some((entry) => (
        entry.ownerDocument && entry.containsExpected && entry.live === 'assertive'
      )));
      const ax = observation.samples.some(({ ax }) => ax.some((entry) => (
        entry.text.includes(observation.expected) && entry.live === 'assertive'
      )));
      const native = observation.samples.some(({ nativeMatch }) => nativeMatch);
      const announcerPopulated = observation.samples.some(({ announcerText }) => Boolean(announcerText))
        || Boolean(announcerAfter);
      return {
        channel: observation.nativeSupported ? 'ariaNotify' : 'live-region',
        dom,
        ax,
        native,
        announcerPopulated,
        delivered: observation.nativeSupported ? native : dom && ax,
      };
    };
    const declinedMatch = assertiveMatch(declined, declinedAnnouncerAfter);
    const refusalMatch = assertiveMatch(refusal, refusalAnnouncerAfter);
    const findings = [];
    if (declinedFocusBefore !== 'Inbox' || declinedFocusAfter !== declinedFocusBefore) findings.push({
      transition: 'owner outcome focus',
      expected: { before: 'Inbox', after: 'Inbox' },
      actual: { before: declinedFocusBefore, after: declinedFocusAfter },
    });
    if (!focus.isBack || focus.name !== 'Back') findings.push({
      transition: 'capture refusal focus',
      expected: 'Back',
      actual: focus.name,
    });
    if (!declinedMatch.delivered) findings.push({
      transition: 'owner-declined matching receipt',
      expected: declinedMatch.channel === 'ariaNotify'
        ? { nativeAPI: 'Document.ariaNotify', priority: 'high', text: declinedText }
        : { ownerDocumentDescendant: true, nativeAXLive: 'assertive', text: declinedText },
      actual: declinedMatch,
    });
    if (declinedMatch.channel === 'ariaNotify' && declinedMatch.announcerPopulated) findings.push({
      transition: 'owner-declined live-announcer non-duplication',
      expected: { announcerPopulated: false, announcerAfter: '' },
      actual: { announcerPopulated: declinedMatch.announcerPopulated, announcerAfter: declinedAnnouncerAfter },
    });
    if (!refusalMatch.delivered) findings.push({
      transition: 'Review capture refusal',
      expected: refusalMatch.channel === 'ariaNotify'
        ? { nativeAPI: 'Document.ariaNotify', priority: 'high', text: refusalText }
        : { ownerDocumentDescendant: true, nativeAXLive: 'assertive', text: refusalText },
      actual: refusalMatch,
    });
    if (refusalMatch.channel === 'ariaNotify' && refusalMatch.announcerPopulated) findings.push({
      transition: 'Review capture refusal live-announcer non-duplication',
      expected: { announcerPopulated: false, announcerAfter: '' },
      actual: { announcerPopulated: refusalMatch.announcerPopulated, announcerAfter: refusalAnnouncerAfter },
    });
    await saveRegressionProof(page, output, 'status-announcements', {
      test: 'T011 review regression: dynamic status notices reach native live regions',
      browser: browserState.version.Browser,
      nativeProbe,
      focus,
      declinedMatch,
      refusalMatch,
      findings,
      network,
      pendingReviewPhase: fixture.provider.read().requests.find(
        ({ requestHandle }) => requestHandle === review.record.requestHandle,
      )?.phase,
    });
    output.results.push({
      case: 'review-regression-status-announcements',
      browser: browserState.version.Browser,
      nativeAnnouncementSupported: nativeProbe.supported,
      focus,
      declinedMatch,
      refusalMatch,
      findings,
      networkRequests: network.length,
    });

    // Assert
    assert.deepEqual(runtimeErrors, []);
    assert.equal(
      fixture.provider.read().requests.find(
        ({ requestHandle }) => requestHandle === review.record.requestHandle,
      ).phase,
      'pending',
      'capture refusal preserves the real owner waiter',
    );
    assert.deepEqual(findings, [],
      'specific dynamic outcomes and warnings must enter the native API or owner-document/native AX live region');
  } finally {
    if (fixture) await fixture.close();
    if (browserState) {
      await cleanupBrowserDriver(browserState);
    }
    await board.close();
  }
});

test('T011 review regression: Review capture refusal notice has a valid accessible name', {
  timeout: 150_000,
  concurrency: false,
}, async (context) => {
  if (!browserReady(context)) return;
  const output = evidence(context, 't011-review-notice-name');
  const board = installEmptyBoard();
  let browserState;
  let fixture;
  const runtimeErrors = [];
  const network = [];
  try {
    // Arrange
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t011-review-name-'));
    const feature = createIdea(root, 711, 'review-notice-name', 'defined');
    const preview = createPreview(root, /** @type {any} */ (feature));
    fixture = await createFixture(root);
    const scope = { kind: 'feature', ideaPath: feature.ideaPath, specPath: feature.specPath };
    const request = requestFor(fixture, 'preview', preview, scope);
    request.prompt = 'Review notice accessible-name control';
    const publication = await publish(fixture, request);
    browserState = await startBrowser();
    const { page } = browserState;
    page.on('Runtime.exceptionThrown', (event) => runtimeErrors.push(event));
    page.on('Network.requestWillBeSent', (event) => {
      network.push({ requestId: event.requestId, method: event.request.method, url: event.request.url });
    });
    await navigate(page, fixture, 1440, 'light');
    await clickRailTab(page, 'needs');

    // Act
    const refusalText = await triggerReviewRefusal(page, request.prompt);
    const domNotice = await evaluate(page, `(() => {
      const expected = ${JSON.stringify(refusalText)};
      const candidates = [...document.querySelectorAll('[role="group"]')]
        .filter((node) => node.textContent.includes(expected))
        .sort((left, right) => left.textContent.length - right.textContent.length);
      const node = candidates[0];
      if (!node) return null;
      const ids = (node.getAttribute('aria-labelledby') || '').trim().split(/\\s+/).filter(Boolean);
      const labels = ids.map((id) => {
        const target = document.getElementById(id);
        return {
          id,
          exists: Boolean(target),
          text: target?.textContent.replace(/\\s+/g, ' ').trim() || '',
        };
      });
      const ariaLabel = node.getAttribute('aria-label') || '';
      return {
        role: node.getAttribute('role'),
        text: node.textContent.replace(/\\s+/g, ' ').trim(),
        ariaLabel,
        ariaLabelledby: node.getAttribute('aria-labelledby'),
        labels,
        labelReferenceValid: Boolean(ariaLabel.trim())
          || (labels.length > 0 && labels.every((label) => label.exists && label.text)),
      };
    })()`);
    const tree = await page.send('Accessibility.getFullAXTree');
    const axGroups = axGroupsContaining(tree, refusalText);
    fs.writeFileSync(
      path.join(output.directory, 'review-capture-refusal-name.ax.json'),
      `${JSON.stringify(tree, null, 2)}\n`,
    );
    const exactAxGroup = axGroups[0] ?? null;
    const properlyNamed = Boolean(
      domNotice?.labelReferenceValid && exactAxGroup?.name?.trim(),
    );
    const proof = {
      test: 'T011 review regression: Review capture refusal notice has a valid accessible name',
      browser: browserState.version.Browser,
      expectedText: refusalText,
      domNotice,
      axGroups,
      properlyNamed,
      network,
    };
    writeEvidenceJson(output, 'review-capture-refusal-name', proof);
    await saveRegressionProof(page, output, 'review-notice-name', proof);
    output.results.push({
      case: 'review-regression-notice-name',
      browser: browserState.version.Browser,
      domNotice,
      axGroups,
      properlyNamed,
      networkRequests: network.length,
    });

    // Assert
    assert.deepEqual(runtimeErrors, []);
    assert.equal(
      fixture.provider.read().requests.find(
        ({ requestHandle }) => requestHandle === publication.record.requestHandle,
      ).phase,
      'pending',
      'the named notice oracle exercises the real non-consuming capture refusal',
    );
    assert.ok(domNotice, 'the exact Review engine refusal MessageBar remains visually rendered');
    assert.ok(exactAxGroup, 'the exact rendered refusal has a native AX group');
    assert.equal(properlyNamed, true,
      'this specific Review refusal needs a mounted title reference or another valid explicit accessible label');
  } finally {
    if (fixture) await fixture.close();
    if (browserState) {
      await cleanupBrowserDriver(browserState);
    }
    await board.close();
  }
});

test('T011 review regression: latest history navigation wins over superseded reads and errors', {
  timeout: 180_000,
  concurrency: false,
}, async (context) => {
  if (!browserReady(context)) return;
  const output = evidence(context, 't011-history-navigation-race');
  const board = installEmptyBoard();
  let browserState;
  let fixture;
  const runtimeErrors = [];
  const network = [];
  const paused = new Map();
  const terminal = new Map();
  const interceptionErrors = [];
  const driverEvents = [];
  const diagnosticStartedAt = Date.now();
  let transportSequence = 0;
  let droppedTransportEvents = 0;
  let diagnosticFailure = null;
  let diagnosticRecords = [];
  const recordTransport = (entry) => {
    const value = {
      sequence: ++transportSequence,
      elapsedMs: Date.now() - diagnosticStartedAt,
      ...entry,
    };
    if (network.length < 256) network.push(value);
    else droppedTransportEvents += 1;
  };
  const recordDriver = (phase, record, extra = {}) => {
    driverEvents.push({
      sequence: driverEvents.length + 1,
      elapsedMs: Date.now() - diagnosticStartedAt,
      phase,
      label: record.label,
      submissionId: record.submissionId,
      ...extra,
    });
  };
  const boundedObservation = async (label, probe) => {
    let timer;
    const observed = await Promise.race([
      Promise.resolve().then(probe).then(
        (value) => ({ available: true, value }),
        (error) => ({ available: false, reason: `${label}: ${error.message}` }),
      ),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve({
          available: false,
          reason: `${label}: diagnostic deadline after 1500ms`,
        }), 1_500);
      }),
    ]);
    clearTimeout(timer);
    return observed;
  };
  try {
    // Arrange: two immutable records are serialized as production history and
    // then independently accepted by the real adapter before the UI uses them.
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t011-history-race-'));
    const feature = createIdea(root, 721, 'history-navigation', 'defined');
    const preview = createPreview(root, /** @type {any} */ (feature));
    const scope = { kind: 'feature', ideaPath: feature.ideaPath, specPath: feature.specPath };
    const historyA = createSealedHistory(root, scope, preview, {
      submissionId: '11111111-1111-4111-8111-111111111111',
      label: 'History A',
      revision: hash('history-a-artifact-revision'),
    });
    const historyB = createSealedHistory(root, scope, preview, {
      submissionId: '22222222-2222-4222-8222-222222222222',
      label: 'History B',
      revision: hash('history-b-artifact-revision'),
    });
    const successorFeature = createIdea(root, 722, 'history-successor', 'defined');
    const successorPreview = createPreview(root, /** @type {any} */ (successorFeature));
    const successorScope = {
      kind: 'feature',
      ideaPath: successorFeature.ideaPath,
      specPath: successorFeature.specPath,
    };
    const successorHistory = createSealedHistory(root, successorScope, successorPreview, {
      submissionId: '33333333-3333-4333-8333-333333333333',
      label: 'History successor',
      revision: hash('history-successor-artifact-revision'),
    });
    diagnosticRecords = [historyA, historyB];
    fixture = await createFixture(root);
    const validatedList = fixture.adapter.readHistory({
      scope,
      signal: new AbortController().signal,
    });
    const validatedA = fixture.adapter.readHistory({
      scope,
      submissionId: historyA.submissionId,
      signal: new AbortController().signal,
    });
    const validatedB = fixture.adapter.readHistory({
      scope,
      submissionId: historyB.submissionId,
      signal: new AbortController().signal,
    });
    assert.deepEqual(
      validatedList.items.map(({ submissionId }) => submissionId),
      [historyA.submissionId, historyB.submissionId],
    );
    assert.ok(validatedA.report.includes('History A retained report.'));
    assert.ok(validatedB.report.includes('History B retained report.'));
    assert.deepEqual(
      fixture.adapter.readHistory({
        scope: successorScope,
        signal: new AbortController().signal,
      }).items.map(({ submissionId }) => submissionId),
      [successorHistory.submissionId],
    );

    browserState = await startBrowser();
    const { page } = browserState;
    page.on('Runtime.exceptionThrown', (event) => runtimeErrors.push(event));
    page.on('Network.requestWillBeSent', (event) => {
      const url = event.request.url.startsWith('data:')
        ? `data:${event.request.url.slice(5, event.request.url.indexOf(',') + 1)}[${event.request.url.length} characters]`
        : event.request.url;
      const entry = {
        phase: 'requested',
        requestId: event.requestId,
        method: event.request.method,
        url,
      };
      recordTransport(entry);
    });
    page.on('Network.loadingFinished', (event) => {
      terminal.set(event.requestId, { phase: 'finished', encodedDataLength: event.encodedDataLength });
      recordTransport({ phase: 'finished', requestId: event.requestId, encodedDataLength: event.encodedDataLength });
    });
    page.on('Network.loadingFailed', (event) => {
      terminal.set(event.requestId, {
        phase: 'failed',
        errorText: event.errorText,
        canceled: event.canceled ?? false,
      });
      recordTransport({
        phase: 'failed',
        requestId: event.requestId,
        errorText: event.errorText,
        canceled: event.canceled ?? false,
      });
    });
    page.on('Fetch.requestPaused', (event) => {
      const url = new URL(event.request.url);
      const submissionId = url.searchParams.get('submissionId');
      if (!submissionId) return;
      const records = paused.get(submissionId) ?? [];
      records.push(event);
      paused.set(submissionId, records);
      recordTransport({
        phase: 'paused-response',
        fetchRequestId: event.requestId,
        networkId: event.networkId,
        submissionId,
        status: event.responseStatusCode,
        url: event.request.url,
      });
    });

    await navigate(page, fixture, 1440, 'light');
    await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
    await until(() => evaluate(page, `Boolean(document.querySelector('[aria-label="Work item views"]'))`), 'feature workspace loaded');
    await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Design'))`);
    await visible(page, 'Sealed feedback history');
    await visible(page, historyA.submissionId);
    await visible(page, historyB.submissionId);
    await until(
      () => evaluate(page, `${button('Refresh')}.getAttribute('aria-busy') !== 'true'`),
      'initial selected Context is no longer busy',
    );
    await until(() => {
      const initialIndexReads = network.filter(({ phase, url }) => (
        phase === 'requested' && url.endsWith('/api/work-index')
      ));
      return initialIndexReads.length > 0
        && initialIndexReads.every(({ requestId }) => terminal.has(requestId));
    }, 'initial selected Context work-index completion');
    await evaluate(page, `new Promise((resolve) => requestAnimationFrame(() =>
      Promise.resolve().then(() => requestAnimationFrame(resolve))))`);
    await clickRailTab(page, 'new');
    const localDraft = '  Local draft must survive superseded history.\n\nExact bytes.  ';
    await fill(page, field('Describe the work'), localDraft);
    await clickRailTab(page, 'overview');
    await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
    await visible(page, 'Sealed feedback history');
    await evaluate(page, `(() => {
      const ids = ${JSON.stringify([historyA.submissionId, historyB.submissionId])};
      const events = [], nodes = new WeakMap(), known = new Map();
      const counts = Object.fromEntries(ids.map((id) => [id, {
        pointerDown: 0,
        mouseDown: 0,
        mouseUp: 0,
        clickCapture: 0,
        clickBubble: 0,
      }]));
      const startedAt = performance.now();
      let sequence = 0, droppedEvents = 0, nextNode = 1, prior = '', gesture = null;
      const push = (kind, value) => {
        const entry = {
          sequence: ++sequence,
          elapsedMs: Math.round((performance.now() - startedAt) * 10) / 10,
          kind,
          ...value,
        };
        if (events.length < 128) events.push(entry);
        else droppedEvents += 1;
      };
      const describe = (node) => {
        const element = node instanceof Element ? node : null;
        const button = element?.closest('button') ?? null;
        const submissionId = ids.find((id) => button?.textContent.includes(id)) ?? null;
        let nodeId = button && submissionId ? nodes.get(button) : null;
        if (button && submissionId && !nodeId) {
          nodeId = 'history-button-' + nextNode++;
          nodes.set(button, nodeId);
          known.set(nodeId, { node: button, submissionId });
        }
        return {
          tag: element?.tagName ?? null,
          submissionId,
          historyNodeId: nodeId,
          connected: element?.isConnected ?? null,
        };
      };
      const buttonState = (submissionId) => {
        const button = [...document.querySelectorAll('button')]
          .find((node) => node.textContent.includes(submissionId)) ?? null;
        if (!button) return { submissionId, present: false };
        const identified = describe(button);
        const rect = button.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        const hit = document.elementFromPoint(x, y);
        return {
          submissionId,
          historyNodeId: identified.historyNodeId,
          connected: button.isConnected,
          visible: Boolean(button.getClientRects().length),
          disabled: button.matches(':disabled,[aria-disabled="true"]'),
          rect: {
            x: Math.round(rect.x * 10) / 10,
            y: Math.round(rect.y * 10) / 10,
            width: Math.round(rect.width * 10) / 10,
            height: Math.round(rect.height * 10) / 10,
          },
          correctCenterHit: describe(hit).historyNodeId === identified.historyNodeId,
        };
      };
      const current = () => {
        const selectedTab = document.querySelector('[role="tab"][aria-selected="true"]');
        const visiblePanel = [...document.querySelectorAll('[role="tabpanel"]')]
          .find((node) => !node.hidden);
        return {
          heading: document.querySelector('h1')?.textContent.trim() || null,
          selectedView: selectedTab?.textContent.trim() || null,
          selectedTabId: selectedTab?.id || null,
          visiblePanelId: visiblePanel?.id || null,
          activeElement: describe(document.activeElement),
          buttons: ids.map(buttonState),
        };
      };
      const snapshot = (reason, force = false) => {
        const value = current();
        const signature = JSON.stringify([
          value.selectedTabId,
          value.visiblePanelId,
          value.buttons.map(({ historyNodeId, connected, rect }) => (
            [historyNodeId, connected, rect]
          )),
        ]);
        if (force || signature !== prior) {
          prior = signature;
          push('inventory', { reason, value });
        }
        return value;
      };
      const nativeEvent = (event) => {
        const eventTarget = describe(event.target);
        const relatedTarget = describe(event.relatedTarget);
        if ((event.type === 'pointerdown' || event.type === 'mousedown') && eventTarget.submissionId) {
          gesture = {
            submissionId: eventTarget.submissionId,
            historyNodeId: eventTarget.historyNodeId,
          };
        }
        if (!eventTarget.submissionId && !relatedTarget.submissionId && !gesture) return;
        if (eventTarget.submissionId) {
          if (event.type === 'pointerdown') counts[eventTarget.submissionId].pointerDown += 1;
          if (event.type === 'mousedown') counts[eventTarget.submissionId].mouseDown += 1;
          if (event.type === 'mouseup') counts[eventTarget.submissionId].mouseUp += 1;
          if (event.type === 'click') counts[eventTarget.submissionId].clickCapture += 1;
        }
        push('native-event', {
          type: event.type,
          target: eventTarget,
          relatedTarget,
          gesture,
          correctGestureTarget: gesture
            ? eventTarget.historyNodeId === gesture.historyNodeId
            : null,
          point: Number.isFinite(event.clientX) ? { x: event.clientX, y: event.clientY } : null,
          activeElement: describe(document.activeElement),
        });
        queueMicrotask(() => snapshot('after-' + event.type));
      };
      const bubbledClick = (event) => {
        const eventTarget = describe(event.target);
        if (!eventTarget.submissionId) return;
        counts[eventTarget.submissionId].clickBubble += 1;
        push('native-click-bubbled', {
          target: eventTarget,
          gesture,
          correctGestureTarget: eventTarget.historyNodeId === gesture?.historyNodeId,
        });
        gesture = null;
      };
      const eventTypes = ['pointerdown', 'mousedown', 'focusin', 'pointerup', 'mouseup', 'click', 'focusout'];
      for (const type of eventTypes) document.addEventListener(type, nativeEvent, true);
      document.addEventListener('click', bubbledClick, false);
      const observer = new MutationObserver(() => snapshot('history-inventory-mutation'));
      observer.observe(document.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['hidden', 'aria-selected'],
      });
      window.__t011HistoryDiagnostic = {
        snapshot,
        interaction(submissionId) {
          const value = current();
          return {
            clickBubble: counts[submissionId]?.clickBubble ?? 0,
            gestureSubmissionId: gesture?.submissionId ?? null,
            pressedNodeId: gesture?.historyNodeId ?? null,
            currentButton: value.buttons.find((buttonState) => (
              buttonState.submissionId === submissionId
            )) ?? null,
          };
        },
        nodeState(nodeId) {
          const node = known.get(nodeId)?.node ?? null;
          if (!node) return null;
          const rect = node.getBoundingClientRect();
          return {
            nodeId,
            connected: node.isConnected,
            rect: {
              x: Math.round(rect.x * 10) / 10,
              y: Math.round(rect.y * 10) / 10,
              width: Math.round(rect.width * 10) / 10,
              height: Math.round(rect.height * 10) / 10,
            },
          };
        },
        read() {
          const final = snapshot('final', true);
          observer.disconnect();
          for (const type of eventTypes) document.removeEventListener(type, nativeEvent, true);
          document.removeEventListener('click', bubbledClick, false);
          return {
            events,
            droppedEvents,
            counts,
            final,
            knownNodes: [...known].map(([nodeId, entry]) => {
              const node = entry.node;
              const rect = node.getBoundingClientRect();
              return {
                nodeId,
                submissionId: entry.submissionId,
                connected: node.isConnected,
                rect: {
                  x: Math.round(rect.x * 10) / 10,
                  y: Math.round(rect.y * 10) / 10,
                  width: Math.round(rect.width * 10) / 10,
                  height: Math.round(rect.height * 10) / 10,
                },
              };
            }),
          };
        },
      };
      snapshot('installed', true);
      return true;
    })()`);
    await page.send('Fetch.enable', {
      patterns: [{
        urlPattern: '*review/history*submissionId*',
        requestStage: 'Response',
      }],
    });

    const historyButton = (record) => `[...document.querySelectorAll('button')].find((node) =>
      node.innerText.includes(${JSON.stringify(record.submissionId)}) && node.getClientRects().length)`;
    const clickHistory = async (record) => {
      recordDriver('click-started', record);
      try {
        const expectedClickCount = driverEvents.filter((event) => (
          event.phase === 'click-driver-returned' && event.submissionId === record.submissionId
        )).length + 1;
        await click(page, historyButton(record));
        const interaction = await evaluate(
          page,
          `window.__t011HistoryDiagnostic.interaction(${JSON.stringify(record.submissionId)})`,
        );
        if (interaction.clickBubble !== expectedClickCount) {
          recordDriver('native-click-missing', record, interaction);
          throw new Error(`${record.label} native click did not complete; pressed node ${
            interaction.pressedNodeId ?? 'unavailable'
          }, current node ${interaction.currentButton?.historyNodeId ?? 'unavailable'}`);
        }
        recordDriver('click-driver-returned', record, {
          nativeClickCount: interaction.clickBubble,
        });
      } catch (error) {
        recordDriver('click-driver-failed', record, { message: error.message });
        throw error;
      }
    };
    const waitPaused = (record, occurrence) => until(() => (
      paused.get(record.submissionId)?.[occurrence] ?? null
    ), `${record.label} paused history response ${occurrence + 1}`);
    const waitTerminal = async (event, label) => {
      if (!event.networkId) return;
      await until(() => terminal.get(event.networkId), `${label} network completion`);
    };
    const continuePaused = async (event, label) => {
      try {
        await page.send('Fetch.continueRequest', { requestId: event.requestId });
        recordTransport({ phase: 'continued', fetchRequestId: event.requestId, networkId: event.networkId, label });
      } catch (error) {
        interceptionErrors.push({ label, action: 'continue', message: error.message });
      }
      await waitTerminal(event, label);
    };
    const failPaused = async (event, label) => {
      try {
        await page.send('Fetch.failRequest', {
          requestId: event.requestId,
          errorReason: 'ConnectionReset',
        });
        recordTransport({ phase: 'failed-by-test', fetchRequestId: event.requestId, networkId: event.networkId, label });
      } catch (error) {
        interceptionErrors.push({ label, action: 'fail', message: error.message });
      }
      await waitTerminal(event, label);
    };
    const settleReact = () => evaluate(page, `new Promise((resolve) => requestAnimationFrame(() =>
      Promise.resolve().then(() => requestAnimationFrame(resolve))))`);
    const displayedSubmission = () => evaluate(page, `(() => {
      const text = document.body.innerText;
      for (const id of ${JSON.stringify([historyA.submissionId, historyB.submissionId])}) {
        if (text.includes('Submission: ' + id)) return id;
      }
      return null;
    })()`);

    // Act 1: hold A, press B, and let an ordinary workspace hint complete its
    // real work-index and history-list reads before releasing at the same point.
    await clickHistory(historyA);
    const aFirst = await waitPaused(historyA, 0);
    const workReadsBeforeGesture = network.filter(({ phase, url }) => (
      phase === 'requested' && url.endsWith('/api/work-index')
    )).length;
    const listReadsBeforeGesture = network.filter(({ phase, url }) => {
      if (phase !== 'requested' || typeof url !== 'string' || url.startsWith('data:')) return false;
      try {
        const parsed = new URL(url);
        return parsed.pathname === '/api/needs-you/review/history'
          && !parsed.searchParams.has('submissionId');
      } catch {
        return false;
      }
    }).length;
    const bRequestsBeforeGesture = network.filter(({ phase, url }) => {
      if (phase !== 'requested' || typeof url !== 'string' || url.startsWith('data:')) return false;
      try {
        const parsed = new URL(url);
        return parsed.pathname === '/api/needs-you/review/history'
          && parsed.searchParams.get('submissionId') === historyB.submissionId;
      } catch {
        return false;
      }
    }).length;
    const bPoint = await until(() => evaluate(page, `(() => {
      const node = ${historyButton(historyB)};
      if (!node) return null;
      node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const rect = node.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const hit = document.elementFromPoint(x, y);
      const state = window.__t011HistoryDiagnostic.interaction(${JSON.stringify(historyB.submissionId)});
      return state.currentButton?.connected && state.currentButton.visible
        && state.currentButton.correctCenterHit && hit && (node === hit || node.contains(hit))
        ? { x, y, button: state.currentButton } : null;
    })()`), 'stable History B press point');
    recordDriver('press-started', historyB, { point: { x: bPoint.x, y: bPoint.y } });
    await page.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: bPoint.x,
      y: bPoint.y,
      button: 'left',
      buttons: 1,
      clickCount: 1,
    });
    const afterPress = await evaluate(
      page,
      `window.__t011HistoryDiagnostic.interaction(${JSON.stringify(historyB.submissionId)})`,
    );
    fixture.provider.onEvent({ id: randomUUID(), type: 'session.idle', data: { aborted: false } });
    const gestureIndexRequest = await until(() => {
      const indexRequests = network.filter(({ phase, url }) => (
        phase === 'requested' && url.endsWith('/api/work-index')
      ));
      return indexRequests.length > workReadsBeforeGesture ? indexRequests.at(-1) : null;
    }, 'workspace work-index reread between History B press and release');
    const gestureListRequest = await until(() => {
      const listRequests = network.filter(({ phase, url }) => {
        if (phase !== 'requested' || typeof url !== 'string' || url.startsWith('data:')) return false;
        try {
          const parsed = new URL(url);
          return parsed.pathname === '/api/needs-you/review/history'
            && !parsed.searchParams.has('submissionId');
        } catch {
          return false;
        }
      });
      return listRequests.length > listReadsBeforeGesture ? listRequests.at(-1) : null;
    }, 'history LIST reread between History B press and release');
    await Promise.all([
      until(
        () => terminal.get(gestureIndexRequest.requestId),
        'work-index response completion between History B press and release',
      ),
      until(
        () => terminal.get(gestureListRequest.requestId),
        'history LIST response completion between History B press and release',
      ),
    ]);
    await settleReact();
    const afterGestureRefresh = await evaluate(page, `(() => {
      const interaction = window.__t011HistoryDiagnostic.interaction(${JSON.stringify(historyB.submissionId)});
      return {
        ...interaction,
        pressedNode: window.__t011HistoryDiagnostic.nodeState(interaction.pressedNodeId),
      };
    })()`);
    await page.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: bPoint.x,
      y: bPoint.y,
      button: 'left',
      buttons: 0,
      clickCount: 1,
    });
    await settleReact();
    const afterGestureRelease = await evaluate(
      page,
      `window.__t011HistoryDiagnostic.interaction(${JSON.stringify(historyB.submissionId)})`,
    );
    const bFirstObservation = await boundedObservation(
      'History B paused response after native release',
      () => until(
        () => paused.get(historyB.submissionId)?.[0] ?? null,
        'History B paused response after native release',
        1_500,
      ),
    );
    const bFirst = bFirstObservation.available ? bFirstObservation.value : null;
    const bPausedResponsesAfterGesture = paused.get(historyB.submissionId)?.length ?? 0;
    const bRequestsAfterGesture = network.filter(({ phase, url }) => {
      if (phase !== 'requested' || typeof url !== 'string' || url.startsWith('data:')) return false;
      try {
        const parsed = new URL(url);
        return parsed.pathname === '/api/needs-you/review/history'
          && parsed.searchParams.get('submissionId') === historyB.submissionId;
      } catch {
        return false;
      }
    }).length;
    if (afterGestureRelease.clickBubble === 1) {
      recordDriver('click-driver-returned', historyB, {
        nativeClickCount: afterGestureRelease.clickBubble,
      });
    }
    const gestureFindings = [];
    if (afterPress.pressedNodeId !== bPoint.button.historyNodeId) gestureFindings.push({
      check: 'pressed B node identity',
      expected: bPoint.button.historyNodeId,
      actual: afterPress.pressedNodeId,
    });
    if (afterGestureRefresh.pressedNode?.connected !== true
      || afterGestureRefresh.currentButton?.historyNodeId !== bPoint.button.historyNodeId
      || JSON.stringify(afterGestureRefresh.currentButton?.rect) !== JSON.stringify(bPoint.button.rect)
      || JSON.stringify(afterGestureRefresh.pressedNode?.rect) !== JSON.stringify(bPoint.button.rect)) {
      gestureFindings.push({
        check: 'B node remains connected, identical, and rect-stable through the LIST commit',
        expected: { nodeId: bPoint.button.historyNodeId, connected: true, rect: bPoint.button.rect },
        actual: {
          pressedNode: afterGestureRefresh.pressedNode,
          currentButton: afterGestureRefresh.currentButton,
        },
      });
    }
    if (afterGestureRelease.clickBubble !== 1) gestureFindings.push({
      check: 'one native bubbled click for B',
      expected: 1,
      actual: afterGestureRelease.clickBubble,
    });
    if (bRequestsAfterGesture - bRequestsBeforeGesture !== 1) gestureFindings.push({
      check: 'one History B HTTP request',
      expected: 1,
      actual: bRequestsAfterGesture - bRequestsBeforeGesture,
    });
    if (bPausedResponsesAfterGesture !== 1) gestureFindings.push({
      check: 'one paused History B response',
      expected: 1,
      actual: bPausedResponsesAfterGesture,
      observation: bFirstObservation.available ? 'available' : bFirstObservation.reason,
    });
    if (bFirst) {
      await continuePaused(bFirst, 'B completes before A');
      await visible(page, `Submission: ${historyB.submissionId}`);
    }
    await continuePaused(aFirst, 'late A after B');
    await settleReact();
    const afterAThenB = {
      expected: historyB.submissionId,
      displayed: await displayedSubmission(),
    };

    // Return to the draft that existed before the SSE gesture. History reads are
    // navigation only and must not touch this text.
    await click(page, button('Back'));
    await visible(page, 'Sealed feedback history');
    await clickRailTab(page, 'new');
    assert.equal(await evaluate(page, `${field('Describe the work')}.value`), localDraft);
    await clickRailTab(page, 'overview');
    await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
    await visible(page, 'Sealed feedback history');

    // Act 2: a late successful A must not open over the user's newer New work.
    await clickHistory(historyA);
    const aSecond = await waitPaused(historyA, 1);
    await clickRailTab(page, 'new');
    assert.equal(await evaluate(page, `${field('Describe the work')}.value`), localDraft);
    await continuePaused(aSecond, 'late A after New work');
    await settleReact();
    const afterNewIdea = {
      heading: await evaluate(page, `document.querySelector('h1')?.textContent
        .replace(/\\s+/g, ' ').trim() || null`),
      historySubmission: await displayedSubmission(),
    };
    if (afterNewIdea.historySubmission) {
      await click(page, button('Back'));
      await visible(page, 'New work');
    }
    const draftAfterLateSuccess = await evaluate(page, `${field('Describe the work')}.value`);

    // Act 3: a superseded transport error is equally stale and must not put an
    // Action unavailable banner over the user's current New work.
    await clickRailTab(page, 'overview');
    await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
    await visible(page, 'Sealed feedback history');
    const bPausedBeforeLateError = paused.get(historyB.submissionId)?.length ?? 0;
    await clickHistory(historyB);
    const bSecond = await waitPaused(historyB, bPausedBeforeLateError);
    await clickRailTab(page, 'new');
    await failPaused(bSecond, 'late B error after New work');
    await settleReact();
    const staleErrorText = 'The connection was interrupted. Delivery may be uncertain; nothing will be resent.';
    const afterLateError = await evaluate(page, `({
      heading: document.querySelector('h1')?.textContent.replace(/\\s+/g, ' ').trim() || null,
      actionUnavailable: document.body.innerText.includes('Action unavailable'),
      staleError: document.body.innerText.includes(${JSON.stringify(staleErrorText)}),
      draft: ${field('Describe the work')}?.value ?? null
    })`);
    await page.send('Fetch.disable');

    // A held list for the prior exact owner must neither appear under the
    // successor heading nor replace the successor's completed list.
    await clickRailTab(page, 'overview');
    await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
    await visible(page, 'Sealed feedback history');
    const pausedLists = [];
    page.on('Fetch.requestPaused', (event) => {
      const url = new URL(event.request.url);
      if (url.pathname === '/api/needs-you/review/history'
        && !url.searchParams.has('submissionId')) pausedLists.push(event);
    });
    await page.send('Fetch.enable', {
      patterns: [{
        urlPattern: '*review/history*',
        requestStage: 'Response',
      }],
    });
    fixture.provider.onEvent({ id: randomUUID(), type: 'session.idle', data: { aborted: false } });
    const priorList = await until(() => pausedLists.find((event) => {
      const url = new URL(event.request.url);
      return url.searchParams.get('ideaPath') === feature.ideaPath
        && url.searchParams.get('specPath') === feature.specPath;
    }), 'held prior-owner history LIST response');
    await clickRailTab(page, 'overview');
    await click(page, `document.querySelector('header [aria-label^="Find work"]')`);
    await click(page, button('Clear selection'));
    await click(page, `document.querySelector('[data-work-path="${successorFeature.ideaPath}"]')`);
    await visible(page, 'history successor');
    await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Design'))`);
    const successorList = await until(() => pausedLists.find((event) => {
      const url = new URL(event.request.url);
      return url.searchParams.get('ideaPath') === successorFeature.ideaPath
        && url.searchParams.get('specPath') === successorFeature.specPath;
    }), 'held successor history LIST response');
    const successorWhilePending = await evaluate(page, `({
      heading: document.querySelector('#dude-panel-context h1')?.textContent.replace(/\\s+/g, ' ').trim() || null,
      successor: document.body.innerText.includes(${JSON.stringify(successorHistory.submissionId)}),
      priorA: document.body.innerText.includes(${JSON.stringify(historyA.submissionId)}),
      priorB: document.body.innerText.includes(${JSON.stringify(historyB.submissionId)})
    })`);
    await continuePaused(successorList, 'successor history LIST completes before prior owner');
    await visible(page, successorHistory.submissionId);
    const successorBeforeLateList = await evaluate(page, `({
      heading: document.querySelector('#dude-panel-context h1')?.textContent.replace(/\\s+/g, ' ').trim() || null,
      successor: document.body.innerText.includes(${JSON.stringify(successorHistory.submissionId)}),
      priorA: document.body.innerText.includes(${JSON.stringify(historyA.submissionId)}),
      priorB: document.body.innerText.includes(${JSON.stringify(historyB.submissionId)})
    })`);
    await continuePaused(priorList, 'late prior-owner history LIST');
    await settleReact();
    const successorAfterLateList = await evaluate(page, `({
      heading: document.querySelector('#dude-panel-context h1')?.textContent.replace(/\\s+/g, ' ').trim() || null,
      successor: document.body.innerText.includes(${JSON.stringify(successorHistory.submissionId)}),
      priorA: document.body.innerText.includes(${JSON.stringify(historyA.submissionId)}),
      priorB: document.body.innerText.includes(${JSON.stringify(historyB.submissionId)})
    })`);
    await page.send('Fetch.disable');

    const findings = [];
    if (afterAThenB.displayed !== historyB.submissionId) findings.push({
      ordering: 'A held, B selected and completed, then A completed',
      expected: historyB.submissionId,
      actual: afterAThenB.displayed,
    });
    if (afterNewIdea.heading !== 'New work' || afterNewIdea.historySubmission !== null) findings.push({
      ordering: 'A held, New work selected, then A completed',
      expected: { heading: 'New work', historySubmission: null },
      actual: afterNewIdea,
    });
    if (afterLateError.heading !== 'New work' || afterLateError.actionUnavailable || afterLateError.staleError) {
      findings.push({
        ordering: 'B held, New work selected, then B failed',
        expected: { heading: 'New work', actionUnavailable: false, staleError: false },
        actual: afterLateError,
      });
    }
    if (draftAfterLateSuccess !== localDraft || afterLateError.draft !== localDraft) findings.push({
      ordering: 'local draft retention',
      expected: localDraft,
      actual: {
        afterLateSuccess: draftAfterLateSuccess,
        afterLateError: afterLateError.draft,
      },
    });
    if (successorWhilePending.heading !== '722 history successor' || successorWhilePending.successor
      || successorWhilePending.priorA || successorWhilePending.priorB) {
      findings.push({
        ordering: 'successor LIST pending while prior-owner LIST was held',
        expected: {
          heading: '722 history successor',
          successor: false,
          priorA: false,
          priorB: false,
        },
        actual: successorWhilePending,
      });
    }
    for (const [ordering, actual] of [
      ['successor LIST completed while prior-owner LIST was held', successorBeforeLateList],
      ['prior-owner LIST completed after successor LIST', successorAfterLateList],
    ]) {
      if (actual.heading !== '722 history successor' || !actual.successor || actual.priorA || actual.priorB) {
        findings.push({
          ordering,
          expected: {
            heading: '722 history successor',
            successor: true,
            priorA: false,
            priorB: false,
          },
          actual,
        });
      }
    }
    const metrics = {
      test: 'T011 review regression: latest history navigation wins over superseded reads and errors',
      browser: browserState.version.Browser,
      validatedRecords: validatedList.items,
      afterAThenB,
      afterNewIdea,
      draftAfterLateSuccess,
      afterLateError,
      nativePressRefreshRelease: {
        point: { x: bPoint.x, y: bPoint.y },
        beforePress: bPoint.button,
        afterPress,
        afterRefresh: afterGestureRefresh,
        afterRelease: afterGestureRelease,
        bHttpRequests: bRequestsAfterGesture - bRequestsBeforeGesture,
        bPausedResponses: bPausedResponsesAfterGesture,
        findings: gestureFindings,
      },
      exactContextListRace: {
        whileSuccessorPending: successorWhilePending,
        beforeLatePriorList: successorBeforeLateList,
        afterLatePriorList: successorAfterLateList,
      },
      findings,
      interceptionErrors,
      network,
    };
    writeEvidenceJson(output, 'history-navigation-race.network', network);
    writeEvidenceJson(output, 'history-navigation-race.metrics', metrics);
    await saveRegressionProof(page, output, 'history-navigation-race', metrics);
    output.results.push({
      case: 'review-regression-history-navigation-race',
      browser: browserState.version.Browser,
      afterAThenB,
      afterNewIdea,
      afterLateError,
      gestureFindings,
      localDraftRetained: draftAfterLateSuccess === localDraft && afterLateError.draft === localDraft,
      findings,
      networkRequests: network.filter(({ phase }) => phase === 'requested').length,
    });

    // Assert
    assert.deepEqual(runtimeErrors, []);
    assert.equal(draftAfterLateSuccess, localDraft);
    assert.equal(afterLateError.draft, localDraft);
    assert.deepEqual(gestureFindings, [],
      'History B must remain the same connected target through a real SSE LIST commit and complete one native click/request');
    assert.deepEqual(findings, [],
      'late history success/error responses must not replace or annotate a newer explicit navigation choice');
  } catch (error) {
    diagnosticFailure = {
      name: error.name,
      message: error.message,
      stack: error.stack,
    };
    throw error;
  } finally {
    let diagnosticRetentionError = null;
    const dom = browserState
      ? await boundedObservation('final history DOM observation', () => evaluate(
        browserState.page,
        `window.__t011HistoryDiagnostic?.read() ?? null`,
      ))
      : { available: false, reason: 'final history DOM observation: browser was not started' };
    const historyRequests = network.filter(({ phase, url }) => {
      if (phase !== 'requested' || typeof url !== 'string' || url.startsWith('data:')) return false;
      try { return new URL(url).pathname === '/api/needs-you/review/history'; }
      catch { return false; }
    });
    const historyHttpCounts = Object.fromEntries(diagnosticRecords.map((record) => [
      record.submissionId,
      historyRequests.filter(({ url }) => {
        try { return new URL(url).searchParams.get('submissionId') === record.submissionId; }
        catch { return false; }
      }).length,
    ]));
    const listHttpCount = historyRequests.filter(({ url }) => {
      try { return !new URL(url).searchParams.has('submissionId'); }
      catch { return false; }
    }).length;
    const transportCounts = (pathname) => network.filter(({ phase, url }) => {
      if (phase !== 'requested' || typeof url !== 'string' || url.startsWith('data:')) return false;
      try { return new URL(url).pathname === pathname; }
      catch { return false; }
    }).length;
    const diagnostic = {
      test: 'T011 review regression: latest history navigation wins over superseded reads and errors',
      status: diagnosticFailure ? 'failed' : 'completed',
      failure: diagnosticFailure,
      browser: browserState?.version.Browser ?? null,
      driverEvents,
      interactionCounts: {
        driverClickCalls: Object.fromEntries(diagnosticRecords.map((record) => [
          record.submissionId,
          driverEvents.filter((event) => (
            event.phase === 'click-started' && event.submissionId === record.submissionId
          )).length,
        ])),
        historyHttpRequests: historyHttpCounts,
        historyListHttpRequests: listHttpCount,
        workspaceRefreshHttpRequests: transportCounts('/api/refresh'),
        workIndexHttpRequests: transportCounts('/api/work-index'),
      },
      pausedResponseCounts: Object.fromEntries(diagnosticRecords.map((record) => [
        record.submissionId,
        paused.get(record.submissionId)?.length ?? 0,
      ])),
      terminal: [...terminal].map(([requestId, value]) => ({ requestId, ...value })),
      interceptionErrors,
      transportEvents: network,
      droppedTransportEvents,
      dom,
    };
    try {
      writeEvidenceJson(output, 'history-navigation-race.network', network);
      writeEvidenceJson(output, 'history-navigation-race.diagnostic', diagnostic);
      if (diagnosticFailure) {
        output.results.push({
          case: 'review-regression-history-navigation-race-diagnostic',
          status: 'failed',
          failure: diagnosticFailure.message,
          interactionCounts: diagnostic.interactionCounts,
          pausedResponseCounts: diagnostic.pausedResponseCounts,
        });
      }
    } catch (error) {
      diagnosticRetentionError = error;
      context.diagnostic(`T011 history diagnostic retention failed: ${error.message}`);
    }
    const cleanup = [];
    const cleanupStep = async (name, run, timeout = 10_000) => {
      const step = { name, startedAtMs: Date.now() - diagnosticStartedAt, status: 'running' };
      cleanup.push(step);
      const retain = () => writeEvidenceJson(output, 'history-navigation-race.cleanup', {
        bodyStatus: diagnostic.status, cleanup,
        serverListening: fixture?.instance.server.listening ?? null,
        activeResources: process.getActiveResourcesInfo(),
        nonterminal: network.filter(entry => entry.phase === 'requested' && !terminal.has(entry.requestId)),
      });
      retain();
      console.log(`T011 history cleanup: ${name} started`);
      let timer;
      try {
        await Promise.race([
          Promise.resolve().then(run),
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error(`Owned history cleanup deadline: ${name}`)), timeout);
          }),
        ]);
        step.status = 'completed';
      } catch (error) {
        step.status = 'failed';
        step.error = error.message;
        throw error;
      } finally {
        clearTimeout(timer);
        step.finishedAtMs = Date.now() - diagnosticStartedAt;
        retain();
        console.log(`T011 history cleanup: ${name} ${step.status}`);
      }
    };
    let closing;
    await runCleanupSteps(
      () => cleanupStep('provider disposal', () => fixture?.provider.dispose()),
      () => cleanupStep('server close requested before browser', () => {
        closing = fixture ? closeInstance(fixture.instanceId) : Promise.resolve();
        // Intercepted requests can hold the server open. Close the owned
        // client before awaiting drainage, while retaining the close failure.
        void closing.catch(() => undefined);
      }, 5_000),
      () => cleanupStep('browser close', () => browserState && cleanupBrowserDriver(browserState)),
      () => cleanupStep('server drained after browser', () => closing, 5_000),
      () => cleanupStep('fixture root removal', () => {
        if (fixture?.root) fs.rmSync(fixture.root, { recursive: true, force: true });
      }),
      () => cleanupStep('owned board children', () => board.close()),
    );
    writeEvidenceJson(output, 'history-cleanup', {
      phase:'complete',
      browserPid:browserState?.browser.pid ?? null,
      profile:browserState?.profile ?? null,
      browserAlive:browserState?.browser.pid ? browserPidAlive(browserState.browser.pid) : false,
      profileExists:browserState ? fs.existsSync(browserState.profile) : false,
      fixtureRootExists:fixture ? fs.existsSync(fixture.root) : false,
      serverListening:fixture?.instance.server.listening ?? false,
    });
    if (!diagnosticFailure && diagnosticRetentionError) throw diagnosticRetentionError;
  }
});

test('T012 review regression: the selected-element context summary collapses source whitespace while its stored text stays literal', {
  timeout: 180_000,
  concurrency: false,
}, async (context) => {
  if (!browserReady(context)) return;
  const output = evidence(context, 't012-context-whitespace');
  const board = installEmptyBoard();
  let browserState;
  let fixture;
  let publication;
  const runtimeErrors = [];
  const observations = {
    convention: 'Browsers render body copy with collapsed whitespace; only code, transcript, and user-authored surfaces keep literal newlines. '
      + 'The captured-context summary names the element in the row of its mark, so it follows that convention while the stored annotation text stays literal.',
    reproduced: 'The reported panel painted a 445-byte header of 46 lines, 37 of them blank, as a 920px-tall paragraph at a 20px line height.',
    cases: [],
    saved: null,
    sealed: null,
    runtimeErrors,
  };
  context.after(() => writeEvidenceJson(output, 'context-whitespace.metrics', observations));
  try {
    // Arrange: a fixture whose header carries the same kind of source
    // whitespace the reported mock carried — blank-line runs and indentation
    // between its children — beside an ordinary single-line paragraph that has
    // none, so the collapse can be shown to change only the first one.
    const headerLines = [
      '    <span class="brand">Dude Canvas workspace</span>',
      ...Array(11).fill(''),
      '    <span class="crumb">Ideas and features, newest capture first</span>',
      ...Array(8).fill(''),
      '    <span class="crumb">062 Canvas workspace integration</span>',
      ...Array(9).fill(''),
      '    <button type="button" id="shell-review">Review this design</button>',
      ...Array(9).fill(''),
      '    <button type="button" id="shell-send">Send annotations to the design owner</button>',
    ];
    const headerText = `\n${headerLines.map((line) => line.replace(/<[^>]+>/g, '')).join('\n')}\n`;
    const headerCollapsed = headerText.replace(/\s+/gu, ' ').trim();
    const viewHeadText = 'Ideas and features, newest capture first. Number shows capture order only.';
    const userComment = 'After placing  a comment marker, this context box was unreadable.';
    const headerStats = {
      bytes: Buffer.byteLength(headerText),
      lineCount: headerText.split('\n').length,
      blankLineCount: headerText.split('\n').filter((line) => line.trim() === '').length,
      maxBlankRun: headerText.split('\n').reduce((state, line) => {
        const run = line.trim() === '' ? state.run + 1 : 0;
        return { run, max: Math.max(state.max, run) };
      }, { run: 0, max: 0 }).max,
      collapsedLength: headerCollapsed.length,
    };
    assert.ok(headerStats.blankLineCount >= 30 && headerStats.maxBlankRun >= 8,
      `the fixture must reproduce the reported blank-line shape: ${JSON.stringify(headerStats)}`);
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t012-context-whitespace-'));
    const feature = createIdea(root, 907, 'context-whitespace-regression', 'defined');
    assert.ok(feature.specPath);
    const artifactPath = `${path.posix.dirname(feature.specPath)}/design/mock.html`;
    write(root, artifactPath, [
      '<!doctype html><html lang="en"><head><meta charset="utf-8">',
      '<meta name="viewport" content="width=device-width">',
      '<title>T012 context whitespace fixture</title><style>',
      'html,body{margin:0;font:16px/1.5 system-ui;background:#fff;color:#242424}',
      '#shell-bar{display:flex;gap:16px;align-items:center;padding:16px;border-bottom:2px solid #0f6cbd}',
      'main{padding:32px;min-height:700px;box-sizing:border-box}',
      '#view-head{margin:24px 0 0;max-width:640px}',
      'button{font:inherit;min-height:32px}',
      '</style></head><body>',
      '<header id="shell-bar" aria-label="Shell bar">',
      ...headerLines,
      '</header>',
      '<main><h1 id="heading">Workspace integration</h1>',
      `<p id="view-head">${viewHeadText}</p>`,
      '</main></body></html>',
    ].join('\n'));
    write(root, feature.specPath, [
      '---',
      `preview_path: ${artifactPath}`,
      '---',
      '',
      '# Context whitespace fixture',
      '',
    ].join('\n'));
    const preview = {
      artifact: {
        path: artifactPath,
        revision: hash(fs.readFileSync(path.join(root, ...artifactPath.split('/')))),
      },
      assets: [],
    };
    fixture = await createFixture(root);
    const scope = { kind: 'feature', ideaPath: feature.ideaPath, specPath: feature.specPath };
    const request = requestFor(fixture, 'preview', preview, scope);
    request.prompt = 'Comment on the captured elements of this mock.';
    publication = await publish(fixture, request);
    browserState = await startBrowser(1, true);
    const { page } = browserState;
    page.on('Runtime.exceptionThrown', (event) => runtimeErrors.push(event));

    // The reported panel ran at this exact window and display scale.
    await viewport(page, 1499, 'light', 1219, 1);
    await page.send('Page.navigate', { url: fixture.instance.url });
    await visible(page, 'Connected');
    await click(page, `document.querySelector('[data-work-path="${feature.ideaPath}"]')`);
    await openFeatureReview(page);
    await pauseReview(page);

    const workingFile = () => {
      const reviews = path.join(root, ...path.posix.dirname(feature.specPath).split('/'), 'reviews');
      if (!fs.existsSync(reviews)) return null;
      const submission = fs.readdirSync(reviews).sort()
        .find((name) => fs.existsSync(path.join(reviews, name, 'working.json')));
      return submission ? path.join(reviews, submission, 'working.json') : null;
    };
    const workingState = () => {
      const file = workingFile();
      return file ? JSON.parse(fs.readFileSync(file, 'utf8')).state : null;
    };
    const commentsOpen = () => evaluate(page, `Boolean(document.querySelector(
      '[aria-label="Close comments"]'
    )?.getClientRects().length)`);

    /** @param {string} option @param {string} selector @param {number} expected */
    const addCommentFor = async (option, selector, expected) => {
      await openReviewDetails(page);
      await until(() => evaluate(page, `Boolean(${field('Choose an element')})`), 'disclosed element chooser');
      await choose(page, 'Choose an element', option);
      await click(page, button('Add comment'));
      await until(() => commentsOpen(), `Comments open for ${option}`);
      return structuredClone(await until(() => {
        const state = workingState();
        const marks = state?.snapshots[0]?.annotations;
        return marks?.length === expected && marks.at(-1)?.element?.selector === selector ? state : null;
      }, `saved annotation for ${option}`, 60_000));
    };
    const closeComments = async (label) => {
      await click(page, `document.querySelector('[aria-label="Close comments"]')`);
      await until(async () => !await commentsOpen(), `Comments closed after ${label}`);
    };

    /**
     * Measure how a row names its target, beside a test-owned control at the
     * same width that shows the literal text under the `pre-wrap` rule of code.
     * The control lives and dies inside this measurement.
     * @param {string} raw
     */
    const measureContext = (raw) => evaluate(page, `(() => {
      const raw=${JSON.stringify(raw)}, name=raw.replace(/\\s+/g,' ').trim().slice(0,60);
      const summary=[...document.querySelectorAll('.dude-review-drawer [data-annotation-id] .dude-code')]
        .find(node=>node.textContent.endsWith(' · '+name)&&node.getClientRects().length);
      if(!summary) return null;
      const style=getComputedStyle(summary), rect=summary.getBoundingClientRect(), row=summary.closest('button').getBoundingClientRect();
      const control=summary.cloneNode(true);
      control.textContent=raw;
      control.style.cssText='position:absolute;left:-20000px;top:0;visibility:hidden;width:'+rect.width+'px';
      summary.parentElement.append(control);
      const preWrap=control.getBoundingClientRect().height;
      control.remove();
      return {name, text:summary.textContent, lineHeight:parseFloat(style.lineHeight)||parseFloat(style.fontSize)*1.5, overflowWrap:style.overflowWrap,
        width:rect.width, height:rect.height, insideRow:rect.left>=row.left-1&&rect.right<=row.right+1, preWrap,
        commentsOpen:Boolean(document.querySelector('[aria-label="Close comments"]')?.getClientRects().length)};
    })()`);

    /**
     * @param {any} metrics @param {string} label
     * @param {{maxLines:number, collapsesWhitespace:boolean}} expected
     */
    const assertContext = (metrics, label, expected) => {
      assert.ok(metrics, `${label}: the row names its target`);
      assert.doesNotMatch(metrics.text, /[\n\t]| {2}/, `${label}: source whitespace is collapsed for display`);
      assert.equal(metrics.overflowWrap, 'anywhere', `${label}: long unbroken strings still break`);
      assert.equal(metrics.insideRow, true, `${label}: the name stays inside its row: ${JSON.stringify(metrics)}`);
      assert.ok(metrics.height <= metrics.lineHeight * expected.maxLines,
        `${label}: the name is ${metrics.height}px, over ${expected.maxLines} lines of ${metrics.lineHeight}px`);
      if (expected.collapsesWhitespace) assert.ok(metrics.preWrap >= metrics.height * 5,
        `${label}: the reported empty height is reproduced by the literal control: ${JSON.stringify(metrics)}`);
    };

    // Act: the first selection this review ever had is the whitespace-heavy
    // element, which is how the incident was reported.
    const first = await addCommentFor('Shell bar', '#shell-bar', 1);
    const headerId = first.snapshots[0].annotations[0].id;
    assert.equal(first.snapshots[0].annotations[0].element.text, headerText,
      'the inspector still captures the literal element text');
    const firstMetrics = await measureContext(headerText);
    assertContext(firstMetrics, 'first selection at 1499x1219', { maxLines: 3, collapsesWhitespace: true });
    await fill(page, field('Comment (optional)'), userComment);
    await until(() => workingState()?.snapshots[0].annotations[0].comment === userComment, 'literal comment kept');
    await closeComments('first selection');

    // A later selection of ordinary single-line text is unchanged.
    const second = await addCommentFor(viewHeadText, '#view-head', 2);
    assert.equal(second.snapshots[0].annotations[1].element.text, viewHeadText,
      'the single-line control carries its own captured text');
    const viewHeadMetrics = await measureContext(viewHeadText);
    assertContext(viewHeadMetrics, 'single-line element', { maxLines: 3, collapsesWhitespace: false });
    // The first mark is not edited now, so its row shows the comment exactly as it was typed.
    assert.deepEqual(await evaluate(page, `(() => {
      const comment=document.querySelector('[data-annotation-id="${headerId}"] .dude-prose');
      return {text:comment.textContent, whiteSpace:getComputedStyle(comment).whiteSpace};
    })()`), { text: userComment, whiteSpace: 'pre-wrap' }, 'reviewer comments keep their own spaces and line breaks');
    await closeComments('single-line element');

    // The same whitespace-heavy element, selected later from the list.
    await click(page, `[...document.querySelectorAll('button')]
      .find(node => /^Comments \\(\\d+\\)$/.test(node.innerText.trim()) && node.getClientRects().length)`);
    await until(() => commentsOpen(), 'Comments reopened for a later selection');
    await click(page, `document.querySelector('[data-annotation-id="${headerId}"] button')`);
    await until(() => evaluate(page, `document.querySelector(
      '[data-annotation-id="${headerId}"] button'
    )?.getAttribute('aria-current') === 'true'`), 'the earlier annotation is selected again');
    const laterMetrics = await measureContext(headerText);
    assertContext(laterMetrics, 'later selection at 1499x1219', { maxLines: 3, collapsesWhitespace: true });
    const wideScreenshot = Buffer.from((await page.send('Page.captureScreenshot', {
      format: 'png', captureBeyondViewport: false,
    })).data, 'base64');
    fs.writeFileSync(path.join(output.directory, 'context-summary-1499.png'), wideScreenshot);

    // Narrow width keeps the summary collapsed, wrapped, and reachable.
    await viewport(page, 420, 'light', 1219, 1);
    await until(() => commentsOpen(), 'Comments stay open at a narrow width');
    const narrowMetrics = await measureContext(headerText);
    assertContext(narrowMetrics, 'later selection at 420 wide', { maxLines: 4, collapsesWhitespace: true });
    assert.equal(narrowMetrics.commentsOpen, true, 'the panel is still usable at a narrow width');
    const narrowScreenshot = Buffer.from((await page.send('Page.captureScreenshot', {
      format: 'png', captureBeyondViewport: false,
    })).data, 'base64');
    fs.writeFileSync(path.join(output.directory, 'context-summary-420.png'), narrowScreenshot);

    // Assert: nothing the reviewer or the inspector stored was normalized.
    const savedBytes = fs.readFileSync(/** @type {string} */ (workingFile()));
    const [saved] = JSON.parse(savedBytes.toString('utf8')).state.snapshots;
    assert.equal(saved.annotations.length, 2);
    assert.equal(saved.annotations[0].element.text, headerText);
    assert.equal(saved.annotations[1].element.text, viewHeadText);
    assert.equal(saved.annotations[0].comment, userComment);
    assert.ok(savedBytes.includes(Buffer.from(JSON.stringify(headerText).slice(1, -1), 'utf8')),
      'the persisted markup carries the captured text verbatim');

    observations.saved = {
      headerTextSha256: sha256(headerText),
      savedHeaderTextSha256: sha256(saved.annotations[0].element.text),
      comment: saved.annotations[0].comment,
      workingBytes: savedBytes.length,
    };

    // The display-only rule must not normalize the state when the ordinary
    // production flow seals it. Return to the original wide shell, wait for
    // the current working bytes to settle, then send through the same UI and
    // provider path used by the main Review acceptance.
    await closeComments('the narrow context check');
    await viewport(page, 1499, 'light', 1219, 1);
    await until(() => evaluate(page, `Boolean(${button('Save markup')}
      ?.matches('[aria-disabled="true"]'))`), 'context markup saved before sealing', 60_000);
    const workingPath = /** @type {string} */ (workingFile());
    const sealBaseline = fs.readFileSync(workingPath);
    const artifactBeforeSeal = fs.readFileSync(path.join(root, ...artifactPath.split('/')));
    await sendAnnotations(page);
    await evaluate(page, `(${button('Send annotations')})?.click()`);
    const toolResult = await publication.result;
    const delivered = JSON.parse(toolResult.textResultForLlm);
    const reviewDirectory = path.dirname(workingPath);
    const reportBytes = fs.readFileSync(path.join(reviewDirectory, 'report.md'));
    const report = reportBytes.toString('utf8');
    const provenanceBytes = fs.readFileSync(path.join(reviewDirectory, 'provenance.json'));
    const provenance = JSON.parse(provenanceBytes.toString('utf8'));
    const imageBytes = fs.readFileSync(path.join(reviewDirectory, 'snapshot-01.png'));
    const sealedWorking = fs.readFileSync(workingPath);
    const [sealedState] = JSON.parse(sealedWorking.toString('utf8')).state.snapshots;
    const artifactAfterSeal = fs.readFileSync(path.join(root, ...artifactPath.split('/')));

    assert.deepEqual(fs.readdirSync(reviewDirectory).sort(), [
      'provenance.json',
      'report.md',
      'snapshot-01.png',
      'working.json',
    ]);
    assert.deepEqual(sealedWorking, sealBaseline,
      'sealing leaves the settled literal working state byte-identical');
    assert.deepEqual(artifactAfterSeal, artifactBeforeSeal,
      'sealing does not change the canonical source');
    assert.equal(hash(artifactAfterSeal), preview.artifact.revision,
      'the sealed report still answers to the original source revision');
    assert.equal(sealedState.annotations[0].element.text, headerText);
    assert.equal(sealedState.annotations[1].element.text, viewHeadText);
    assert.equal(sealedState.annotations[0].comment, userComment);
    assert.ok(report.includes(headerText),
      'the report retains the whitespace-heavy captured text literally');
    assert.ok(report.includes(viewHeadText),
      'the report retains the single-line captured text');
    assert.ok(report.includes(userComment),
      'the report retains the reviewer comment, including its double space');
    assert.deepEqual(
      provenance.snapshots[0].capture.selectors.map(({ annotationId, selector }) => ({
        annotationId,
        selector,
      })),
      [
        {annotationId:headerId,selector:'#shell-bar'},
        {annotationId:second.snapshots[0].annotations[1].id,selector:'#view-head'},
      ],
      'the seal keeps both original annotation IDs and selector anchors',
    );
    assert.equal(toolResult.resultType, 'success');
    assert.equal(toolResult.binaryResultsForLlm.length, 1);
    const deliveredImage = Buffer.isBuffer(toolResult.binaryResultsForLlm[0].data)
      ? toolResult.binaryResultsForLlm[0].data
      : typeof toolResult.binaryResultsForLlm[0].data === 'string'
        ? Buffer.from(toolResult.binaryResultsForLlm[0].data, 'base64')
        : Buffer.from(toolResult.binaryResultsForLlm[0].data);
    assert.equal(
      deliveredImage.equals(imageBytes),
      true,
      'the original waiter receives the exact sealed context image',
    );
    assert.equal(delivered.status, 'awaiting_acknowledgment');
    assert.equal(delivered.response.action, 'annotations');
    assert.equal(
      fixture.provider.read().requests.find(
        ({ requestHandle }) => requestHandle === publication.record.requestHandle,
      )?.phase,
      'awaiting_acknowledgment',
    );
    assert.deepEqual(runtimeErrors, []);
    observations.sealed = {
      files:fs.readdirSync(reviewDirectory).sort(),
      workingSha256:sha256(sealedWorking),
      reportSha256:sha256(reportBytes),
      imageSha256:sha256(imageBytes),
      provenanceSha256:sha256(provenanceBytes),
      sourceRevision:hash(artifactAfterSeal),
      selectors:provenance.snapshots[0].capture.selectors.map(({ annotationId, selector }) => ({
        annotationId,
        selector,
      })),
      status:delivered.status,
    };
    observations.cases.push(
      { case: 'first selection at 1499x1219', stats: headerStats, metrics: firstMetrics },
      { case: 'single-line element', metrics: viewHeadMetrics },
      { case: 'later selection at 1499x1219', metrics: laterMetrics },
      { case: 'later selection at 420 wide', metrics: narrowMetrics },
    );
    output.results.push({
      case: 'T012 review regression: captured-context whitespace',
      pass: true,
      browser: browserState.version.Browser,
      appRevision: `sha256:${output.sources['src/extensions/dude/ui/assets/app.js']}`,
      contextHeight: { wide: firstMetrics.height, wideLiteralControl: firstMetrics.preWrap, narrow: narrowMetrics.height },
    });
  } finally {
    if (publication) {
      publication.controller.abort();
      await publication.result.catch(() => {});
    }
    if (browserState) await cleanupBrowserDriver(browserState);
    if (fixture) await fixture.close();
    await board.close();
  }
});

// ---------------------------------------------------------------------------
// 073 Add/import (T005) through the production provider, HTTP route, and
// bundle. The installed Dude owner is a stand-in: it publishes the literal
// permission and acknowledges the result over the real tool, and writes the
// files a verified result names. It never runs the importer, and no test
// contacts a network source.
// ---------------------------------------------------------------------------
const T005_PLAN = 'sha256:b05799084a5d41db45b11b92698e3a532d1df74099a539dc2311cc53e4f27337';
const T005_DIRECTORY_LINES = 'Nothing is executed.\nApply is all-or-nothing with rollback.\nReplaced files are overwritten.';
/** Illustrative permissions in the approved mock's own words; none was observed from a real import. */
const T005_SAMPLES = Object.freeze({
  focused: {
    source: 'C:\\Users\\you\\agent-kit\\skills\\review-checklist\\SKILL.md', operation: 'import:file',
    prompt: 'Import the skill review-checklist as dude-local-review-checklist?',
    targets: [
      { target: '.github/skills/dude-local-review-checklist/SKILL.md\nAnalyzed state: missing\nDecision: create', revision: 'missing' },
      { target: '.github/skills/dude-local-review-checklist/LICENSE\nAnalyzed state: missing\nDecision: create the reviewed MIT license sibling', revision: 'missing' },
    ],
    consequences: 'Creates both files with the default adaptations only: strips the model and compatibility frontmatter and names the skill dude-local-review-checklist.\nPreserves license: MIT in the new LICENSE file.\nUnresolved sibling references, not imported: scripts/check.sh, templates/report.md.\nFocused import is not transactional. If the second write fails, the first file stays written.',
    eligibility: 'Source: C:\\Users\\you\\agent-kit\\skills\\review-checklist\\SKILL.md\nLocal file that parses as a Dude skill named review-checklist.',
    confirmation: 'IMPORT SKILL dude-local-review-checklist',
  },
  clean: {
    source: 'https://github.com/example-org/agent-kit/tree/main/kit', operation: 'import:directory',
    prompt: 'Import 2 artifacts from the reviewed directory plan?',
    targets: [
      { target: 'agent dude-local-release-notes\nDestination: .github/agents/dude-local-release-notes.agent.md\n  and .github/agents/dude-local-release-notes.support/\n3 files: 3 new, 0 replaced', revision: T005_PLAN },
      { target: 'skill dude-local-review-checklist\nDestination: .github/skills/dude-local-review-checklist/\n3 files: 2 new, 1 replaced\nReplaced: SKILL.md', revision: T005_PLAN },
    ],
    consequences: `Clean: no static or advisory warnings.\n${T005_DIRECTORY_LINES}`,
    eligibility: 'Source: https://github.com/example-org/agent-kit/tree/main/kit\nResolved commit: bb413474e1ba9c3633aa7352d3b4572de6f15cce',
    confirmation: 'IMPORT DIRECTORY 2 ARTIFACTS',
  },
  warned: {
    source: 'C:\\Users\\you\\agent-kit\\ops', operation: 'import:directory',
    prompt: 'Import 3 artifacts from a directory with warnings?',
    targets: [
      { target: 'agent dude-local-deploy-review\nDestination: .github/agents/dude-local-deploy-review.agent.md\n  and .github/agents/dude-local-deploy-review.support/\n3 files: 3 new, 0 replaced', revision: 'sha256:e5e56600754924295821559884f67a16e5afbe435a604335f46a019edc5da9be' },
      { target: 'skill dude-local-incident-notes\nDestination: .github/skills/dude-local-incident-notes/\n2 files: 2 new, 0 replaced', revision: 'sha256:e5e56600754924295821559884f67a16e5afbe435a604335f46a019edc5da9be' },
      { target: 'skill dude-local-log-triage\nDestination: .github/skills/dude-local-log-triage/\n3 files: 1 new, 2 replaced\nReplaced: SKILL.md, scripts/collect.sh', revision: 'sha256:e5e56600754924295821559884f67a16e5afbe435a604335f46a019edc5da9be' },
    ],
    consequences: `Warned: 5 flagged files and 1 unreviewed or unbatched file.\ndeploy-review/deploy-review.agent.md: static network-exfiltration, advisory prompt-injection-authority-override\ndeploy-review/support/rollback.md: static privilege-boundary-bypass\nincident-notes/SKILL.md: static credential-data-access, advisory persistence-automatic-activation\nincident-notes/templates/postmortem.md: static obfuscation-evasion\nlog-triage/scripts/collect.sh: static dynamic-unsafe-execution, static destructive-action, advisory destructive-action\nUnreviewed or unbatched files: 1\n${T005_DIRECTORY_LINES}`,
    eligibility: 'Source: C:\\Users\\you\\agent-kit\\ops\nLocal directory.',
    confirmation: 'IMPORT WITH WARNINGS 3 ARTIFACTS',
  },
});
const T005_NO_WRITES = Object.freeze({ written: [], uncertain: [] });
const T005_RESULTS = Object.freeze({
  declined: { outcome: 'declined', mutation: 'none', ...T005_NO_WRITES, note: 'You declined this import. Nothing was applied.' },
  blocked: { outcome: 'failed', mutation: 'none', ...T005_NO_WRITES,
    note: 'The directory is Blocked, so Dude asked for no permission. legacy-sync/SKILL.md sets model, which needs focused adaptation. Use focused import in chat or prepare a clean source.' },
  capacity: { outcome: 'unavailable', mutation: 'none', ...T005_NO_WRITES,
    note: 'This directory contains 13 agents or skills. A Canvas permission can show at most 12, so Dude asked for no permission and changed nothing. Continue in chat.' },
  stale: { outcome: 'stale', mutation: 'none', ...T005_NO_WRITES,
    note: 'The destination changed after the preview, so its reviewed state no longer matches. Nothing was written. Request the import again for a fresh preview and permission.' },
  restored: { outcome: 'failed', mutation: 'restored', ...T005_NO_WRITES,
    note: 'apply-directory could not write .github/agents/dude-local-release-notes.support/templates/changelog.md and rolled back. Dude verified that SKILL.md has its previous contents.' },
  partial: { outcome: 'failed', mutation: 'applied', written: ['.github/skills/dude-local-handmade/SKILL.md'], uncertain: [],
    note: 'Wrote SKILL.md, then writing LICENSE failed (access denied). The skill is incomplete. dude-lint was not run.' },
  uncertain: { outcome: 'uncertain', mutation: 'uncertain', written: [],
    uncertain: ['.github/skills/dude-local-handmade/SKILL.md', '.dude/state/import-transactions/c86a70f0-b0a9-4cae-921a-8d2295d05be5'],
    note: 'apply-directory reported recovery-failed: after a write failure it could not verify the rollback. Check the uncertain paths before another import.' },
});
const T005_TITLES = Object.freeze({
  waiting_owner: 'Waiting for owner result', applied: 'Applied', declined: 'Declined', failed: 'Failed', unavailable: 'Unavailable',
  stale: 'Stale request or result', uncertain: 'Uncertain',
});
const T005_CHANGES = Object.freeze({
  none: 'No change. Dude reports that no files changed.',
  applied: 'Applied. The files below were written and then verified.',
  partial: 'Partial change. Dude wrote the files below before the import failed. The import is incomplete.',
  restored: 'Restored. Dude verified that changed files were restored after a caught failure. This is not a crash-recovery guarantee.',
  uncertain: 'Uncertain. Dude could not establish the resulting files or their restoration.',
});
const T005_CAVEAT = 'New agents or skills may not be available until you start a new session.';
/** The approved verification sizes: four viewports and the plan's 200% reflow (half the CSS viewport at device scale 2). */
const T005_VIEWPORTS = Object.freeze([
  { name: '1440x900', width: 1440, height: 900, scale: 1 }, { name: '768x900', width: 768, height: 900, scale: 1 },
  { name: '360x900', width: 360, height: 900, scale: 1 }, { name: '180x450', width: 180, height: 450, scale: 1 },
  { name: '1440x900-reflow200', width: 720, height: 450, scale: 2 }, { name: '768x900-reflow200', width: 384, height: 450, scale: 2 },
  { name: '360x900-reflow200', width: 180, height: 450, scale: 2 },
]);

/** The installed Dude owner's stand-in over this fixture's real provider and tool. */
function importOwner(fixture) {
  const handler = body => fixture.provider.tool.handler(body, { sessionId: fixture.session.sessionId, toolName: 'dude_needs_you',
    toolCallId: randomUUID(), signal: new AbortController().signal });
  const owner = {
    latest: () => fixture.provider.read().importRequests.at(-1),
    idle: () => fixture.provider.onEvent({ id: randomUUID(), type: 'session.idle', data: { aborted: false } }),
    /** The literal permission for this exact receipt, as dude-bundle-import publishes it. */
    async permit(sample, record = owner.latest()) {
      const request = {
        owner: 'dude', requestRef: `import:${record.importReceipt}`, revision: randomUUID(), class: 'permission', scope: { kind: 'session' },
        source: { kind: 'session', revision: record.receipt.providerGeneration }, prompt: sample.prompt,
        whyHuman: 'Importing writes project files. Dude needs your literal permission for these exact targets.',
        unblocks: 'Dude can apply this reviewed import and report the verified result in Settings > Packs > Add/import.', blocking: true,
        fields: { operation: sample.operation, targets: sample.targets, consequences: sample.consequences,
          eligibility: sample.eligibility, confirmation: sample.confirmation },
      };
      const result = handler({ op: 'request', request });
      const published = await until(() => fixture.provider.read().requests.find(item => item.request.requestRef === request.requestRef
        && item.phase === 'pending'), 'the import permission is published');
      return { request, record: published, result };
    },
    /** The ordinary acknowledgment of the human response: a permission receipt, never a result. */
    async acknowledgePermission(permission, outcome) {
      const live = fixture.provider.read().requests.find(item => item.requestHandle === permission.record.requestHandle);
      const result = await handler({ op: 'acknowledge', acknowledgment: {
        receiptId: live.receipt.receiptId, owner: live.receipt.owner, requestRef: live.receipt.requestRef, scope: live.receipt.scope,
        previousRevision: live.receipt.previousRevision, recognizes: live.receipt.recognizes, outcome,
        note: `Owner ${outcome} this exact response after rereading.`, source: permission.request.source } });
      assert.equal(result.resultType, 'success', result.textResultForLlm);
    },
    /** The owner's import_result. Written paths exist first, as a verified result requires. */
    async result(result, record = owner.latest()) {
      for (const file of result.written ?? []) write(fixture.root, file, `---\nname: ${path.basename(file)}\ndescription: "Imported ${file}."\n---\nImported.\n`);
      const accepted = await handler({ op: 'acknowledge', acknowledgment: {
        recognizes: 'import_result', receiptId: record.importReceipt, owner: 'dude', importSource: record.importSource,
        workspaceId: record.receipt.workspaceId, sessionId: record.receipt.sessionId, providerGeneration: record.receipt.providerGeneration,
        ...result } });
      assert.equal(accepted.resultType, 'success', accepted.textResultForLlm);
    },
  };
  return owner;
}

/** Observation and control of Add/import over the t011 page helpers. @param {Cdp} page */
function importUi(page) {
  const q = expression => evaluate(page, expression);
  const ui = {
    q,
    /** The Packs views are tabs, or the labeled View Dropdown at 300px of width or less. @param {'installed'|'import'} value */
    async sub(value) {
      if (await q(`document.querySelector('[data-pack-context="installed"]').getClientRects().length > 0`)) {
        await click(page, `document.querySelector('[data-pack-context="${value}"]')`);
      } else {
        await click(page, `document.querySelector('[data-pack-view] [role="combobox"]')`);
        await click(page, `[...document.querySelectorAll('[role="option"]')].find(node => node.textContent.trim().startsWith(${JSON.stringify(value === 'import' ? 'Add/import' : 'Installed')}))`);
      }
      await until(() => q(`Boolean(document.querySelector(${JSON.stringify(value === 'import' ? '[data-import-panel]:not([hidden])' : '[data-pack-row]')}))`), `${value} is shown`);
    },
    async open() {
      await clickRailTab(page, 'packs');
      await until(() => q(`document.querySelector('[aria-label="Reload packs"]')?.getAttribute('aria-busy') === 'false'
        && Boolean(document.querySelector('[data-settings]'))`), 'current Settings read');
      await ui.sub('import');
      await settleFocusPaint(page);
    },
    async type(text) {
      await fill(page, `document.querySelector('[data-import-source]')`, text);
    },
    status: () => q(`(() => {
      const bar = document.querySelector('[data-import-status]'), show = document.querySelector('[data-import-show-button]');
      const sheet = Object.fromEntries([...document.querySelectorAll('[data-import-request-status] dl > div')].map(row =>
        [row.querySelector('dt').textContent, row.querySelector('dd').innerText.replace(/\\s+/g, ' ').trim()]));
      const paths = Object.fromEntries([...document.querySelectorAll('[data-import-request-status] dl > div')]
        .filter(row => /^(Written files|Uncertain paths)/.test(row.querySelector('dt').textContent))
        .map(row => [row.querySelector('dt').textContent, [...row.querySelectorAll('li code')].map(code => code.textContent)]));
      return { phase: bar?.getAttribute('data-import-phase') ?? null, title: bar?.querySelector('[data-dude-notice-title]')?.textContent ?? null,
        text: bar?.querySelector('[role="status"]')?.innerText.replace(/\\s+/g, ' ').trim() ?? null, focused: Boolean(bar) && document.activeElement === bar,
        sheet, paths, permission: document.querySelector('[data-import-permission]')?.getAttribute('data-import-permission') ?? null,
        request: { disabled: document.querySelector('[data-import-request]').disabled, note: document.querySelector('[data-import-note]').textContent },
        show: show ? { disabled: show.disabled, note: document.querySelector('[data-import-show-note]')?.textContent } : null,
        source: document.querySelector('[data-import-source]')?.value ?? null };
    })()`),
    phase: (name, label = `import phase ${name}`) => until(() => q(`document.querySelector('[data-import-status]')?.getAttribute('data-import-phase') === ${JSON.stringify(name)}`), label),
    list: () => q(`({ context: document.querySelector('[data-pack-context][aria-selected="true"]')?.getAttribute('data-pack-context'),
      filter: document.querySelector('[data-pack-toolbar] [role="combobox"]')?.textContent.trim(), page: document.querySelector('[data-pack-page]')?.textContent,
      selected: [...document.querySelectorAll('[data-pack-row][aria-selected="true"]')].map(node => node.getAttribute('data-pack-row')),
      detail: document.querySelector('[data-pack-detail]')?.getAttribute('data-pack-detail') || null, open: Boolean(document.querySelector('[data-pack-detail]')?.open),
      keys: [...document.querySelectorAll('[data-pack-row]')].map(node => node.getAttribute('data-pack-row')) })`),
  };
  return ui;
}

/** One request through the permission and the owner's reading, as a person takes it. @param {Cdp} page */
async function t005Consent(page, owner, ui, sample, record, { keyboard = false, decline = false, steps = [] } = {}) {
  const permission = await owner.permit(sample, record);
  await ui.phase('waiting_permission');
  await click(page, `document.querySelector('[data-import-permission]')`);
  steps.push({ input: 'pointer', target: 'Open Inbox' });
  await visible(page, sample.prompt);
  if (decline) {
    await click(page, button('Decline'));
    await fill(page, field('Reason for declining (optional)'), 'Leave this unchanged.');
    await click(page, button('Confirm decline'));
    steps.push({ input: 'pointer', target: 'Decline, reason, Confirm decline' });
  } else {
    assert.equal(await evaluate(page, `Boolean(${field('Enter the exact confirmation')})`), false,
      'Canvas permission omits the literal confirmation input');
    if (keyboard) {
      await evaluate(page, `${field('I have reviewed what will change and approve this action.')}.focus()`);
      await press(page, ' ', 'Space');
      await evaluate(page, `${button('Approve')}.focus()`);
      await press(page, 'Enter');
      steps.push({ input: 'keyboard', target: 'consent checkbox, Approve', keys: ['Space', 'Enter'] });
    } else {
      await click(page, field('I have reviewed what will change and approve this action.'));
      await click(page, button('Approve'));
      steps.push({ input: 'pointer', target: 'consent checkbox, Approve' });
    }
  }
  const answer = JSON.parse((await permission.result).textResultForLlm);
  assert.equal(answer.status, 'awaiting_acknowledgment');
  assert.equal(answer.acceptedAnswer, false, 'the permission response still needs owner recognition');
  assert.equal(answer.response.action, decline ? 'decline' : 'consent');
  if (decline) {
    assert.equal(answer.response.text, 'Leave this unchanged.');
  } else {
    assert.equal(answer.response.operation, sample.operation);
    assert.deepEqual(answer.response.targets, sample.targets, 'consent names the complete targets exactly');
    assert.equal(answer.response.confirmation, sample.confirmation);
  }
  // The owner's ordinary acknowledgment of the response says "applied": that is the permission, never the import.
  await owner.acknowledgePermission(permission, decline ? 'declined' : 'applied');
  await until(() => evaluate(page, `document.querySelector('#dude-panel-needs [aria-label="Response status"]')?.innerText.startsWith(${JSON.stringify(decline ? 'Decline' : 'Permission acknowledged')})`),
    'the permission acknowledgment');
  return { permission, answer };
}

/** One import workspace: real provider, HTTP route, bundle, and a disposable project with hand-made rows. */
async function withImportJourney(context, slug, options, run) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t005-'));
  const root = path.join(directory, 'workspace');
  const output = evidence(context, `t005-${slug}`);
  const board = installEmptyBoard();
  let fixture, driver;
  const network = [], foreign = [], errors = [];
  try {
    write(root, '.dude/metadata/profile.md', '# Install Profile\n\n```json\n{"installed":{}}\n```\n');
    write(root, '.github/agents/dude-local-alpha.agent.md', '---\nname: dude-local-alpha\ndescription: "The alpha agent."\n---\n# alpha\n');
    write(root, '.github/agents/dude-local-alpha.support/templates/changelog.md', 'Companion.\n');
    writeProjectSkills(root, ['dude-local-handmade', 'dude-local-log-triage', ...(options.fill ?? [])]);
    createIdea(root, 1, 'retained-work', 'defined');
    fixture = { ...(await createFixture(root)), directory };
    driver = await startBrowser(1, true);
    const { page } = driver;
    page.on('Runtime.exceptionThrown', event => errors.push(event.exceptionDetails));
    page.on('Network.requestWillBeSent', event => {
      if (event.request.url.startsWith(fixture.instance.url)) network.push({ method: event.request.method, path: new URL(event.request.url).pathname,
        ...(event.request.postData ? { body: JSON.parse(event.request.postData) } : {}) });
      else if (/^https?:/.test(event.request.url)) foreign.push(event.request.url);
    });
    // A pack read can be held after the server answers, so a case can observe Reading Installed.
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      const original = window.fetch;
      window.t005 = { hold: false, held: [] };
      window.fetch = async (...args) => {
        const response = await original(...args);
        if (new URL(args[0], location.href).pathname === '/api/packs') {
          const read = response.json.bind(response);
          response.json = async () => { const value = await read(); if (window.t005.hold) await new Promise(resolve => window.t005.held.push(resolve)); return value; };
        }
        return response;
      };
    })()` });
    await navigate(page, fixture);
    await run({ fixture, page, output, network, foreign, owner: importOwner(fixture), ui: importUi(page) });
    assert.deepEqual(errors, []);
    assert.deepEqual(foreign, [], 'no source or network request leaves the Canvas origin');
    output.results.push({ case: slug, browser: driver.version.Browser, node: process.version, requests: network, sends: fixture.sends,
      limits: 'Real product/provider/HTTP with a disposable project and SDK-session/owner stand-ins. No importer, model, embedded host, or native zoom claim.' });
  } catch (error) {
    if (driver) {
      const image = await driver.page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(path.join(output.directory, 'failure.png'), Buffer.from(image.data, 'base64'));
      writeEvidenceJson(output, 'failure', { message: error.message, network, errors, feed: fixture?.provider.read(),
        dom: await evaluate(driver.page, `document.body.innerText`) });
    }
    throw error;
  } finally {
    await runCleanupSteps(
      async () => { if (driver) { await driver.page.send('Fetch.disable').catch(() => {}); await cleanupBrowserDriver(driver); } },
      async () => { if (fixture) await fixture.close({ removeRoot: false }); },
      () => board.close(),
      () => fs.rmSync(directory, { recursive: true, force: true }),
    );
  }
}

test('073 Add/import: the complete permission, result, return, and Show in Installed script at every size and theme', {
  timeout: 1_500_000,
  concurrency: false,
}, async context => {
  if (!browserReady(context)) return;
  const draft = 'An idea draft that stays through every size and theme.';
  const fill30 = Array.from({ length: 30 }, (_unused, index) => `dude-local-fill-${String(index + 1).padStart(2, '0')}`);
  await withImportJourney(context, 'journey', { fill: fill30 }, async ({ fixture, page, output, owner, ui }) => {
    const applied = { outcome: 'applied', mutation: 'applied', written: ['.github/skills/dude-local-handmade/SKILL.md'], uncertain: [],
      note: 'Wrote SKILL.md and verified it. dude-lint passed.' };
    const samples = [T005_SAMPLES.focused, T005_SAMPLES.clean, T005_SAMPLES.warned];
    await clickRailTab(page, 'new');
    await fill(page, field('Describe the work'), draft);
    const journeys = [];
    let index = 0;
    for (const theme of /** @type {const} */ (['light', 'dark'])) {
      for (const size of T005_VIEWPORTS) {
        const sample = samples[index % samples.length], keyboard = index % 2 === 1, label = `${size.name}-${theme}`, steps = [];
        index += 1;
        await viewport(page, size.width, theme, size.height, size.scale);
        await ui.open();
        steps.push({ input: 'pointer', target: 'Settings, then Add/import' });
        await audit(page, output, `import-idle-${label}`);

        await ui.type(sample.source);
        await press(page, 'Enter');
        steps.push({ input: 'keyboard', target: 'Source field', typed: sample.source, keys: ['Enter'] });
        await ui.phase('delivered');
        const record = fixture.provider.read().importRequests.at(-1);
        assert.deepEqual(fixture.sends.length, journeys.length + 1, `${label}: one send, nothing replayed`);
        const permission = await owner.permit(sample, record);
        await ui.phase('waiting_permission');
        assert.equal((await ui.status()).focused, true, `${label}: focus is on the request status`);
        await audit(page, output, `import-waiting-permission-${label}`);

        await click(page, `document.querySelector('[data-import-permission]')`);
        steps.push({ input: 'pointer', target: 'Open Inbox' });
        await visible(page, sample.prompt);
        for (const part of [
          sample.prompt,
          'Action summary',
          'What will happen',
          ...sample.consequences.split('\n'),
          `Items affected (${sample.targets.length})`,
          ...sample.targets.flatMap(entry => entry.target.split('\n')),
          'Why this is ready',
          ...sample.eligibility.split('\n'),
          'Technical details',
          'I have reviewed what will change and approve this action.',
          'The operation owner revalidates safety before running anything. Canvas does not execute this action directly.',
        ]) {
          assert.equal(await evaluate(page, `document.querySelector('#dude-panel-needs').innerText.includes(${JSON.stringify(part)})`), true,
            `${label}: Needs you shows ${JSON.stringify(part)} without truncation`);
        }
        const defaultCard = await evaluate(page, `(() => {
          const panel = document.querySelector('#dude-panel-needs');
          const ol = panel.querySelector('.dude-needs-scope ol');
          const details = panel.querySelector('details.dude-perm-details');
          const consent = ${field('I have reviewed what will change and approve this action.')};
          const buttons = [...panel.querySelectorAll('button:not([role="checkbox"])')]
            .filter(node => node.getClientRects().length).map(node => node.innerText.trim());
          return {
            olDecimal: ol ? getComputedStyle(ol).listStyleType : null,
            detailsOpen: Boolean(details?.open),
            consentChecked: consent?.getAttribute('aria-checked') ?? null,
            hasLiteralInput: Boolean(${field('Enter the exact confirmation')}),
            hasRequiredLiteral: panel.innerText.includes('Required literal confirmation') || panel.innerText.includes(${JSON.stringify(sample.confirmation)}),
            hasCopyButton: buttons.some(text => /copy/i.test(text)),
            buttons,
            hasDeferral: Boolean(panel.querySelector('section[aria-label="Deferral"]')),
          };
        })()`);
        assert.deepEqual(defaultCard, {
          olDecimal: 'decimal',
          detailsOpen: false,
          consentChecked: 'false',
          hasLiteralInput: false,
          hasRequiredLiteral: false,
          hasCopyButton: false,
          buttons: ['Back to Add/import', 'Inbox', 'Mark as unread', 'Previous', 'Next', 'Approve', 'Decline'],
          hasDeferral: false,
        }, `${label}: bound-import permission shows click-first Action summary and only Approve and Decline`);
        await click(page, `document.querySelector('#dude-panel-needs details.dude-perm-details > summary')`);
        assert.equal(await evaluate(page, `Boolean(document.querySelector('#dude-panel-needs details.dude-perm-details')?.open)`), true,
          `${label}: Technical details expands`);
        for (const part of [
          'This session · no canonical work item',
          sample.operation,
          permission.request.requestRef,
          `Revision: ${permission.request.revision}`,
          permission.request.source.kind === 'file' ? permission.request.source.path : permission.request.source.kind,
          `Revision: ${permission.request.source.revision}`,
          ...sample.targets.flatMap(entry => [...entry.target.split('\n'), `Revision: ${entry.revision}`]),
        ]) {
          assert.equal(await evaluate(page, `document.querySelector('#dude-panel-needs details.dude-perm-details').innerText.includes(${JSON.stringify(part)})`), true,
            `${label}: expanded Technical details shows ${JSON.stringify(part)} without truncation`);
        }
        await click(page, `document.querySelector('#dude-panel-needs details.dude-perm-details > summary')`);
        assert.equal(await evaluate(page, `Boolean(document.querySelector('#dude-panel-needs details.dude-perm-details')?.open)`), false,
          `${label}: Technical details collapses back`);
        await audit(page, output, `import-needs-you-${label}`);

        // Consent from the keyboard on odd runs and by pointer on even runs; the response is the same.
        if (keyboard) {
          await evaluate(page, `${field('I have reviewed what will change and approve this action.')}.focus()`);
          await press(page, ' ', 'Space');
          await evaluate(page, `${button('Approve')}.focus()`);
          await press(page, 'Enter');
          steps.push({ input: 'keyboard', target: 'consent checkbox, Approve', keys: ['Space', 'Enter'] });
        } else {
          await click(page, field('I have reviewed what will change and approve this action.'));
          await click(page, button('Approve'));
          steps.push({ input: 'pointer', target: 'consent checkbox, Approve' });
        }
        const answer = JSON.parse((await permission.result).textResultForLlm);
        assert.deepEqual([answer.status, answer.response.action, answer.response.operation, answer.response.confirmation],
          ['awaiting_acknowledgment', 'consent', sample.operation, sample.confirmation]);
        assert.deepEqual(answer.response.targets, sample.targets, `${label}: consent names the complete targets exactly`);
        await owner.acknowledgePermission(permission, 'applied');
        await until(() => evaluate(page, `document.querySelector('#dude-panel-needs [aria-label="Response status"]')?.innerText.startsWith('Permission acknowledged')`), `${label}: the permission acknowledgment`);
        assert.equal(await evaluate(page, `document.activeElement?.getAttribute('aria-label')`), 'Response status', `${label}: focus moves to Response status`);
        await audit(page, output, `import-permission-acknowledged-${label}`);

        await click(page, button('Back to Add/import'));
        steps.push({ input: 'pointer', target: 'Back to Add/import' });
        await ui.phase('waiting_owner');
        let status = await ui.status();
        assert.deepEqual([status.focused, status.show, status.source], [true, null, sample.source], `${label}: focus, no Show yet, and the Source`);

        await owner.result(applied, record);
        owner.idle();
        await ui.phase('applied');
        await until(async () => (await ui.status()).show?.disabled === false, `${label}: Show in Installed is offered`);
        status = await ui.status();
        assert.equal(status.title, 'Applied');
        assert.equal(status.sheet['Requested source'], sample.source);
        assert.equal(status.sheet['File changes'], T005_CHANGES.applied);
        assert.deepEqual(status.paths['Written files (1)'], applied.written);
        assert.equal(status.text.includes(T005_CAVEAT), true, 'an applied result carries the new-session caveat');
        await audit(page, output, `import-applied-${label}`);

        await click(page, `document.querySelector('[data-import-show-button]')`);
        steps.push({ input: 'pointer', target: 'Show in Installed' });
        const list = await ui.list();
        assert.deepEqual([list.context, list.filter, list.page, list.selected, list.detail, list.open],
          ['installed', 'All use cases', 'Page 2 of 2', ['project:skill:dude-local-handmade'], 'project:skill:dude-local-handmade', true], `${label}: Show in Installed`);
        assert.equal(await evaluate(page, `document.activeElement === document.querySelector('[aria-label="Close project details"]')`), true, `${label}: details Close has focus`);
        await audit(page, output, `import-show-installed-${label}`);
        await press(page, 'Escape');
        steps.push({ input: 'keyboard', target: 'details', keys: ['Escape'] });
        assert.equal(await evaluate(page, `document.activeElement?.getAttribute('data-pack-row')`), 'project:skill:dude-local-handmade');
        journeys.push({ label, size, theme, operation: sample.operation, keyboard, steps });
      }
    }
    // The idea draft was typed once; every request, return, and result kept it.
    await clickRailTab(page, 'new');
    assert.equal(await evaluate(page, `${field('Describe the work')}.value`), draft, 'the New work draft survived every journey');
    output.results.push({ case: 'import-journey', journeys });
  });
});

test('073 Add/import: non-Applied results with matching existing rows offer no Show, and Show names its disabled reasons', {
  timeout: 600_000,
  concurrency: false,
}, async context => {
  if (!browserReady(context)) return;
  await withImportJourney(context, 'results', {}, async ({ fixture, page, output, owner, ui }) => {
    await ui.open();
    const cases = [
      ['declined', T005_RESULTS.declined, 'declined', 'none', 'focused', 'decline'],
      ['blocked', T005_RESULTS.blocked, 'failed', 'none', 'clean', null],
      ['capacity', T005_RESULTS.capacity, 'unavailable', 'none', 'clean', null],
      ['stale', T005_RESULTS.stale, 'stale', 'none', 'focused', 'consent'],
      ['restored', T005_RESULTS.restored, 'failed', 'restored', 'clean', 'consent'],
      // These two name .github/skills/dude-local-handmade, which Installed already lists.
      ['partial', T005_RESULTS.partial, 'failed', 'partial', 'focused', 'consent'],
      ['uncertain', T005_RESULTS.uncertain, 'uncertain', 'uncertain', 'warned', 'consent'],
    ];
    for (const [name, result, phase, change, sampleName, response] of cases) {
      const sample = T005_SAMPLES[sampleName];
      await ui.type(sample.source);
      await click(page, `document.querySelector('[data-import-request]')`);
      await ui.phase('delivered');
      const record = fixture.provider.read().importRequests.at(-1);
      if (response) {
        await t005Consent(page, owner, ui, sample, record, { decline: response === 'decline' });
        await click(page, button('Back to Add/import'));
      }
      await owner.result(result, record);
      owner.idle();
      await ui.phase(phase);
      const status = await ui.status();
      assert.equal(status.title, T005_TITLES[phase], name);
      assert.equal(status.sheet['Requested source'], sample.source, `${name}: the submitted Source`);
      assert.equal(status.sheet["Dude's note"], result.note, name);
      assert.equal(status.sheet['File changes'], T005_CHANGES[change], name);
      assert.deepEqual(status.paths[`Written files (${result.written.length})`] ?? [], result.written, name);
      assert.deepEqual(status.paths[`Uncertain paths (${result.uncertain.length})`] ?? [], result.uncertain, name);
      assert.equal(status.text.includes(T005_CAVEAT), false, `${name}: only an applied result carries the caveat`);
      assert.equal(status.show, null, `${name}: only Applied offers Show in Installed, even where a matching row exists`);
      assert.deepEqual([status.request.disabled, status.permission], [false, null], `${name}: the reconciled result releases Request import`);
      await audit(page, output, `import-result-${name}`);
    }
    assert.deepEqual(await ui.list().then(list => [list.selected, list.detail]), [[], null], 'no result selected or opened a row');

    // Reading Installed: a later read is held, so Show waits and says why.
    const applied = { outcome: 'applied', mutation: 'applied', written: ['.github/skills/dude-local-handmade/SKILL.md'], uncertain: [], note: 'Wrote SKILL.md and verified it.' };
    const request = async (sample, written) => {
      await ui.type(sample.source);
      await click(page, `document.querySelector('[data-import-request]')`);
      await ui.phase('delivered');
      const record = fixture.provider.read().importRequests.at(-1);
      await t005Consent(page, owner, ui, sample, record);
      await click(page, button('Back to Add/import'));
      await owner.result({ ...applied, written }, record);
      owner.idle();
      await ui.phase('applied');
    };
    await request(T005_SAMPLES.focused, applied.written);
    await until(async () => (await ui.status()).show?.disabled === false, 'Show in Installed is offered');
    await evaluate(page, `window.t005.hold = true`);
    await evaluate(page, `window.dispatchEvent(new Event('focus'))`);
    await until(() => evaluate(page, `window.t005.held.length >= 1`), 'the focus read is held');
    assert.deepEqual((await ui.status()).show, { disabled: true, note: 'Reading Installed...' });
    await audit(page, output, 'import-show-reading');
    await evaluate(page, `window.t005.hold = false; window.t005.held.splice(0).forEach(resolve => resolve())`);
    await until(async () => (await ui.status()).show?.disabled === false, 'Show is offered once Installed is read');

    // Not in Installed now: a companion folder has no agent entrypoint, so no current row exists.
    await request(T005_SAMPLES.clean, ['.github/agents/dude-local-ghost.support/LICENSE']);
    await until(async () => (await ui.status()).show?.note === 'Not in Installed now', 'Not in Installed now');
    assert.equal((await ui.status()).show.disabled, true);
    await audit(page, output, 'import-show-not-in-installed');
    assert.equal((await ui.list()).detail, null, 'no row is constructed from a result path');
  });

  // Project agents and skills could not be read: 257 is one over the limit, so no project list exists.
  await withImportJourney(context, 'unreadable', { fill: Array.from({ length: 255 }, (_unused, index) => `dude-local-fill-${String(index + 1).padStart(3, '0')}`) },
    async ({ fixture, page, output, owner, ui }) => {
      await ui.open();
      await ui.type(T005_SAMPLES.focused.source);
      await click(page, `document.querySelector('[data-import-request]')`);
      await ui.phase('delivered');
      const record = fixture.provider.read().importRequests.at(-1);
      await t005Consent(page, owner, ui, T005_SAMPLES.focused, record);
      await click(page, button('Back to Add/import'));
      await owner.result({ outcome: 'applied', mutation: 'applied', written: ['.github/skills/dude-local-fill-001/SKILL.md'], uncertain: [], note: 'Wrote SKILL.md and verified it.' }, record);
      owner.idle();
      await ui.phase('applied');
      await until(async () => (await ui.status()).show?.note === 'Project agents and skills could not be read', 'the unreadable-project reason');
      assert.equal((await ui.status()).show.disabled, true);
      await audit(page, output, 'import-show-unreadable');
    });
});

test('073 Add/import: with the production provider an open import excludes every other send, the idea draft and Settings return survive it, and a refresh keeps the Show in Installed selection', {
  timeout: 600_000,
  concurrency: false,
}, async context => {
  if (!browserReady(context)) return;
  const draft = 'An idea draft that stays through the open import, its return, and every refresh.';
  const fill30 = Array.from({ length: 30 }, (_unused, index) => `dude-local-fill-${String(index + 1).padStart(2, '0')}`);
  await withImportJourney(context, 'exclusion', { fill: fill30 }, async ({ fixture, page, output, network, owner, ui }) => {
    const sample = T005_SAMPLES.focused;
    const key = 'project:skill:dude-local-handmade';
    /** A same-origin POST from the page, so the route's Origin and fetch-metadata guards see a real tab. */
    const post = (route, body) => evaluate(page, `fetch(${JSON.stringify(route)}, { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} })
      .then(async response => ({ status: response.status, body: await response.json() }))`);
    const packReads = () => network.filter(item => item.method === 'GET' && item.path === '/api/packs').length;
    const reading = () => evaluate(page, `document.querySelector('[aria-label="Reload packs"]')?.getAttribute('aria-busy') === 'true'`);
    await clickRailTab(page, 'new');
    await fill(page, field('Describe the work'), draft);
    await ui.open();
    await ui.type(sample.source);
    await click(page, `document.querySelector('[data-import-request]')`);
    await ui.phase('delivered');
    const record = fixture.provider.read().importRequests.at(-1);
    const permission = await owner.permit(sample, record);
    await ui.phase('waiting_permission');

    // The provider itself refuses every other send while this import is unreconciled, not only the UI's copy.
    const refusals = {
      import: await post('/api/imports/request', { op: 'prepare', importSource: T005_SAMPLES.clean.source }),
      capture: await post('/api/needs-you/capture-receipt', { requestHandle: null }),
    };
    for (const [kind, refusal] of Object.entries(refusals)) {
      assert.deepEqual([kind, refusal.status, refusal.body.error], [kind, 409, 'import_unreconciled']);
    }
    assert.equal(fixture.sends.length, 1, 'no second request was sent');
    assert.deepEqual((await ui.status()).request,
      { disabled: true, note: 'This import request is waiting for your permission response in Inbox.' });
    // New work keeps its draft, stays editable, and names the same reason for its two disabled sends.
    await clickRailTab(page, 'new');
    assert.equal(await evaluate(page, `${field('Describe the work')}.value`), draft, 'the draft survives the open import');
    assert.deepEqual(await evaluate(page, `({
      submit: ${button('Brainstorm with Dude')}.getAttribute('aria-disabled') === 'true',
      save: ${button('Save for later')}.getAttribute('aria-disabled') === 'true',
      editable: !${field('Describe the work')}.disabled, described: ${button('Save for later')}.getAttribute('aria-describedby') !== null,
      reason: document.body.innerText.includes('An artifact import is unfinished. Nothing is sent until it settles. Your draft stays here.') })`),
    { submit: true, save: true, editable: true, described: true, reason: true });
    // Settings returns with the request kept and the typed Source cleared.
    await ui.open();
    assert.deepEqual([(await ui.status()).phase, (await ui.status()).source], ['waiting_permission', '']);

    // Consent in Needs you and return to Add/import, as a person does.
    await click(page, `document.querySelector('[data-import-permission]')`);
    await visible(page, sample.prompt);
    await click(page, field('I have reviewed what will change and approve this action.'));
    await click(page, button('Approve'));
    assert.equal(JSON.parse((await permission.result).textResultForLlm).status, 'awaiting_acknowledgment');
    await owner.acknowledgePermission(permission, 'applied');
    await until(() => evaluate(page, `document.querySelector('#dude-panel-needs [aria-label="Response status"]')?.innerText.startsWith('Permission acknowledged')`),
      'the permission acknowledgment');
    await click(page, button('Back to Add/import'));
    await ui.phase('waiting_owner');
    assert.equal((await ui.status()).focused, true, 'the return lands on the request status');
    await owner.result({ outcome: 'applied', mutation: 'applied', written: ['.github/skills/dude-local-handmade/SKILL.md'], uncertain: [],
      note: 'Wrote SKILL.md and verified it. dude-lint passed.' }, record);
    owner.idle();
    await ui.phase('applied');
    await until(async () => (await ui.status()).show?.disabled === false, 'Show in Installed is offered without Reload');
    await click(page, `document.querySelector('[data-import-show-button]')`);
    const shown = await ui.list();
    assert.deepEqual([shown.context, shown.page, shown.selected, shown.detail, shown.open], ['installed', 'Page 2 of 2', [key], key, true]);
    assert.equal(await evaluate(page, `document.activeElement === document.querySelector('[aria-label="Close project details"]')`), true,
      'details Close has focus');

    // A refresh keeps the surviving selection: the window-focus read, then an explicit Reload.
    for (const [label, refresh] of [
      ['window focus', () => evaluate(page, `window.dispatchEvent(new Event('focus'))`)],
      ['Reload packs', () => click(page, `document.querySelector('[aria-label="Reload packs"]')`)],
    ]) {
      const reads = packReads();
      await refresh();
      await until(async () => packReads() > reads && !(await reading()), `${label} pack read`);
      const after = await ui.list();
      assert.deepEqual([after.context, after.page, after.selected, after.detail, after.open], [shown.context, shown.page, shown.selected, shown.detail, true],
        `${label} keeps the surviving selection, its page, and its details`);
    }
    // The Reload click took focus, so close the details from their own control.
    await click(page, `document.querySelector('[aria-label="Close project details"]')`);
    assert.equal(await evaluate(page, `document.activeElement?.getAttribute('data-pack-row')`), key, 'closing the details returns to the row');
    await clickRailTab(page, 'new');
    assert.equal(await evaluate(page, `${field('Describe the work')}.value`), draft, 'the draft survived the whole journey');
    output.results.push({ case: 'exclusion-return-refresh', refusals, key, draftSha256: hash(draft) });
  });
});

/* ---------------------------------------------------------------------------------------------- 085 App theme */

/** The observed dark app appearance as the approved 085 mock injects it: values inline on html, with its tone. */
const APP_THEME_DARK_HOST = `(() => {
  const apply = () => {
    const root = document.documentElement;
    for (const [name, value] of Object.entries(${JSON.stringify({
    '--background-color-default': '#2d2b55', '--border-color-default': 'color-mix(in srgb, #807b98 40%, transparent)',
    '--text-color-default': '#ffffff', '--text-color-muted': '#bdb8d2', '--color-focus-outline': '#a397e6', '--color-white': '#fff',
    '--font-sans': '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji"',
    '--font-sans-display': '"Mona Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji"',
    '--font-mono': '"Monaspace Neon", ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
    '--font-weight-semibold': '600', '--text-body-medium': '.875rem', '--leading-body-medium': '1.4285', '--text-code-inline': '.9285em',
  })})) root.style.setProperty(name, value);
    root.setAttribute('data-theme-source', 'external');
    root.setAttribute('data-theme-tone', 'dark');
  };
  if (document.documentElement) apply();
  else new MutationObserver((records, observer) => {
    if (document.documentElement) { observer.disconnect(); apply(); }
  }).observe(document, { childList: true });
})()`;
const APP_THEME_SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji"';
const SYSTEM_SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const EXPLICIT_SRGB = /^rgba?\(\d+, \d+, \d+(?:, (?:0|1|0?\.\d+))?\)$/;

test('085 App theme: Review saves, restores, seals, and captures under both appearances with the truthful host tone, and a palette change leaves saved markup stale', {
  timeout: 300_000,
  concurrency: false,
}, async (context) => {
  if (!browserReady(context)) return;
  const output = evidence(context, '085-app-theme-review');
  const board = installEmptyBoard();
  const root = fs.mkdtempSync(path.join(PREFERENCE_ROOT, 'review-'));
  const runtimeErrors = [], network = [], pending = [];
  let browserState, fixture;
  fs.mkdirSync(path.dirname(PREFERENCE_FILE), { recursive: true });
  fs.writeFileSync(PREFERENCE_FILE, JSON.stringify({ followAppTheme: true }));
  try {
    const feature = createIdea(root, 2, 'review-feature', 'defined');
    const preview = createPreview(root, /** @type {any} */ (feature));
    fixture = await createFixture(root);
    browserState = await startBrowser(1, false, true);
    const { page } = browserState;
    page.on('Runtime.exceptionThrown', (event) => runtimeErrors.push(event));
    page.on('Network.requestWillBeSent', (event) => network.push({
      method: event.request.method, url: event.request.url, body: event.request.postData ?? null,
    }));
    // The app is dark while this device prefers light: Review must receive the app's tone either way.
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: APP_THEME_DARK_HOST });
    await navigate(page, fixture, 1440, 'light');
    const scope = { kind: 'feature', ideaPath: feature.ideaPath, specPath: feature.specPath };
    const reviews = path.join(root, ...path.posix.dirname(feature.specPath).split('/'), 'reviews');
    const look = () => evaluate(page, `({
      follow: document.documentElement.getAttribute('data-dude-follow-app-theme'),
      background: getComputedStyle(document.querySelector('[data-dude-canvas-root]')).getPropertyValue('--dude-bg-surface').trim(),
      reviewed: document.querySelector('.dude-review-frame iframe')?.style.colorScheme ?? null,
    })`);
    /** @param {string} prompt */
    const openRequest = async (prompt) => {
      await clickRailTab(page, 'needs');
      if (await evaluate(page, `Boolean(document.querySelector('[aria-label="Message actions"]')) && !document.querySelector('#dude-panel-needs')?.innerText.includes(${JSON.stringify(prompt)})`)) {
        await click(page, `[...document.querySelectorAll('[aria-label="Message actions"] button')].find(node => node.innerText.trim() === 'Inbox')`);
      }
      await visible(page, prompt);
      const item = `[...document.querySelectorAll('#dude-panel-needs [data-request-key]')].find((node) =>
        node.innerText.includes(${JSON.stringify(prompt)}) && node.getClientRects().length)`;
      if (await evaluate(page, `Boolean(${item})`)) await click(page, item);
      await click(page, button('Open in Review'));
    };
    /** @param {boolean} value */
    const follow = async (value) => {
      await clickRailTab(page, 'settings');
      await click(page, `document.querySelector('[data-settings-section="appearance"]')`);
      const targetRadio = `document.querySelector('[data-appearance-panel]:not([hidden]) [data-follow-app-theme] input[value="${value ? 'app' : 'canvas'}"]')`;
      await until(() => evaluate(page, `Boolean(${targetRadio}) && !document.querySelector('[data-appearance-pending]')`), 'Appearance');
      if (!await evaluate(page, `${targetRadio}.checked`)) await click(page, `${targetRadio}.previousElementSibling`);
      await until(() => evaluate(page, `${targetRadio}.checked === true && !document.querySelector('[data-appearance-pending]')
        && document.documentElement.getAttribute('data-dude-follow-app-theme') === '${value}'`), `follow ${value}`);
      assert.deepEqual(JSON.parse(fs.readFileSync(PREFERENCE_FILE, 'utf8')), {
        followAppTheme: value,
        checkForUpdatesOnSessionStart: true,
        theme: 'clearline',
        mode: 'light',
        density: 'comfortable',
        textScale: 14,
        fontSource: 'system',
      });
    };
    /** Draw one box with a comment and save it. @param {string} label */
    const annotate = async (label) => {
      await click(page, `document.querySelector('[aria-label="Box (B)"]')`);
      await openReviewDetails(page);
      await click(page, button('Add at center'));
      await visible(page, 'Comments (1)');
      await click(page, button('Comments (1)'));
      await fill(page, field('Comment (optional)'), `085 ${label} comment`);
      await click(page, `document.querySelector('[aria-label="Close comments"]')`);
      await saveWorkingMarkup(page, network, output);
    };
    /** @param {string} requestRef */
    const savedRecord = (requestRef) => until(() => fixture.provider.read().requests.find((item) => (
      item.request.requestRef === requestRef && item.reviewSubmissionId && !item.reviewing)), 'saved Review record');
    /** @param {string} submissionId */
    const working = (submissionId) => JSON.parse(fs.readFileSync(path.join(reviews, submissionId, 'working.json'), 'utf8'));

    /**
     * One full round: open, annotate, save, leave and restore, then seal and
     * capture through the real capture process for the original waiter.
     * @param {string} label @param {{ follow: string, background: string, palette: string, fontFamily: string }} expected
     */
    const round = async (label, expected) => {
      const request = requestFor(fixture, 'preview', preview, scope);
      request.prompt = `085 ${label}: annotate under this appearance`;
      const published = await publish(fixture, request);
      pending.push(published);
      await openRequest(request.prompt);
      await pauseReview(page);
      const mounted = await look();
      assert.deepEqual(mounted, { follow: expected.follow, background: expected.background, reviewed: 'dark' },
        `${label}: Canvas shows its appearance and the reviewed page gets the app's dark tone`);
      await annotate(label);
      const record = await savedRecord(request.requestRef);
      const saved = working(record.reviewSubmissionId);
      assert.equal(saved.state.snapshots[0].view.viewport.theme, 'dark', `${label}: the saved view binds the app's tone`);
      for (const [key, value] of Object.entries(saved.state.palette)) {
        if (key !== 'fontFamily') assert.match(value, EXPLICIT_SRGB, `${label}: saved ${key} is explicit sRGB`);
      }
      assert.deepEqual({ background: saved.state.palette.background,
        fontFamily: saved.state.palette.fontFamily.replace(/"system-ui"/g, 'BlinkMacSystemFont') },
      { background: expected.palette, fontFamily: expected.fontFamily.replace(/"system-ui"/g, 'BlinkMacSystemFont') },
      `${label}: the saved palette is Canvas's own`);
      await click(page, button('Back'));
      await openRequest(request.prompt);
      await pauseReview(page);
      await visible(page, 'Comments (1)');
      await until(() => evaluate(page, `document.querySelector('.dude-review-footer').innerText.startsWith('Saved')`), 'the saved draft');
      assert.equal(await evaluate(page, `document.body.innerText.includes('The display settings changed')`), false,
        `${label}: restored markup is current, not stale`);
      await sendAnnotations(page);
      await evaluate(page, `(${button('Send annotations')})?.click()`);
      const result = await published.result;
      const delivered = JSON.parse(result.textResultForLlm);
      assert.equal(delivered.status, 'awaiting_acknowledgment');
      const directory = path.join(reviews, delivered.response.submissionId);
      assert.deepEqual(fs.readdirSync(directory).sort(), ['provenance.json', 'report.md', 'snapshot-01.png', 'working.json']);
      const sealed = working(delivered.response.submissionId);
      assert.deepEqual(sealed.state.palette, saved.state.palette, `${label}: sealing keeps the saved palette`);
      const png = fs.readFileSync(path.join(directory, 'snapshot-01.png'));
      assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
      const decoded = decodePng(png);
      const stroke = EXPLICIT_SRGB.exec(sealed.state.palette.stroke) && sealed.state.palette.stroke.match(/\d+/g).slice(0, 3).map(Number);
      let painted = 0;
      for (let index = 0; index < decoded.pixels.length; index += 4) {
        if ([0, 1, 2].every((channel) => Math.abs(decoded.pixels[index + channel] - stroke[channel]) <= 24)) painted += 1;
      }
      assert.ok(painted > 50, `${label}: the captured image paints the box in the saved stroke ${sealed.state.palette.stroke} (${painted} px)`);
      fs.cpSync(directory, path.join(output.directory, `sealed-${label}`), { recursive: true });
      const shot = await page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(path.join(output.directory, `${label}-review-1440x900.png`), Buffer.from(shot.data, 'base64'));
      await click(page, `document.querySelector('[data-review-return]')`);
      return { label, mounted, palette: saved.state.palette, theme: saved.state.snapshots[0].view.viewport.theme,
        submissionId: delivered.response.submissionId, painted, image: { width: decoded.width, height: decoded.height } };
    };

    const on = await round('on', { follow: 'true', background: '#2d2b55', palette: 'rgb(45, 43, 85)', fontFamily: APP_THEME_SANS });
    await follow(false);
    const off = await round('off', { follow: 'false', background: '#ffffff', palette: 'rgb(255, 255, 255)', fontFamily: SYSTEM_SANS });

    // Markup saved under one appearance and reopened under the other: retained as saved, never rebased, and blocked.
    const staleRequest = requestFor(fixture, 'preview', preview, scope);
    staleRequest.prompt = '085 stale: annotate, then change the appearance';
    pending.push(await publish(fixture, staleRequest));
    await openRequest(staleRequest.prompt);
    await pauseReview(page);
    await annotate('stale');
    const staleRecord = await savedRecord(staleRequest.requestRef);
    const before = fs.readFileSync(path.join(reviews, staleRecord.reviewSubmissionId, 'working.json'));
    await click(page, button('Back'));
    await follow(true);
    await openRequest(staleRequest.prompt);
    await visible(page, 'This draft has screens that were locked with other theme colors. They can be read, but not shown or sent.');
    await visible(page, 'Comments (1)');
    assert.deepEqual(fs.readFileSync(path.join(reviews, staleRecord.reviewSubmissionId, 'working.json')), before,
      'the stale markup is retained exactly as saved');
    assert.equal(fixture.provider.read().requests.find((item) => item.request.requestRef === staleRequest.requestRef).phase, 'pending',
      'stale markup delivers nothing');
    const staleShot = await page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(path.join(output.directory, 'stale-review-1440x900.png'), Buffer.from(staleShot.data, 'base64'));
    assert.deepEqual(runtimeErrors, []);
    writeEvidenceJson(output, '085-review', { browser: browserState.version.Browser, node: process.version, rounds: [on, off],
      stale: { submissionId: staleRecord.reviewSubmissionId, working: JSON.parse(before.toString('utf8')).state.palette } });
  } finally {
    for (const published of pending) published.controller.abort();
    if (fixture) await fixture.close({ removeRoot: false });
    if (browserState) await cleanupBrowserDriver(browserState);
    await board.close();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    fs.rmSync(PREFERENCE_FILE, { force: true });
  }
});

test('T013 review regression: startup readiness timeout shows Review not ready while a failed send still shows Annotations not sent', {
  timeout: 150_000,
  concurrency: false,
}, async (context) => {
  if (!browserReady(context)) return;
  const output = evidence(context, 't013-review-feedback-titles');
  const board = installEmptyBoard();
  let browserState;
  let fixture;
  const runtimeErrors = [];
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-t013-review-titles-'));
  try {
    // Arrange: one mock whose frame genuinely never answers the bridge query on open,
    // and one normal mock whose seal request will fail during a real send.
    const silentFeature = createIdea(root, 712, 'review-startup-unresponsive', 'defined');
    const silentPath = `${path.posix.dirname(silentFeature.specPath)}/design/mock.html`;
    const silentHtml = [
      '<!doctype html><html lang="en"><head><meta charset="utf-8">',
      '<title>Unresponsive review fixture</title>',
      '<script>window.addEventListener("message", (event) => { if (event.data && event.data.type === "dude-review-query") event.stopImmediatePropagation(); }, true);</script>',
      '<style>html,body{margin:0;font:16px/1.5 system-ui;background:#fff;color:#242424}main{padding:24px}</style>',
      '</head><body><main><h1 id="silent-heading">Silent frame</h1></main></body></html>',
    ].join('');
    write(root, silentPath, silentHtml);
    write(root, silentFeature.specPath, [
      '---',
      'work_type: design',
      'design_status: proposed',
      `preview_path: ${silentPath}`,
      '---',
      '',
      '# Unresponsive mock fixture',
      '',
    ].join('\n'));
    const silentPreview = {
      artifact: {
        path: silentPath,
        revision: hash(fs.readFileSync(path.join(root, ...silentPath.split('/')))),
      },
      assets: [],
    };
    const sendFeature = createIdea(root, 713, 'review-failed-send', 'defined');
    const sendPath = `${path.posix.dirname(sendFeature.specPath)}/design/mock.html`;
    const sendHtml = [
      '<!doctype html><html lang="en"><head><meta charset="utf-8">',
      '<meta name="viewport" content="width=device-width">',
      '<title>Working review fixture with demand silence</title>',
      '<script>window.__t013Silent=false;window.addEventListener("message",(event)=>{if(event.data&&event.data.type==="t013-silence-bridge"){window.__t013Silent=true;return;}if(window.__t013Silent&&event.data&&event.data.type==="dude-review-query")event.stopImmediatePropagation();},true);</script>',
      '<style>html,body{margin:0;font:16px/1.5 system-ui;background:#fff;color:#242424}main{padding:32px;min-height:1100px;box-sizing:border-box}</style>',
      '</head><body><main><h1 id="heading">Source-aligned design</h1><p id="target">Preserve the current user wording.</p><p id="lower">Scrolled source content</p></main></body></html>',
    ].join('');
    write(root, sendPath, sendHtml);
    write(root, sendFeature.specPath, [
      '---',
      'work_type: design',
      'design_status: proposed',
      `preview_path: ${sendPath}`,
      '---',
      '',
      '# Working mock fixture',
      '',
    ].join('\n'));
    const sendPreview = {
      artifact: {
        path: sendPath,
        revision: hash(fs.readFileSync(path.join(root, ...sendPath.split('/')))),
      },
      assets: [],
    };
    fixture = await createFixture(root);

    const silentScope = { kind: 'feature', ideaPath: silentFeature.ideaPath, specPath: silentFeature.specPath };
    const silentRequest = requestFor(fixture, 'preview', silentPreview, silentScope);
    silentRequest.prompt = 'Unresponsive startup mock';
    const silentPub = await publish(fixture, silentRequest);

    const sendScope = { kind: 'feature', ideaPath: sendFeature.ideaPath, specPath: sendFeature.specPath };
    const sendRequest = requestFor(fixture, 'preview', sendPreview, sendScope);
    sendRequest.prompt = 'Genuine failed send mock';
    const sendPub = await publish(fixture, sendRequest);

    browserState = await startBrowser();
    const { page } = browserState;
    page.on('Runtime.exceptionThrown', (event) => runtimeErrors.push(event));

    await navigate(page, fixture, 1440, 'light');
    await clickRailTab(page, 'needs');

    const feedbackText = () => evaluate(page, `document.querySelector('[data-review-workspace]:not(.hidden) [data-review-feedback]')
      ?.innerText.replace(/\\s+/g, ' ').trim() || ''`);

    // Act 1: open the unresponsive mock without ever clicking Send.
    await click(page, `[...document.querySelectorAll('button')].find(node => node.innerText.includes(${JSON.stringify(silentRequest.prompt)}))`);
    await visible(page, 'Open in Review');
    await click(page, button('Open in Review'));
    await visible(page, 'Comments (0)');

    const startupFeedback = await until(async () => {
      const text = await feedbackText();
      return text.includes('The mock did not answer in time.') ? text : null;
    }, 'startup review_frame_unresponsive feedback', 20_000);

    // Assert 1: startup readiness failure is labelled 'Review not ready', not 'Annotations not sent'.
    assert.ok(startupFeedback.includes('Review not ready'), `expected Review not ready title, got: ${startupFeedback}`);
    assert.ok(!startupFeedback.includes('Annotations not sent'), `startup readiness error must not say Annotations not sent, got: ${startupFeedback}`);
    assert.ok(startupFeedback.includes('The mock did not answer in time. Keep it visible on screen, then try again.'));
    assert.equal(
      fixture.provider.read().requests.find(({ requestHandle }) => requestHandle === silentPub.record.requestHandle).phase,
      'pending',
    );

    // Act 2: return to Inbox, open the working mock, add an annotation, and fail a real Send on seal.
    await click(page, button('Back'));
    await clickRailTab(page, 'needs');
    if (await evaluate(page, `Boolean(document.querySelector('[aria-label="Message actions"]'))`)) {
      await click(page, `[...document.querySelectorAll('[aria-label="Message actions"] button')].find(node => node.innerText.trim() === 'Inbox')`);
    }
    await click(page, `[...document.querySelectorAll('button')].find(node => node.innerText.includes(${JSON.stringify(sendRequest.prompt)}) && node.getClientRects().length)`);
    await visible(page, 'Open in Review');
    await click(page, button('Open in Review'));
    await pauseReview(page);
    await click(page, `document.querySelector('[aria-label="Box (B)"]')`);
    await openReviewDetails(page);
    await click(page, button('Add at center'));
    await closeReviewDetails(page);
    await visible(page, 'Comments (1)');

    const sealErrorPayload = JSON.stringify({
      error: 'review_frame_unresponsive',
      message: 'The mock did not answer in time. Keep it visible on screen, then try again.',
    });
    page.on('Fetch.requestPaused', (event) => {
      if (new URL(event.request.url).pathname === '/api/needs-you/review/seal') {
        void page.send('Fetch.fulfillRequest', {
          requestId: event.requestId,
          responseCode: 503,
          responseHeaders: [{ name: 'content-type', value: 'application/json' }],
          body: Buffer.from(sealErrorPayload, 'utf8').toString('base64'),
        });
      } else {
        void page.send('Fetch.continueRequest', { requestId: event.requestId });
      }
    });
    await page.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/needs-you/review/seal*' }] });
    await sendAnnotations(page);

    const failedSendFeedback = await until(async () => {
      const text = await feedbackText();
      return text.includes('The mock did not answer in time.') ? text : null;
    }, 'failed send feedback', 20_000);
    await page.send('Fetch.disable');

    // Assert 2: a genuine failed send still uses 'Annotations not sent' and retains markup.
    assert.ok(failedSendFeedback.includes('Annotations not sent'), `expected Annotations not sent title, got: ${failedSendFeedback}`);
    assert.ok(!failedSendFeedback.includes('Review not ready'), `failed send must not say Review not ready, got: ${failedSendFeedback}`);
    assert.ok(failedSendFeedback.includes('The mock did not answer in time. Keep it visible on screen, then try again.'));
    await visible(page, 'Comments (1)');

    // Act 3: after the failed send, the locked screen stops answering. That is another matter than the send that failed.
    await evaluate(page, `document.querySelector('[data-review-workspace]:not(.hidden) .dude-review-frame iframe')
      .contentWindow.postMessage({ type: 't013-silence-bridge' }, '*')`);
    await evaluate(page, `(() => {
      const overlay = document.querySelector('[data-review-workspace]:not(.hidden) .dude-review-overlay');
      overlay.focus();
      overlay.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    })()`);

    const postSendReadinessFeedback = await until(async () => {
      const text = await feedbackText();
      return text !== failedSendFeedback && text.includes('changed by itself') ? text : null;
    }, 'post-failed-send feedback about the locked screen', 20_000);

    // Assert 3: the later error names its own screen and offers it again, not the stale 'Annotations not sent'.
    assert.equal(postSendReadinessFeedback, 'Screen A changed by itself Its marks are kept, but hidden until the screen is recreated. Show the screen');
    await visible(page, 'Comments (1)');
    assert.equal(
      fixture.provider.read().requests.find(({ requestHandle }) => requestHandle === sendPub.record.requestHandle).phase,
      'pending',
    );
    assert.deepEqual(runtimeErrors, []);
    writeEvidenceJson(output, 't013-review-feedback-titles', {
      browser: browserState.version.Browser,
      startupFeedback,
      failedSendFeedback,
      postSendReadinessFeedback,
    });
  } finally {
    if (fixture) await fixture.close({ removeRoot: false });
    if (browserState) await cleanupBrowserDriver(browserState);
    await board.close();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});

/* ------------------------------ 101: Mermaid diagrams in documents, and their viewer */

/** @param {string} text @param {string} [lang] */
const fence = (text, lang = 'mermaid') => `\`\`\`${lang}\n${text}\n\`\`\`\n`;
/** The three types this project's own documents use, and one more. The keys are Pele's names for them. */
const DIAGRAMS = Object.freeze({
  flowchart: 'flowchart LR\n  subgraph G["A group"]\n    A["First step"] --> B{"Ready?"}\n  end\n  B -->|Yes| C["Done"]',
  state: 'stateDiagram-v2\n  [*] --> Waiting\n  Waiting --> Shown: 2 minutes pass\n  Shown --> [*]',
  er: 'erDiagram\n  PERSON ||--o{ NOTICE : gets\n  PERSON {\n    string name PK\n  }',
  sequence: 'sequenceDiagram\n  User->>Page: Save comment\n  Page-->>User: Saved',
});
/** The one block of this project that can't be drawn, from docs/prd-drafts.md. Line 13 has an unquoted @. */
const UNQUOTED = String.raw`flowchart LR
  PRD["PRD draft or product brief\nMarkdown document"] --> DUDE["@dude brainstorm"]
  DUDE --> IDEA[".dude/ideas/<NNN>-<slug>.md\ncollaboration file"]
  IDEA --> SPEC["@dude-spec-lead\nnormalizes intent"]
    SPEC --> CLARIFY{"Material ambiguity?"}
    CLARIFY -->|Yes| Q["Ask focused clarifications"]
  Q --> IDEA
    CLARIFY -->|No| PACKAGE["Define into .dude/specs/<feature>/\nspec.md + plan.md + tasks.md"]
    PACKAGE --> REVIEW["Optional review\n@dude-reviewer"]
    REVIEW --> EXECMODE{"Execution lane?"}
    EXECMODE -->|Definition Only| STOP["Stop at reusable package"]
    EXECMODE -->|Lightweight Execution| LIGHT["Execute from tasks.md\nvia @dude"]
    EXECMODE -->|Tracked Execution| IMPORT[@dude track\nautomatic handoff]
    IMPORT --> EXEC["Execute from Beads\nvia @dude"]`;
/** Script, event attributes, links, and pictures. Drawn with Pele's own defaults, three of them would be active. */
const HOSTILE = Object.freeze([
  'flowchart LR\n  A["<script>window.pwned = 1</script><img src=x onerror=window.pwned=1>"] --> B["<svg onload=window.pwned=1>"]',
  'flowchart LR\n  A[Link] --> B[Other]\n  click A "javascript:window.pwned=1"\n  click B href "https://evil.example/link" "Tip" _blank',
  'flowchart LR\n  A@{ img: "https://evil.example/picture.png", label: "Picture", w: 60, h: 60 }\n  A --> B["![x](https://evil.example/inline.png)"]',
  '%%{init: {"themeCSS": "@import url(https://evil.example/theme.css)", "securityLevel": "loose", "links": true, "images": true}}%%\nflowchart LR\n  A --> B\n  click A "https://evil.example/loose"',
  'flowchart LR\n  accTitle: </title><script>window.pwned = 1</script>\n  accDescr: "><img src=https://evil.example/acc.png onerror=window.pwned=1>\n  A["<a href=\'https://evil.example/a\' onclick=\'window.pwned = 1\'>x</a>"] --> B["<foreignObject><iframe src=https://evil.example/f></iframe></foreignObject>"]',
]);

/** Write the work item's plan. @param {any} fixture @param {string} plan */
const writePlan = (fixture, plan) => write(fixture.root, `${path.posix.dirname(fixture.work.specPath)}/plan.md`, `# Plan\n\n${plan}`);
/** Open Canvas anew and the plan in it, as a reader would. @param {Cdp} page @param {any} fixture @param {string} plan */
async function openPlan(page, fixture, plan) {
  writePlan(fixture, plan);
  await navigate(page, fixture, 1200);
  await click(page, `document.querySelector('[data-work-path="${fixture.work.ideaPath}"]')`);
  await click(page, `[...document.querySelectorAll('[aria-label="Work item views"] [role="tab"]')].find(node => node.innerText.trim().startsWith('Spec'))`);
}
/** Exactly this many drawings, and this many explained blocks. @param {Cdp} page @param {number} drawn @param {number} [explained] */
const settledDiagrams = (page, drawn, explained = 0) => until(() => evaluate(page, `document.querySelectorAll('.dude-mermaid:not([hidden]) svg').length === ${drawn}
  && document.querySelectorAll('.dude-mermaid-error').length === ${explained}`), `${drawn} diagrams and ${explained} explanations`);
/** @param {number} index */
const diagramButton = index => `[...document.querySelectorAll('.dude-expand')].filter(node => node.getClientRects().length)[${index}]`;
/** @param {string} label how its label starts */
const viewerTool = label => `document.querySelector('.dude-viewer-toolbar [aria-label^="${label}"]')`;

/** What the open viewer shows, or null. `covers`: it is modal, has the focus, and no part of Canvas lies above it. @param {Cdp} page */
const readViewer = page => evaluate(page, `(() => {
  const viewer = document.querySelector('.dude-viewer');
  if (!viewer) return null;
  const drawing = viewer.querySelector('.dude-viewer-stage > svg'), { x, y, width } = drawing.getBoundingClientRect(), own = drawing.viewBox.baseVal;
  return { x, y, scale: width / own.width, width: own.width, height: own.height, background: getComputedStyle(viewer).backgroundColor,
    covers: viewer.matches(':modal') && viewer.contains(document.activeElement) && [[1, 1], [innerWidth - 2, 1], [1, innerHeight - 2], [innerWidth - 2, innerHeight - 2], [innerWidth / 2, innerHeight / 2]]
      .every(([left, top]) => viewer.contains(document.elementFromPoint(left, top))) };
})()`);
/** @param {Cdp} page @param {number} [index] */
async function openDiagram(page, index = 0) {
  await click(page, diagramButton(index));
  const shown = await until(() => readViewer(page), 'the diagram viewer opens');
  assert.equal(shown.covers, true, 'the viewer has the focus and covers all of Canvas');
  return shown;
}
/** @param {Cdp} page @param {number} [index] */
async function closeDiagram(page, index = 0) {
  await press(page, 'Escape');
  await until(async () => !await readViewer(page), 'Escape closes the diagram viewer');
  assert.equal(await evaluate(page, `document.activeElement === ${diagramButton(index)}`), true, 'the focus returns to the opening button');
}

test('101 documents: Mermaid blocks are drawn and other code stays code, a broken block names its line, and Pele and the viewer load only when needed or are explained', {
  timeout: 240_000,
  concurrency: false,
}, async context => {
  if (!browserReady(context)) return;
  await withPackJourney(context, 'install', { name: '101-documents' }, async ({ fixture, page, network }) => {
    const loaded = () => network.splice(0).map(({ path: file }) => file).filter(file => /\/(?:pele|viewer)\.js$/.test(file));
    const blocks = () => evaluate(page, `[...document.querySelectorAll('.dude-mermaid-group')].map(group => ({
      type: group.querySelector('.dude-mermaid:not([hidden]) svg')?.getAttribute('aria-roledescription') ?? null,
      line: group.querySelector('.dude-mermaid-error')?.textContent ?? null,
      source: group.querySelector('pre').textContent,
      folded: group.querySelector('details')?.open === false,
    }))`);

    await openPlan(page, fixture, `${fence('const answer = 42;', 'js')}\n${fence('flowchart LR\n  A --> B', 'mermaidx')}`);
    await until(() => evaluate(page, `document.querySelectorAll('.dude-markdown-code').length === 2`), 'both code blocks');
    await settleFocusPaint(page);
    assert.deepEqual([await blocks(), loaded()], [[], []], 'nothing is drawn or loaded without a Mermaid block');

    await openPlan(page, fixture, [...Object.values(DIAGRAMS), UNQUOTED].map(text => fence(text)).join('\n'));
    await settledDiagrams(page, 4, 1);
    assert.deepEqual(await blocks(), [
      ...Object.entries(DIAGRAMS).map(([type, source]) => ({ type, line: null, source, folded: true })),
      { type: null, line: String.raw`Can’t draw this diagram: syntax error on line 13, near IMPORT[@dude track\nautomatic handoff]`, source: UNQUOTED, folded: false },
    ]);
    assert.deepEqual(loaded(), ['/assets/pele.js'], 'all blocks share one request');

    // One file at a time can't load: first Pele, then the viewer.
    page.on('Fetch.requestPaused', ({ requestId }) => page.send('Fetch.failRequest', { requestId, errorReason: 'ConnectionRefused' }).catch(() => {}));
    await page.send('Fetch.enable', { patterns: [{ urlPattern: '*/assets/pele.js' }] });
    await openPlan(page, fixture, fence(DIAGRAMS.state));
    await settledDiagrams(page, 0, 1);
    assert.deepEqual(await blocks(), [{ type: null, line: 'Can’t draw this diagram: Pele, which draws it, did not load.', source: DIAGRAMS.state, folded: false }]);
    await page.send('Fetch.enable', { patterns: [{ urlPattern: '*/assets/viewer.js' }] });
    await openPlan(page, fixture, fence(DIAGRAMS.state));
    await settledDiagrams(page, 1);
    await click(page, diagramButton(0));
    await settledDiagrams(page, 1, 1);
    assert.deepEqual(await blocks(), [{ type: 'state', line: 'Can’t open this diagram: its viewer did not load.', source: DIAGRAMS.state, folded: false }]);
  });
});

test('101 viewer: keyboard and mouse open it, every wheel notch zooms 1.1 times, dragging, 0, the theme button, and Escape work, and repeated openings load each file once', {
  timeout: 240_000,
  concurrency: false,
}, async context => {
  if (!browserReady(context)) return;
  await withPackJourney(context, 'install', { name: '101-viewer' }, async ({ fixture, page, network }) => {
    await openPlan(page, fixture, `${fence(DIAGRAMS.flowchart)}\n${fence(DIAGRAMS.state)}`);
    await settledDiagrams(page, 2);

    // By keyboard, from the tab above the document.
    await evaluate(page, `document.querySelector('[aria-label="Work item views"] [role="tab"][aria-selected="true"]').focus()`);
    const onButton = () => evaluate(page, `document.activeElement === ${diagramButton(0)}`);
    for (let stop = 0; stop < 20 && !await onButton(); stop += 1) await press(page, 'Tab');
    await until(() => evaluate(page, `document.activeElement === ${diagramButton(0)} && getComputedStyle(document.activeElement).opacity === '1'`), 'Tab shows the opening button');
    await press(page, 'Enter');
    let shown = await until(() => readViewer(page), 'Enter opens the viewer');
    assert.deepEqual([shown.covers, shown.scale], [true, 1], 'a small diagram opens at its own size');
    await press(page, 'Tab', 'Tab', 8);
    assert.equal(await evaluate(page, `document.activeElement.getAttribute('aria-label')`), 'Close viewer', 'Shift+Tab goes to the last button first');

    /** One wheel event, however it is sent, zooms exactly one step. @param {string} what @param {() => Promise<unknown>} send */
    const zoomsOnce = async (what, send) => {
      const { scale } = shown;
      await send();
      shown = await until(async () => { const now = await readViewer(page); return now.scale !== scale && now; }, `${what} zooms`);
      assert.ok(Math.abs(shown.scale / scale - 1.1) < 1e-3, `${what} zooms ${shown.scale / scale} times`);
    };
    await zoomsOnce('the real wheel', () => page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 500, y: 300, deltaX: 0, deltaY: -120 }));
    // One notch is 4.000244140625 on macOS, and 100 or 120 elsewhere. WebKit adds a wheelDeltaY of only 12, which the real wheel here never has.
    for (const notch of [4.000244140625, 100, 120]) {
      await zoomsOnce(`a notch of ${notch}`, () => evaluate(page, `document.querySelector('.dude-viewer-stage').dispatchEvent(new WheelEvent('wheel',
        { deltaY: ${-notch}, wheelDeltaY: 12, clientX: 500, clientY: 300, bubbles: true, cancelable: true }))`));
    }
    await mouse(page, [500, 300], [560, 340]);
    const dragged = await readViewer(page);
    assert.deepEqual([Math.round(dragged.x - shown.x), Math.round(dragged.y - shown.y)], [60, 40], 'the drawing follows the pointer');
    await press(page, '0', 'Digit0');
    const fitted = await readViewer(page);
    assert.ok(Math.abs(fitted.scale - Math.min(1200 / fitted.width, (900 - 82) / fitted.height)) < 1e-3, `0 fits the drawing above the toolbar: ${JSON.stringify(fitted)}`);

    await click(page, viewerTool('Auto theme'));
    const dark = await until(async () => { const { background } = await readViewer(page); return background !== shown.background && background; }, 'the viewer turns dark');
    assert.equal(await evaluate(page, `getComputedStyle(document.querySelector('.dude-mermaid')).getPropertyValue('--dude-bg-surface').trim()`), '#ffffff', 'Canvas itself stays light');
    await closeDiagram(page);

    // By mouse, and the viewer remembers its theme.
    assert.equal((await openDiagram(page, 1)).background, dark);
    await closeDiagram(page, 1);
    assert.deepEqual(network.map(({ path: file }) => file).filter(file => /\/(?:pele|viewer)\.js$/.test(file)), ['/assets/pele.js', '/assets/viewer.js']);
  });
});

test('101 GitHub issue: hostile diagrams stay inert in the side drawer and in the viewer, which alone closes on Escape', {
  timeout: 240_000,
  concurrency: false,
}, async context => {
  if (!browserReady(context)) return;
  const { createGitHubSession } = await import('../../src/extensions/dude/lib/github-session.mjs');
  const githubSession = createGitHubSession({ clientId: 'Iv1.t101fixtureclient' }), realFetch = globalThis.fetch;
  globalThis.fetch = async (/** @type {any} */ input, /** @type {any} */ init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.origin !== 'https://api.github.com') return realFetch(input, init);
    const at = '2026-12-20T10:00:00Z', issue = { number: 42, title: 'Charts', state: 'open', user: { login: 'octocat' }, labels: [], comments: 0,
      created_at: at, updated_at: at, body: HOSTILE.map(text => fence(text)).join('\n') };
    return new Response(JSON.stringify(url.pathname === '/repos/acme/demo/issues' ? [issue] : []), { headers: { 'content-type': 'application/json; charset=utf-8' } });
  };
  try {
    await withPackJourney(context, 'install', { name: '101-issue', githubSession }, async ({ fixture, page, foreign }) => {
      /** Everything in a drawing that could run, load, or lead somewhere. */
      const active = (/** @type {string} */ place) => evaluate(page, `[...document.querySelectorAll('${place} svg, ${place} svg *')].filter(node =>
        /^(?:script|style|a|image|img|foreignObject|iframe|use|animate|set)$/i.test(node.localName)
        || [...node.attributes].some(({ name, value }) => /^on|href$|^src$/i.test(name) || /script:|url\\((?!["']?#)/i.test(value))).map(node => node.outerHTML)`);
      write(fixture.root, '.git/config', '[remote "origin"]\n\turl = https://github.com/acme/demo.git\n');
      await viewport(page, 900, 'light');
      await clickRailTab(page, 'new');
      await click(page, `[...document.querySelectorAll('[aria-label="New work type"] [role="tab"]')].find(node => node.textContent.includes('GitHub issue'))`);
      await until(() => evaluate(page, `Boolean(document.querySelector('[data-gh-option="42"]'))`), 'the issue is listed');
      await click(page, `document.querySelector('[aria-label="Context pane"]')`);
      await settledDiagrams(page, HOSTILE.length);
      assert.deepEqual(await active('.dude-mermaid'), []);
      for (const index of HOSTILE.keys()) {
        await openDiagram(page, index);
        assert.deepEqual(await active('.dude-viewer-stage'), []);
        await closeDiagram(page, index);
        assert.equal(await evaluate(page, `Boolean(document.querySelector('.dude-modal-panel[role="dialog"]'))`), true, 'the side drawer stays open');
      }
      assert.deepEqual([await evaluate(page, `window.pwned ?? null`), foreign], [null, []]);
    });
  } finally {
    githubSession.end();
    globalThis.fetch = realFetch;
  }
});

test('101 pack document: the viewer covers its native dialog, and copied and saved pictures keep the viewer\'s colors', {
  timeout: 240_000,
  concurrency: false,
}, async context => {
  if (!browserReady(context)) return;
  await withPackJourney(context, 'install', { name: '101-pack-document' }, async ({ fixture, page }) => {
    write(fixture.root, 'packs/diagrams/pack.md', `---\nname: diagrams\ndescription: "Its document has a chart."\n---\n\n# diagrams\n\n${fence(DIAGRAMS.flowchart)}`);
    await clickRailTab(page, 'packs');
    await reloadPacks(page);
    await click(page, `document.querySelector('[data-pack-context="available"]')`);
    await click(page, `document.querySelector('[data-pack-row*="diagrams"]')`);
    await click(page, `document.querySelector('[data-pack-document]')`);
    await settledDiagrams(page, 1);
    const { width, height } = await openDiagram(page);
    await click(page, viewerTool('Auto theme'));
    const { background } = await until(async () => { const now = await readViewer(page); return now.background !== 'rgb(255, 255, 255)' && now; }, 'the viewer turns dark');

    // Stand-ins for the clipboard and for a download.
    await evaluate(page, `(() => {
      window.exported = {};
      navigator.clipboard.write = async ([item]) => { exported.png = await item.getType('image/png'); };
      navigator.clipboard.writeText = async text => { exported.svg = text; };
      HTMLAnchorElement.prototype.click = function () { fetch(this.href).then(answer => answer.text()).then(text => { exported[this.download] = text; }); };
    })()`);
    for (const [tool, name] of [['Copy as PNG', 'png'], ['Copy as SVG', 'svg']]) {
      await click(page, viewerTool(tool));
      await until(() => evaluate(page, `Boolean(exported.${name}) && ${viewerTool(tool)}.classList.contains('dude-viewer-copied')`), tool);
    }
    const picture = await evaluate(page, `(async () => {
      const bitmap = await createImageBitmap(exported.png), context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
      context.drawImage(bitmap, 0, 0);
      const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height), corner = [...data.slice(0, 3)];
      let drawn = 0;
      for (let at = 0; at < data.length; at += 4) if (corner.some((value, part) => Math.abs(data[at + part] - value) > 60)) drawn += 1;
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await exported.png.arrayBuffer()));
      return { width: bitmap.width, height: bitmap.height, corner: 'rgb(' + corner.join(', ') + ')', drawn, sha256: [...digest].map(byte => byte.toString(16).padStart(2, '0')).join('') };
    })()`);
    assert.ok(picture.width >= 2 * Math.floor(width) && picture.height >= 2 * Math.floor(height), `the PNG has at least twice the drawing's size: ${JSON.stringify(picture)}`);
    assert.equal(picture.corner, background, 'the PNG has the viewer\'s background');
    assert.ok(picture.drawn > 1_000, `the PNG shows the drawing on it: ${JSON.stringify(picture)}`);
    const svg = await evaluate(page, 'exported.svg');
    assert.doesNotMatch(svg, /var\(/, 'no color depends on this page');
    assert.ok(svg.includes(`background-color: ${background}`), 'the SVG has the viewer\'s background');

    // The real route, with a stand-in for macOS's save dialog. Any other system downloads the file.
    const { execFile } = childProcess, { platform } = process, file = path.join(fixture.directory, 'Übersicht 1 & 2.png');
    /** @type {any[]} */
    const dialogs = [];
    childProcess.execFile = (/** @type {any} */ command, /** @type {any} */ args, /** @type {any} */ options, /** @type {any} */ callback) => {
      if (command !== '/usr/bin/osascript') return execFile(command, args, options, callback);
      return dialogs.push(callback);
    };
    syncBuiltinESMExports();
    /** Click again and again, like an impatient user, until something happens. */
    const clickUntil = (/** @type {string} */ tool, /** @type {() => any} */ done, /** @type {string} */ what) => until(async () => {
      await evaluate(page, `${viewerTool(tool)}.click()`);
      return done();
    }, what);
    try {
      Object.defineProperty(process, 'platform', { value: 'darwin' });
      const started = Date.now();
      await clickUntil('Save as PNG', () => dialogs.length === 2, 'a new dialog while the first is still open');
      assert.ok(Date.now() - started > 900, 'not at once, because a double-click would open two');
      dialogs[0](null, '', '');
      dialogs[1](null, `${pathToFileURL(file)}\n`, '');
      await until(() => sha256(fs.readFileSync(file)) === picture.sha256, 'the chosen file gets the same PNG');
      Object.defineProperty(process, 'platform', { value: 'linux' });
      assert.equal(await clickUntil('Save as SVG', () => evaluate(page, `exported['diagram.svg']`), 'the download'), svg, 'the file holds the same SVG');
    } finally {
      Object.defineProperty(process, 'platform', { value: platform });
      childProcess.execFile = execFile;
      syncBuiltinESMExports();
    }

    await closeDiagram(page);
    assert.equal(await evaluate(page, `document.querySelector('[data-pack-reader]').open`), true, 'the pack document stays open');
  });
});

test('101 live changes: a theme keeps the drawing, a text size draws it again, text above an open diagram leaves it alone, and the page is free again when it breaks or disappears', {
  timeout: 240_000,
  concurrency: false,
}, async context => {
  if (!browserReady(context)) return;
  try {
    await withPackJourney(context, 'install', { name: '101-live' }, async ({ fixture, page }) => {
      const rest = 'One more paragraph.\n\n'.repeat(60), good = `${fence(DIAGRAMS.flowchart)}\n${rest}`;
      const drawing = `document.querySelector('.dude-mermaid svg')`;
      const label = (/** @type {string} */ name) => evaluate(page, `getComputedStyle([...${drawing}.querySelectorAll('text')].find(node => node.textContent === 'First step')).${name}`);
      await openPlan(page, fixture, good);
      await settledDiagrams(page, 1);
      await evaluate(page, `(() => { window.first = ${drawing}; })()`);
      const light = await label('fill');
      await viewport(page, 1200, 'dark');
      await settleFocusPaint(page);
      assert.notEqual(await label('fill'), light, 'the labels take the new color');
      assert.equal(await evaluate(page, `${drawing} === window.first`), true, 'without a new drawing');
      assert.equal(await label('fontSize'), '14px');
      await evaluate(page, `fetch('/api/canvas-preferences', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ textScale: 16 }) })
        .then(() => { window.dispatchEvent(new Event('focus')); })`);
      await until(async () => await label('fontSize') === '16px', 'labels in the new text size');

      /** As when Dude edits the plan while someone reads it. */
      const change = (/** @type {string} */ plan) => {
        writePlan(fixture, plan);
        fixture.provider.onEvent({ id: randomUUID(), type: 'session.idle', data: { aborted: false } });
      };
      let held;
      page.on('Fetch.requestPaused', event => { held = event; });
      await page.send('Fetch.enable', { patterns: [{ urlPattern: '*/assets/viewer.js' }] });
      await click(page, diagramButton(0));
      const { requestId } = await until(() => held, 'the viewer is requested');
      change(rest);
      await settledDiagrams(page, 0);
      await page.send('Fetch.continueRequest', { requestId });
      await evaluate(page, `import('/assets/viewer.js').then(() => undefined)`);
      assert.equal(await evaluate(page, `document.documentElement.style.overflow`), '', 'a diagram that is gone before the viewer arrives locks nothing');
      change(good);
      await settledDiagrams(page, 1);

      // Two paragraphs, because React could then move the diagram, and a moved viewer is no longer modal.
      await click(page, `document.querySelector('.dude-mermaid-group summary')`);
      await evaluate(page, `(() => { window.first = ${drawing}; })()`);
      await openDiagram(page);
      for (const above of ['Added above.\n\nAdded above.\n\n', '']) {
        change(`${above}${good}`);
        await until(() => evaluate(page, `document.body.textContent.includes('Added above.') === ${Boolean(above)}`), 'the plan is read again');
        assert.equal((await readViewer(page))?.covers, true, `the viewer stays open with the focus when text above ${above ? 'comes' : 'goes'}`);
      }
      await closeDiagram(page);
      assert.deepEqual(await evaluate(page, `[${drawing} === window.first, document.querySelector('.dude-mermaid-group details').open]`), [true, true], 'its drawing and its open source stay');

      const pane = `[...document.querySelectorAll('.dude-detail')].find(node => node.getClientRects().length)`;
      for (const [what, plan] of [['breaks', good.replace('A["First step"]', 'A[@first]')], ['disappears', rest]]) {
        await openDiagram(page);
        change(plan);
        await until(async () => !await readViewer(page), `the viewer closes when its diagram ${what}`);
        const top = await evaluate(page, `${pane}.scrollTop`);
        await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 500, y: 600, deltaX: 0, deltaY: 120 });
        await until(async () => await evaluate(page, `${pane}.scrollTop`) > top, `the page scrolls after its diagram ${what}`);
        change(good);
        await settledDiagrams(page, 1);
      }
    });
  } finally {
    fs.rmSync(PREFERENCE_FILE, { force: true });
  }
});

/* ------------------------------ 120: the Workbench map, and the viewer for Canvas's other diagrams */

/** Quotes, HTML, and nearly everything else that means something to Mermaid. */
const DIFFICULT = '"Quotes" #35; <b>tags</b> & [list] {map} | `code` %% end --> n0; @me :::done';

/** An idea with this title and these declared prerequisites. @param {string} root @param {number} number @param {string} title @param {number[]} before @param {string} [tasks] */
function linkedIdea(root, number, title, before, tasks) {
  const work = createIdea(root, number, `linked-${number}`, tasks ? 'defined' : 'draft', tasks), content = fs.readFileSync(path.join(root, work.ideaPath), 'utf8');
  write(root, work.ideaPath, content.replace(/^title: .*$/m, () => `title: "${title}"\ndepends-on: ${before.map(other => `linked-${other}`).join(', ')}`));
  return work;
}

/**
 * What a drawing shows: its headings, the words of each box, and its arrows. An arrow goes from the first word of one box to that of another, and can have words of its own.
 * @param {Cdp} page @param {string} place
 */
const readDrawing = (page, place) => evaluate(page, `(() => {
  const all = kind => [...document.querySelectorAll('${place} > .dude-viewer-stage > svg .pele-' + kind)];
  // A long text breaks into several lines.
  const words = node => { const lines = [...node.querySelectorAll('tspan')]; return (lines.length ? lines : [node]).map(line => line.textContent.trim()).join(' '); };
  const [boxes, headings, labels] = [all('node'), all('cluster-label'), all('edge-label')].map(nodes => new Map(nodes.map(node => [node.closest('[data-id]').dataset.id, words(node)])));
  const first = id => (boxes.get(id) ?? headings.get(id)).match(/[\\p{L}\\p{N}]+/u)[0];
  return { headings: [...headings.values()].sort(), boxes: [...boxes.values()].sort(), arrows: all('edge').map(({ dataset: { id } }) => {
    const [, from, to] = id.split('_');
    return first(from) + ' > ' + first(to) + (labels.has(id) ? ': ' + labels.get(id) : '');
  }).sort() };
})()`);
/** @param {string} words @param {string} place */
const drawnBox = (words, place) => `[...document.querySelectorAll('${place} > .dude-viewer-stage .pele-node')].find(node => node.textContent.includes('${words}'))`;
/** @param {Cdp} page @param {string} expression @returns {Promise<number[]>} */
const middle = (page, expression) => evaluate(page, `(() => { const { x, y, width, height } = ${expression}.getBoundingClientRect(); return [x + width / 2, y + height / 2]; })()`);
/** @param {Cdp} page @param {string} number */
const workItem = (page, number) => until(() => evaluate(page, `[...document.querySelectorAll('h1')].some(node => node.getClientRects().length && node.textContent.startsWith('${number}'))`), `work item ${number}`);
/** @param {string} group @param {string} text */
const choice = (group, text) => `[...document.querySelectorAll('[aria-label="${group}"] :is(button, [role="tab"])')].find(node => node.textContent.trim().startsWith('${text}'))`;

test('120 Workbench map: it shows every group, feature, and arrow, moves without opening anything, opens a feature by click or Enter, and keeps its place', {
  timeout: 240_000,
  concurrency: false,
}, async context => {
  if (!browserReady(context)) return;
  await withPackJourney(context, 'install', { name: '120-map' }, async ({ fixture, page, network }) => {
    const { root } = fixture, tasks = (/** @type {string} */ line) => `# Tasks\n\n- ${line}\n`;
    linkedIdea(root, 30, 'Shared start', [], tasks('[x] T001@a1111111 Finished.'));
    linkedIdea(root, 31, 'Under way', [30], tasks('[~] T001@a1111111 Started.'));
    linkedIdea(root, 32, DIFFICULT, [30], tasks('[!] T001@a1111111 Waits.\n  blocked-by: A decision'));
    linkedIdea(root, 33, 'Needs both', [31, 32]);
    for (const number of [34, 35, 36]) linkedIdea(root, number, 'Further to the right', [number - 1]);
    linkedIdea(root, 40, 'Another group', []);
    linkedIdea(root, 41, 'Its second item', [40]);
    await navigate(page, fixture, 1200);
    const loaded = () => network.map(({ path: file }) => file).filter(file => /\/(?:pele|viewer)\.js$/.test(file)).sort();
    assert.deepEqual(loaded(), [], 'the list needs no drawing code');

    const features = (/** @type {number} */ count) => until(() => evaluate(page, `document.querySelectorAll('.dude-map-view .pele-node').length === ${count}`), `${count} features on the map`);
    await click(page, choice('View', 'Map'));
    await features(9);
    assert.deepEqual(await readDrawing(page, '.dude-map-view'), {
      headings: ['030 Shared start and 6 linked items', '040 Another group and 1 linked item'],
      boxes: ['✓ 030 Shared start Completed · 1/1', '◉ 031 Under way In progress · 0/1', `✕ 032 ${DIFFICULT} Blocked · 0/1`, '○ 033 Needs both Captured', '○ 034 Further to the right Captured',
        '○ 035 Further to the right Captured', '○ 036 Further to the right Captured', '○ 040 Another group Captured', '○ 041 Its second item Captured'].sort(),
      arrows: ['030 > 031', '030 > 032', '031 > 033', '032 > 033', '033 > 034', '034 > 035', '035 > 036', '040 > 041'],
    });
    assert.deepEqual(await evaluate(page, `[...document.querySelectorAll('.dude-map-view [role="button"]')].slice(0, 4).map(node => node.getAttribute('aria-label'))`), [
      '030 Shared start, Completed · 1/1. Open work item.', '031 Under way, In progress · 0/1, after 030. Open work item.',
      `032 ${DIFFICULT}, Blocked · 0/1, after 030. Open work item.`, '033 Needs both, Captured, after 031 and 032. Open work item.',
    ]);

    /** Its corner and its zoom. @returns {Promise<number[]>} */
    const place = () => evaluate(page, `(() => { const drawing = document.querySelector('.dude-map-view > .dude-viewer-stage > svg'), { x, y, width } = drawing.getBoundingClientRect();
      return [Math.round(x), Math.round(y), Math.round(1000 * width / drawing.viewBox.baseVal.width) / 1000]; })()`);
    const feature = (/** @type {string} */ number) => drawnBox(number, '.dude-map-view'), back = () => click(page, `document.querySelector('[aria-label="Back to Workbench"]')`);
    const [left, top, zoom] = await place(), at = await middle(page, feature('030'));
    assert.ok(zoom >= 0.85, `the labels can be read at once: ${zoom}`);
    await mouse(page, at, [at[0] + 60, at[1] + 40]);
    await mouse(page, await middle(page, `document.querySelector('.dude-map-view .pele-cluster-label')`));
    const moved = [left + 60, top + 40, zoom];
    assert.deepEqual(await place(), moved, 'dragging a feature moves the map, and a click beside the features does nothing');
    await click(page, feature('031'));
    await workItem(page, '031');
    await back();
    await features(9);
    assert.deepEqual(await place(), moved, 'the map is where it was');
    assert.equal(await evaluate(page, `document.activeElement === ${feature('031')}`), true, 'with the focus on the feature');
    linkedIdea(root, 42, 'Written meanwhile', [41]);
    fixture.provider.onEvent({ id: randomUUID(), type: 'session.idle', data: { aborted: false } });
    await features(10);
    assert.deepEqual(await place(), moved, 'also after new data');

    const pointer = await middle(page, feature('031'));
    await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: pointer[0], y: pointer[1], deltaX: 0, deltaY: -120 });
    await until(async () => Math.abs((await place())[2] / zoom - 1.1) < 2e-3, 'a wheel notch zooms 1.1 times');
    assert.ok((await middle(page, feature('031'))).every((value, axis) => Math.abs(value - pointer[axis]) < 1), 'around the pointer');
    const tool = (/** @type {string} */ label) => `document.querySelector('.dude-map-view [aria-label="${label}"]')`;
    /** In the frame, above the toolbar. */
    const inView = (/** @type {string} */ expression) => evaluate(page, `(() => { const [frame, tools] = ['.dude-map', '.dude-map-view > .dude-viewer-toolbar'].map(name => document.querySelector(name).getBoundingClientRect()), box = ${expression}.getBoundingClientRect();
      return box.left >= frame.left && box.right <= frame.right && box.top >= frame.top && box.bottom <= tools.top; })()`);
    await click(page, tool('Fit to screen'));
    assert.equal(await inView(`document.querySelector('.dude-map-view > .dude-viewer-stage > svg')`), true, 'Fit to screen shows everything');
    for (let step = 0; step < 6; step += 1) await click(page, tool('Zoom in'));
    assert.equal(await inView(feature('036')), false);
    await evaluate(page, `${diagramButton(0)}.focus()`);
    for (let stop = 0; stop < 7; stop += 1) await press(page, 'Tab');
    assert.equal(await evaluate(page, `document.activeElement === ${feature('036')} && Boolean(document.querySelector('.dude-map-ring'))`), true, 'Tab reaches the feature and marks it');
    assert.equal(await inView(feature('036')), true, 'and brings it into view');
    await press(page, 'Enter');
    await workItem(page, '036');

    await back();
    await features(10);
    await openDiagram(page);
    assert.deepEqual(await readDrawing(page, '.dude-viewer'), await readDrawing(page, '.dude-map-view'), 'the whole window shows the same');
    assert.equal(await evaluate(page, `document.querySelectorAll('.dude-viewer svg [tabindex]').length`), 0, 'its boxes take no focus');
    const from = await middle(page, drawnBox('041', '.dude-viewer'));
    await mouse(page, from, [from[0] - 50, from[1] - 50]);
    assert.ok(await readViewer(page), 'dragging closes nothing');
    await click(page, drawnBox('041', '.dude-viewer'));
    await workItem(page, '041');
    assert.equal(await readViewer(page), null);
    assert.deepEqual(loaded(), ['/assets/pele.js', '/assets/viewer.js'], 'each file loads once');
  });
});

test('120 viewer: prerequisites, task flow with its filter, design loop, and team map show the boxes and arrows of the page, and a click on a box does the same as there', {
  timeout: 240_000,
  concurrency: false,
}, async context => {
  if (!browserReady(context)) return;
  await withPackJourney(context, 'install', { name: '120-viewer' }, async ({ fixture, page }) => {
    const { root } = fixture;
    linkedIdea(root, 29, 'Comes first', []);
    const work = linkedIdea(root, 30, 'In the middle', [29], ['# Tasks', '', '## Phase 1: Prepare', '', '- [x] T001@a1111111 Prepare it', '- [~] T002@b2222222 Draw "it" & <b>more</b> [now]', '  deps: T001@a1111111', '',
      '## Phase 2: Finish', '', '- [ ] T003@c3333333 Check it', '  deps: T002@b2222222', '- [!] T004@d4444444 Ship it', '  deps: T002@b2222222', '  blocked-by: A decision', '- [ ] T005@e5555555 Tell people', '  deps: T003@c3333333', ''].join('\n'));
    linkedIdea(root, 31, DIFFICULT, [30]);
    createPreview(root, /** @type {{ ideaPath: string, specPath: string }} */ (work));
    write(root, '.github/agents/dude.agent.md', '---\nname: Dude\ndescription: Coordinates.\n---\n# Dude\n');
    write(root, '.github/agents/dude-reviewer.agent.md', '---\nname: Reviewer\ndescription: Reviews.\n---\n# Reviewer\n');
    await navigate(page, fixture, 1200);

    /** Open the diagram of this page and compare the two. @param {string[]} arrows the only ones it may have */
    const compare = async arrows => {
      /** The words on the page. A state is a picture there and a symbol in the drawing. */
      const { count, ...shown } = await until(async () => {
        const now = await evaluate(page, `(() => {
          const page = [...document.querySelectorAll('.dude-dag')].find(node => node.getClientRects().length), text = node => node?.textContent.trim();
          const symbols = { done: '✓', up: '○', cur: '◉', blk: '✕', gate: '!' };
          return { count: page.querySelectorAll('.dude-dag-edges path[data-e]').length, headings: [...page.querySelectorAll('.dude-dag-head > :first-child, .dude-band > p')].map(text).sort(),
            boxes: [...page.querySelectorAll('.dude-dag-node')].map(node => [node.querySelector('.dude-glyph') && symbols[node.dataset.k], text(node.querySelector('.dude-dag-label')), text(node.querySelector('.dude-dag-sub'))].filter(Boolean).join(' ')).sort() };
        })()`);
        return now.count === arrows.length && now;
      }, `${arrows.length} arrows on the page`);
      await openDiagram(page);
      assert.deepEqual(await readDrawing(page, '.dude-viewer'), { ...shown, arrows: arrows.sort() });
      return shown.boxes;
    };
    /** @param {string} words */
    const pick = async words => {
      await click(page, drawnBox(words, '.dude-viewer'));
      await until(async () => !await readViewer(page), 'the viewer closes');
    };
    /** It only closed: the same page, and the focus on the button. */
    const unchanged = async () => {
      await workItem(page, '030');
      assert.equal(await evaluate(page, `document.activeElement === ${diagramButton(0)}`), true);
    };

    await click(page, `document.querySelector('[data-work-path="${work.ideaPath}"]')`);
    const around = await compare(['029 > 030', '030 > 031']);
    assert.ok(around.includes(`○ 031 ${DIFFICULT} Captured`), JSON.stringify(around));
    await pick('030 In the middle');
    await unchanged();
    await openDiagram(page);
    await pick('031 ');
    await workItem(page, '031');

    await click(page, `document.querySelector('[aria-label="Back to Workbench"]')`);
    await click(page, `document.querySelector('[data-work-path="${work.ideaPath}"]')`);
    await click(page, choice('Work item views', 'Tasks'));
    await click(page, choice('Task view', 'Flow'));
    assert.equal((await compare(['T001 > T002', 'T002 > T003', 'T002 > T004', 'T003 > T005'])).length, 5);
    await closeDiagram(page);
    await click(page, choice('Filter tasks by status', 'Open'));
    assert.equal((await compare(['T003 > T005'])).length, 2, 'a filtered task stays away');
    await pick('T005');
    await until(() => evaluate(page, `[...document.querySelectorAll('h2, h3')].some(node => node.textContent.startsWith('T005@e5555555'))`), 'the details of the task');

    await click(page, choice('Work item views', 'Design'));
    await compare(['Exploring > Proposed', 'Proposed > Review', 'Review > Approved', 'Review > Proposed: revise', 'Approved > Proposed: design-gap reopens']);
    await pick('Approved');
    await unchanged();

    await clickRailTab(page, 'specialists');
    await compare(['You > Dude', 'Dude > Core', 'Dude > Pack', 'Dude > Local']);
    await pick('Reviewer');
    await until(() => evaluate(page, `[...document.querySelectorAll('h2')].some(node => node.getClientRects().length && node.textContent.trim() === 'Reviewer')`), 'the profile of the specialist');
  });
});

/* ------------------------------ 121: express shipping in the Ship dialog */

test('121 Ship dialog: with the keyboard alone, express shipping sends what is still allowed, and a cancel brings back the full path and all three checkboxes', {
  timeout: 120_000,
  concurrency: false,
}, async context => {
  if (!browserReady(context)) return;
  await withPackJourney(context, 'install', { name: '121-ship' }, async ({ fixture, page, network }) => {
    const LOOK = 'change how something looks', SCREEN = 'add or rearrange a screen', ARCHITECTURE = 'change the architecture, a public interface, or stored data';
    /** Tab until this is true for the focused element. @param {string} expected */
    const tabTo = async expected => {
      const reached = () => evaluate(page, `(node => ${expected})(document.activeElement)`);
      for (let stop = 0; stop < 60 && !await reached(); stop += 1) await press(page, 'Tab');
      assert.equal(await reached(), true, `Tab reaches ${expected}`);
    };
    const onButton = (/** @type {string} */ words) => `node.localName === 'button' && node.textContent.trim() === '${words}'`;
    /** Wait until exactly these are selected in the dialog, or until it is closed. @param {string[] | null} expected */
    const shows = expected => until(async () => isDeepStrictEqual(await evaluate(page, `(() => { const dialog = document.querySelector('dialog[open]');
      return dialog && [...dialog.querySelectorAll('[aria-checked="true"]')].map(node => node.parentElement.querySelector('label').firstChild.textContent); })()`), expected), `the dialog with ${expected}`);
    const chooseExpress = async () => {
      await press(page, 'Enter');
      await shows(['Full path']);
      await press(page, 'ArrowDown');
      await shows(['Express shipping', LOOK, SCREEN, ARCHITECTURE]);
    };
    const deselect = async (/** @type {string} */ words) => {
      await tabTo(`node.role === 'checkbox' && node.parentElement.textContent === '${words}'`);
      await press(page, ' ', 'Space');
    };

    await tabTo(`node.matches('[data-work-path]')`);
    await press(page, 'Enter');
    await until(() => evaluate(page, `[...document.querySelectorAll('.dude-status-card button')].some(node => node.textContent === 'Ship' && node.ariaDisabled !== 'true')`), 'the work item');
    await tabTo(onButton('Ship'));
    await chooseExpress();
    await deselect(LOOK);
    await shows(['Express shipping', SCREEN, ARCHITECTURE]);
    await tabTo(onButton('Cancel'));
    await press(page, 'Enter');
    await shows(null);
    // Canvas hears of it in the next frame. A person needs longer than that for the next key.
    await evaluate(page, `new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))`);

    await chooseExpress();
    await deselect(SCREEN);
    await shows(['Express shipping', LOOK, ARCHITECTURE]);
    await tabTo(onButton('Ship'));
    await press(page, 'Enter');
    await visible(page, 'Ship: sent to Dude');
    const { kind, ideaPath, specPath } = fixture.work, body = { action: 'ship', target: { kind, ideaPath, specPath }, confirmed: true, express: { allow: ['look', 'architecture'] } };
    assert.deepEqual(network.filter(request => request.path === '/api/actions/lifecycle').map(request => request.body), [body], 'only the second one was sent');
    assert.deepEqual(await evaluate(page, `JSON.parse(document.querySelector('.dude-status-card pre').textContent)`), body, 'and Session prompt shows it');
  });
});

/*
 * 113: Dude's `Next:` as a card. These are the real next steps from T001's tests in src/extensions/dude/needs-you.test.mjs.
 */
const REVIEW_IDEA = '.dude/ideas/100-canvas-interactive-review.md', MAP_IDEA = '.dude/ideas/120-canvas-diagram-viewer.md', EXPRESS_IDEA = '.dude/ideas/121-canvas-direct-fix.md';
const NEXT_STEPS = {
  testing: { kind: 'note', title: 'Testing is running', ideaPath: REVIEW_IDEA, steps: ['Testing', 'Fixes, all in one pass', 'Testing and review again'] },
  restart: { kind: 'note', title: 'Restart the Copilot app to see the new map', ideaPath: MAP_IDEA, why: 'Canvas loads new code only when the app starts.' },
  councils: { kind: 'decision', title: 'Split off the councils as an idea of their own?', ideaPath: EXPRESS_IDEA, why: 'They have become a feature of their own.', answers: [
    { label: 'Split them off', detail: '121 starts with one agent, and you get express shipping sooner.', suggested: true },
    { label: 'Keep them in 121', detail: 'Express shipping starts with councils, but you get it later.' }] },
  rule: { kind: 'decision', title: 'Add a missing rule to the design pack?', answers: [{ label: 'Add it', suggested: true }, { label: 'Leave it out' }],
    why: 'This project tells Dude to offer every mockup in Review. Projects that install the pack don\'t get that rule.' },
  writing: { kind: 'decision', title: 'Change three writing rules?', why: 'My replies broke rules that Dude already has. These three could be clearer.', effect: 'change', items: [
    { text: 'Progress notes', detail: 'only when you need one, and written as carefully as a reply' },
    { text: '`Action:`, `Updated:`, and the closing block', detail: 'only in Work and Ship runs' },
    { text: 'Length of a reply', detail: 'about 150 words instead of “concise”' }], answers: [{ label: 'Change all three', suggested: true }],
    a2ui: { version: '1.0', surfaceId: 'writing_rules', dataModel: { rules: [], length: [] }, components: [
      { id: 'root', component: 'Column', children: ['rules', 'length', 'buttons'] },
      { id: 'rules', component: 'ChoicePicker', variant: 'multipleSelection', label: 'Change these rules', value: { path: '/rules' }, options: [
        { value: 'notes', label: 'Progress notes: only when you need one' }, { value: 'lines', label: 'The closing block: only in Work and Ship runs' }] },
      { id: 'length', component: 'ChoicePicker', variant: 'mutuallyExclusive', label: 'How long may a reply be?', value: { path: '/length' }, options: [
        { value: '150', label: 'About 150 words' }, { value: '250', label: 'About 250 words' }] },
      { id: 'buttons', component: 'Row', children: ['own', 'keep'] },
      { id: 'own', component: 'Button', child: 'own_label', action: { event: { name: 'use_my_choices', context: { rules: { path: '/rules' }, length: { path: '/length' } } } } },
      { id: 'own_label', component: 'Text', text: 'Send my choices' },
      { id: 'keep', component: 'Button', child: 'keep_label', action: { event: { name: 'change_nothing' } } },
      { id: 'keep_label', component: 'Text', text: 'Change nothing' }] } },
  merge: { kind: 'decision', title: 'Put the change to the design pack into `main`?', why: 'Four changed files are only on this computer.', steps: ['This computer', 'GitHub', '`main`'],
    answers: [{ label: 'Yes, up to the merge', suggested: true }, { label: 'Only commit it' }] },
  build: { kind: 'new_work', title: 'What should we build next?', answers: [{ label: 'Refresh the packs first' }],
    why: 'Your code is up to date. Only the `writing` and `release` packs are older than their sources.' },
  questions: { kind: 'open_questions', title: 'Three open questions about express shipping', ideaPath: EXPRESS_IDEA,
    why: 'They decide who answers in your place, and what happens if the work needs more than you allowed.' },
  define: { kind: 'next_stage', title: '121 is ready to be defined', ideaPath: EXPRESS_IDEA, why: 'All its questions are answered.',
    answers: [{ label: 'Define', detail: 'I write its spec and its tasks, and then you can read them.' }] },
  map: { kind: 'try', title: 'Try the new map in the app', ideaPath: MAP_IDEA, why: 'I tested it in the app\'s browser engine, but not in the app itself.',
    steps: ['Restart the Copilot app.', 'Open Canvas in this session, and select **Map** on the Workbench page.', 'Drag the map, zoom it, and select a feature.'] },
};
const EXPRESS_QUESTIONS = [
  [4, 'What should Dude do when the work needs more than the user selected?', 'At the start, Dude says so and asks. After that, it does only what the boxes allow.'],
  [5, 'Who decides in express shipping when Dude would normally ask the user?', 'The Reviewer, an agent that didn\'t write what it judges.'],
  [6, 'Does express shipping leave out the spec and the mockup?', 'Dude decides for each item.'],
];
/** The three ideas that these next steps belong to. 120 has a definition, and 121 has open questions. @param {string} root */
function writeNextIdeas(root) {
  createIdea(root, 100, 'canvas-interactive-review');
  const map = /** @type {{kind:'feature',ideaPath:string,specPath:string}} */ (createIdea(root, 120, 'canvas-diagram-viewer', 'defined'));
  createIdea(root, 121, 'canvas-direct-fix');
  fs.appendFileSync(path.join(root, EXPRESS_IDEA), ['', '## Open Questions', '', '3. What if the fix changes how something looks?', '   Answer: The user chooses.',
    ...EXPRESS_QUESTIONS.flatMap(([number, prompt, recommendation]) => [`${number}. ${prompt}`, `   Recommendation: ${recommendation}`, '   Answer:']), ''].join('\n'));
  return map;
}
/** Dude passes on its next step at the end of a reply. @param {any} fixture @param {object|null} next */
async function passNext(fixture, next) {
  const result = await fixture.provider.tool.handler({ op: 'next', next },
    { sessionId: fixture.session.sessionId, toolName: 'dude_needs_you', toolCallId: randomUUID(), signal: new AbortController().signal });
  assert.match(result.textResultForLlm, /"status":"(?:shown|removed)"/);
}
/** What the card on the page says, from top to bottom. Its lists are what a screen reader gets, too. @param {Cdp} page */
const readCard = page => evaluate(page, `(() => {
  const card = document.querySelector('[role="tabpanel"]:not([hidden]) > .dude-next');
  if (!card) return null;
  const words = node => node.innerText.replace(/\\s+/g, ' ').replaceAll(' ,', ',').trim(), marked = node => words(node) + (node.querySelector('[aria-checked="true"]') ? ' (chosen)' : node.ariaDisabled === 'true' ? ' (waits)' : '');
  const all = (selector, say = words) => [...card.querySelectorAll(selector)].filter(node => node.getClientRects().length).map(say);
  const list = card.querySelector('.dude-next-list[aria-label]');
  return { kind: all('.dude-next-kind')[0], title: all('.dude-next-title')[0], why: all(':scope > .dude-markdown')[0], track: all('.dude-track > li'), list: all('.dude-next-list > li'), sign: list ? list.ariaLabel + ', ' + list.querySelector('svg').classList[1] : undefined,
    steps: all('.dude-next-steps > li'), picture: all('.dude-next-picture').length, warning: all('.dude-notice')[0], tiles: all('.dude-next-tile'),
    choices: all('.dude-next-choice label', marked), detail: all(':scope > .dude-rqa-choice-desc')[0], buttons: all('.dude-next-answers button', marked), primary: all('[data-variant="default"]'), sent: all('.dude-next-sent')[0] };
})()`);
/** Wait until the card says all of this. What's left out here is empty there. @param {Cdp} page @param {Record<string, any>|null} expected */
async function showsCard(page, expected) {
  const whole = expected && { track: [], list: [], steps: [], picture: 0, tiles: [], choices: [], buttons: [], primary: [], ...expected };
  /** @type {any} */
  let seen;
  await until(async () => { seen = await readCard(page); return isDeepStrictEqual(seen, whole); }, `the card "${expected?.title ?? expected?.sent}"`).catch(() => assert.deepEqual(seen, whole));
}
const OWN = 'Write my own answer', OUTDATED = 'This question is outdated or already answered. Nothing was sent.';
// 127: Two or more answers are a choice, and one button sends it. None is chosen at first, also not the suggestion.
const WAITS = { buttons: ['Send answer (waits)'], primary: ['Send answer'] };
const COUNCILS = { kind: 'Decide 121 canvas direct fix', title: NEXT_STEPS.councils.title, why: NEXT_STEPS.councils.why, choices: [
  'Split them off Suggested 121 starts with one agent, and you get express shipping sooner.',
  'Keep them in 121 Express shipping starts with councils, but you get it later.', OWN], ...WAITS };
const RULE = { kind: 'Decide', title: NEXT_STEPS.rule.title, why: NEXT_STEPS.rule.why, choices: ['Add it Suggested', 'Leave it out', OWN], ...WAITS };
/**
 * The same card with this answer chosen. If it needs a text, its field is right below it, and the button waits for the text.
 * @param {Record<string, any>} card @param {number} at @param {string} [field] @param {string} [typed]
 */
const chosen = ({ choices, buttons, ...card }, at, field, typed) => ({ ...card,
  choices: choices.flatMap((/** @type {string} */ words, /** @type {number} */ i) => (i !== at ? words : field ? [`${words} (chosen)`, field] : `${words} (chosen)`)),
  buttons: [field && !typed ? 'Send answer (waits)' : 'Send answer', ...buttons.slice(1)] });
/** The line of an answer in the choice. @param {string} words */
const line = words => `[...document.querySelectorAll('.dude-rqa-choice')].find(node => node.innerText.trim().startsWith(${JSON.stringify(words)}))`;

test('113 card: with the keyboard alone, a decision appears while the user types and is answered, and an answer to a card that was just replaced sends nothing and keeps the text', {
  timeout: 120_000,
  concurrency: false,
}, async context => {
  if (!browserReady(context)) return;
  await withPackJourney(context, 'install', { name: '113-card' }, async ({ fixture, page }) => {
    /** Tab until this is true for the focused element. @param {string} expected @param {boolean} [back] */
    const tabTo = async (expected, back) => {
      const reached = () => evaluate(page, `(node => ${expected})(document.activeElement)`);
      for (let stop = 0; stop < 60 && !await reached(); stop += 1) await press(page, 'Tab', 'Tab', back ? 8 : 0);
      assert.equal(await reached(), true, `Tab reaches ${expected}`);
    };
    const onButton = (/** @type {string} */ words) => `node.closest('.dude-next') && node.innerText.trim().startsWith('${words}')`;
    const onChoice = (/** @type {string} */ words) => `node.role === 'radio' && node.closest('label').innerText.trim().startsWith('${words}')`;
    const focused = () => evaluate(page, `document.activeElement.innerText.replace(/\\s+/g, ' ').trim()`);
    const typed = () => evaluate(page, `document.activeElement.value`);
    const type = (/** @type {string} */ text) => page.send('Input.insertText', { text });
    /** Dude replaces the card while the answer is on its way. @param {object} newer */
    const replaceMeanwhile = async newer => {
      /** @type {any} */
      let paused = null;
      page.on('Fetch.requestPaused', event => { paused = event; });
      await page.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/needs-you/next', requestStage: 'Request' }] });
      await press(page, 'Enter');
      await until(() => paused, 'the answer on its way');
      await passNext(fixture, newer);
      await page.send('Fetch.continueRequest', { requestId: paused.requestId });
      await page.send('Fetch.disable');
    };

    writeNextIdeas(fixture.root);
    await tabTo(`node.matches('.dude-workbench input')`);
    await type('Ship');
    await passNext(fixture, NEXT_STEPS.councils);
    await showsCard(page, COUNCILS);
    assert.equal(await typed(), 'Ship', 'the focus stays where the user types');
    assert.equal(await evaluate(page, `document.querySelector('[data-next-status][role="status"]').innerText`), `Decide: ${NEXT_STEPS.councils.title}`, 'a screen reader says it');

    const { nodes } = await page.send('Accessibility.getFullAXTree');
    assert.deepEqual(nodes.filter((/** @type {any} */ { role }) => /^radio/.test(role?.value)).map((/** @type {any} */ { role, name, description }) => [role.value, name.value, description?.value]), [
      ['radiogroup', COUNCILS.title, undefined], ['radio', 'Split them off Suggested', NEXT_STEPS.councils.answers[0].detail],
      ['radio', 'Keep them in 121', NEXT_STEPS.councils.answers[1].detail], ['radio', OWN, undefined]]);

    // The arrow keys change the choice, and the focus stays there. Tab leads into the text field. There, they move in the text, and coming back selects nothing.
    const text = 'Keep them, but show one agent first.';
    await tabTo(onChoice('Split them off'), true);
    await press(page, 'ArrowUp');
    await press(page, ' ', 'Space');
    await showsCard(page, chosen(COUNCILS, 2, 'Your answer'));
    assert.equal(await evaluate(page, `new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))).then(() => (node => ${onChoice(OWN)})(document.activeElement))`), true, 'the focus stays on the choice');
    await press(page, 'Tab');
    await type(text.slice(0, 10));
    await press(page, 'ArrowRight');
    await press(page, 'Tab', 'Tab', 8);
    await press(page, 'Tab');
    await type(text.slice(10));
    await passNext(fixture, NEXT_STEPS.councils);
    await showsCard(page, chosen(COUNCILS, 2, 'Your answer', text));
    await tabTo(onButton('Send answer'));
    await replaceMeanwhile(NEXT_STEPS.rule);
    await showsCard(page, { ...chosen(COUNCILS, 2, 'Your answer'), buttons: ['Send answer (waits)', 'Cancel'], warning: OUTDATED });
    assert.deepEqual(await evaluate(page, `(() => { const card = document.querySelector('.dude-next'), [warning, send] = ['.dude-notice', '.dude-next-answers button'].map(part => card.querySelector(part));
      return [card.querySelector('textarea').value, warning.getBoundingClientRect().bottom <= send.getBoundingClientRect().top]; })()`), [text, true]);

    await tabTo(onButton('Cancel'));
    await press(page, 'Enter');
    await showsCard(page, RULE);
    assert.equal(await focused(), RULE.title);
    await tabTo(onChoice('Add it'));
    await press(page, ' ', 'Space');
    await showsCard(page, chosen(RULE, 0));
    await tabTo(onButton('Send answer'));
    await replaceMeanwhile(NEXT_STEPS.councils);
    await showsCard(page, { ...COUNCILS, warning: `${RULE.title} ${OUTDATED}` });
    assert.equal(await focused(), `${RULE.title} ${OUTDATED}`, 'the reason takes the place of the button');

    await tabTo(onChoice('Split them off'));
    await press(page, ' ', 'Space');
    await showsCard(page, { ...chosen(COUNCILS, 0), warning: `${RULE.title} ${OUTDATED}` });
    assert.deepEqual(fixture.sends, [], 'a choice alone sends nothing');
    await tabTo(onButton('Send answer'));
    await press(page, 'Enter');
    await showsCard(page, { sent: 'Sent to Dude: Split them off Dude is working on it.' });
    assert.equal(await focused(), 'Sent to Dude: Split them off Dude is working on it.');
    assert.deepEqual(fixture.sends, [{ mode: 'immediate', displayPrompt: '"Split them off"',
      prompt: `The user answered "${COUNCILS.title}" (${EXPRESS_IDEA}) in Canvas: "Split them off".` }]);
    fixture.provider.onEvent({ id: randomUUID(), type: 'assistant.idle', data: {} });
    await showsCard(page, null);
  });
});

test('113 card: every other kind has its word, its visual part, and a main button that answers or opens the right place', {
  timeout: 180_000,
  concurrency: false,
}, async context => {
  if (!browserReady(context)) return;
  await withPackJourney(context, 'install', { name: '113-kinds' }, async ({ fixture, page }) => {
    const { root, sends } = fixture, map = writeNextIdeas(root);
    const answer = () => sends.at(-1)?.displayPrompt, inCard = (/** @type {string} */ words) => `[...document.querySelectorAll('.dude-next button')].find(node => node.innerText.trim() === ${JSON.stringify(words)} && node.getClientRects().length)`;
    const heading = () => evaluate(page, `document.querySelector('[role="tabpanel"]:not([hidden]) h1')?.innerText ?? document.querySelector('.dude-topbar h1').innerText`);
    const answers = async (/** @type {string} */ words, value = words) => {
      await click(page, inCard(words));
      await showsCard(page, { sent: `Sent to Dude: ${value} Dude is working on it.` });
    };
    const toWorkbench = () => clickRailTab(page, 'overview');

    await passNext(fixture, NEXT_STEPS.testing);
    await showsCard(page, { kind: 'Nothing to do now 100 canvas interactive review', title: 'Testing is running',
      track: ['Testing Now', 'Fixes, all in one pass, Upcoming', 'Testing and review again, Upcoming'], buttons: ['Got it'] });
    await click(page, inCard('Got it'));
    await showsCard(page, null);
    await passNext(fixture, NEXT_STEPS.restart);
    await showsCard(page, { kind: 'Good to know 120 canvas diagram viewer', title: NEXT_STEPS.restart.title, why: NEXT_STEPS.restart.why, buttons: ['Got it'] });
    assert.deepEqual(await evaluate(page, `document.querySelector('.dude-inbox-chip').ariaLabel`), 'Inbox, 0 open requests, 0 blocking', 'a note is no message');

    await passNext(fixture, NEXT_STEPS.merge);
    const merge = { kind: 'Decide', title: 'Put the change to the design pack into main?', why: NEXT_STEPS.merge.why, track: ['This computer Now', 'GitHub, Upcoming', 'main, Upcoming'],
      choices: ['Yes, up to the merge Suggested', 'Only commit it', OWN], ...WAITS };
    await showsCard(page, merge);
    // The list in Inbox shows the code in a title, too, and a screen reader doesn't hear the backticks.
    await clickRailTab(page, 'needs');
    assert.deepEqual(await until(() => evaluate(page, `(row => row && [...row.querySelectorAll('code')].map(node => node.innerText).concat(row.nextElementSibling.ariaLabel, document.querySelector('[data-next-status]').innerText))(document.querySelector('[data-request-key]'))`), 'the message in Inbox'),
      ['main', 'Mark as read: Put the change to the design pack into main?', 'Decide: Put the change to the design pack into main?']);
    await toWorkbench();
    // With the mouse, the cursor goes right into the text field of a choice.
    await click(page, line('Only commit it'));
    await showsCard(page, chosen(merge, 1));
    await click(page, line(OWN));
    await showsCard(page, chosen(merge, 2, 'Your answer'));
    await until(() => evaluate(page, `document.activeElement === ${field('Your answer')}`), 'the cursor in the text field');
    assert.deepEqual(sends, [], 'a choice alone sends nothing');
    await page.send('Input.insertText', { text: 'Only push it.' });
    await answers('Send answer', 'Only push it.');
    assert.equal(answer(), 'Only push it.');

    // New work: what the user has typed in one way stays when the card opens another.
    await click(page, `document.querySelector('[aria-label="New work"]')`);
    await fill(page, field('Describe the work'), 'Show the weather in Canvas.');
    await toWorkbench();
    await passNext(fixture, NEXT_STEPS.build);
    await showsCard(page, { kind: 'Start new work', title: NEXT_STEPS.build.title, why: 'Your code is up to date. Only the writing and release packs are older than their sources.',
      tiles: ['Describe work', 'GitHub issue', 'Report a problem'], buttons: ['Refresh the packs first'] });
    const way = () => evaluate(page, `document.querySelector('[data-new-work]')?.dataset.newWorkMode`);
    for (const [words, mode] of [['Report a problem', 'problem'], ['GitHub issue', 'github'], ['Describe work', 'describe']]) {
      await click(page, inCard(words));
      await until(async () => await way() === mode, `New work with ${words}`);
    }
    assert.equal(await evaluate(page, `(${field('Describe the work')}).value`), 'Show the weather in Canvas.');

    await toWorkbench();
    await passNext(fixture, NEXT_STEPS.questions);
    const questions = { kind: 'Answer questions 121 canvas direct fix', title: NEXT_STEPS.questions.title, why: NEXT_STEPS.questions.why,
      list: EXPRESS_QUESTIONS.map(([number, prompt, recommendation]) => `Q${number} ${prompt} Recommended: ${recommendation}`), buttons: ['Answer the questions', 'Use the recommendations', OWN], primary: ['Answer the questions'] };
    await showsCard(page, questions);
    await click(page, inCard('Answer the questions'));
    await until(() => evaluate(page, `document.activeElement.dataset.bqQuestion === '4'`), 'the first open question on the page of 121');
    assert.equal(await heading(), '121 canvas direct fix');
    // After a restart, Canvas knows 121 already and reads it again. The focus waits for that, or it would be lost.
    await navigate(page, fixture);
    await showsCard(page, questions);
    await evaluate(page, `window.stops = []; document.addEventListener('focusin', ({ target }) => stops.push(target.dataset.bqQuestion ?? target.localName))`);
    await click(page, inCard('Answer the questions'));
    await until(() => evaluate(page, `stops.at(-1) === '4'`), 'the first open question again');
    assert.deepEqual(await evaluate(page, `stops.slice(-2)`), ['h1', '4']);
    await answers('Use the recommendations');

    await passNext(fixture, NEXT_STEPS.define);
    await showsCard(page, { kind: 'Next stage 121 canvas direct fix', title: NEXT_STEPS.define.title, why: NEXT_STEPS.define.why,
      track: ['Captured, Done', 'Defined Next', 'Execution, Upcoming', 'Completed, Upcoming'], detail: NEXT_STEPS.define.answers[0].detail, buttons: ['Define', 'Ship', OWN], primary: ['Define'] });
    assert.equal(await evaluate(page, describedText(inCard('Define'))), NEXT_STEPS.define.answers[0].detail, 'a screen reader reads it with the button');
    await click(page, inCard('Ship'));
    await until(() => evaluate(page, `document.querySelector('dialog[open] h2')?.innerText === 'Ship'`), 'the Ship dialog on the page of 121');
    await press(page, 'Escape');
    await answers('Define');

    // An answer that needs a text, and one that didn't arrive.
    await toWorkbench();
    await passNext(fixture, NEXT_STEPS.map);
    const tryIt = { kind: 'Try it out 120 canvas diagram viewer', title: NEXT_STEPS.map.title, why: NEXT_STEPS.map.why,
      steps: ['Restart the Copilot app.', 'Open Canvas in this session, and select Map on the Workbench page.', 'Drag the map, zoom it, and select a feature.'],
      choices: ['It works', 'Something is wrong', OWN], ...WAITS };
    await showsCard(page, tryIt);
    await click(page, line('Something is wrong'));
    await showsCard(page, chosen(tryIt, 1, 'What is wrong?'));
    // The user answers in chat instead. A choice without a text doesn't keep Dude's next card away.
    await passNext(fixture, NEXT_STEPS.rule);
    await showsCard(page, RULE);
    await click(page, line('Leave it out'));
    await showsCard(page, chosen(RULE, 1));
    await passNext(fixture, NEXT_STEPS.map);
    await showsCard(page, tryIt);
    await click(page, line('Something is wrong'));
    await fill(page, field('What is wrong?'), 'The map stays empty.');
    const { send } = fixture.session;
    fixture.session.send = async () => { throw new Error('offline'); };
    await click(page, inCard('Send answer'));
    await showsCard(page, { ...chosen(tryIt, 1, 'What is wrong?', 'The map stays empty.'),
      warning: 'Canvas couldn\'t confirm that Dude got your answer. Check the chat before you send it again.' });
    fixture.session.send = send;
    await answers('Send answer', 'Something is wrong: The map stays empty.');
    assert.equal(answer(), '"Something is wrong"\nThe map stays empty.');

    // A form is on the page of its message in Inbox. Its buttons send it, and the text alone is an answer, too.
    await passNext(fixture, NEXT_STEPS.writing);
    await showsCard(page, { kind: 'Decide', title: NEXT_STEPS.writing.title, why: NEXT_STEPS.writing.why, sign: 'To change, lucide-pencil',
      list: ['Progress notes: only when you need one, and written as carefully as a reply', 'Action:, Updated:, and the closing block: only in Work and Ship runs', 'Length of a reply: about 150 words instead of “concise”'],
      buttons: ['Change all three', 'Choose in a form', OWN], primary: ['Change all three'] });
    await click(page, inCard('Choose in a form'));
    await until(async () => await heading() === NEXT_STEPS.writing.title, 'the form in Inbox');
    const inForm = () => evaluate(page, `({ kind: document.querySelector('.dude-next-kind').innerText, buttons: [...document.querySelectorAll('#dude-panel-needs .dude-next-message button')].filter(node => node.getClientRects().length)
      .map(node => node.innerText.trim()).filter(Boolean), folded: [...document.querySelectorAll('.dude-next-more > details:not([open]) > summary')].map(node => node.innerText.trim()) })`);
    assert.deepEqual(await inForm(), { kind: 'Decide', buttons: ['Send my choices', 'Change nothing'], folded: ['Add a note or write your own answer', 'Technical details'] });
    await click(page, `[...document.querySelectorAll('.dude-a2ui-opt')].find(node => node.textContent.includes('About 250 words'))`);
    await click(page, `document.querySelector('.dude-sinote > summary')`);
    await until(() => evaluate(page, `(${button('Send only this text')})?.ariaDisabled === 'true'`), 'nothing to send without a text');
    await fill(page, `document.querySelector('.dude-sinote textarea')`, 'Start with the first one.');
    // The reason why nothing was sent is above the form, and in view even if the window is smaller than the form.
    const reason = () => until(() => evaluate(page, `(() => { const [notice, page] = ['#dude-panel-needs .dude-notice', '#dude-panel-needs'].map(part => document.querySelector(part)), [at, all] = [notice, page].map(node => node?.getBoundingClientRect());
      return notice && [notice.innerText.trim(), at.top >= all.top && at.bottom <= all.bottom && at.bottom <= (${button('Send my choices')}).getBoundingClientRect().top]; })()`), 'the reason');
    await viewport(page, 420, 'light', 360);
    fixture.session.send = async () => { throw new Error('offline'); };
    await click(page, button('Send my choices'));
    assert.deepEqual(await reason(), ['Canvas couldn\'t confirm that Dude got your answer. Check the chat before you send it again.', true]);
    fixture.session.send = send;
    await click(page, button('Send my choices'));
    const youSent = () => until(() => evaluate(page, `[...document.querySelectorAll('.dude-rq-sent > :not(h2), .dude-rq-sent dl > *')].map(node => node.localName === 'dl' ? '' : node.innerText).filter(Boolean)`)
      .then(rows => rows.length && rows), 'You sent');
    assert.deepEqual(await youSent(), ['How long may a reply be?', 'About 250 words', 'Note', 'Start with the first one.']);
    await passNext(fixture, null);
    await until(() => evaluate(page, `Boolean(document.querySelector('[aria-label="Inbox filters"]'))`), 'the list of Inbox');

    await passNext(fixture, NEXT_STEPS.writing);
    await click(page, `document.querySelector('[data-request-key]')`);
    await click(page, `[...document.querySelectorAll('.dude-a2ui-opt')].find(node => node.textContent.includes('About 250 words'))`);
    await evaluate(page, `document.querySelector('#dude-panel-needs').scrollTop = 10000`);
    await passNext(fixture, NEXT_STEPS.rule);
    assert.deepEqual(await reason(), [OUTDATED, true]);
    await passNext(fixture, NEXT_STEPS.writing);
    await viewport(page, 1440, 'light');
    await click(page, button('Inbox'));
    await click(page, `document.querySelector('[data-request-key]')`);
    await click(page, `document.querySelector('.dude-sinote > summary')`);
    await fill(page, `document.querySelector('.dude-sinote textarea')`, 'Only the first one, please.');
    await click(page, button('Send only this text'));
    assert.deepEqual(await youSent(), ['Only the first one, please.']);
    assert.equal(answer(), 'Only the first one, please.');

    // Requests: Dude waits for these.
    await toWorkbench();
    const preview = createPreview(root, map), picture = `${path.posix.dirname(preview.artifact.path)}/screenshots/mock.png`;
    write(root, picture, historyPng(320, 200));
    const mockup = { kind: 'Review a mockup 120 canvas diagram viewer Dude is waiting for this', title: 'Round 2 of the map is ready for your review', why: 'Current preview question',
      picture: 1, buttons: ['Open in Review'], primary: ['Open in Review'] }, titled = { title: 'Round 2 of the `map` is ready for your review' };
    // Without a picture, there is no frame for one, not even for a moment.
    const bare = await publish(fixture, { ...requestFor(fixture, 'preview', preview, map), ...titled });
    await showsCard(page, { ...mockup, picture: 0 });
    assert.equal(await evaluate(page, `Boolean(document.querySelector('.dude-next-picture'))`), false, 'no frame without a picture');
    bare.controller.abort();
    preview.assets = /** @type {any} */ ([{ path: picture, revision: hash(historyPng(320, 200)) }]);
    const review = await publish(fixture, { ...requestFor(fixture, 'preview', preview, map), ...titled });
    await showsCard(page, mockup);
    await click(page, `document.querySelector('.dude-next-item')`);
    await until(async () => await heading() === '120 canvas diagram viewer', 'the page of 120');
    await showsCard(page, null);
    await click(page, choice('Work item views', 'Activity'));
    await showsCard(page, mockup);
    // Dude's next step replaces the card while Review covers the page. Afterwards, what is below the card is where it was.
    await toWorkbench();
    await showsCard(page, mockup);
    await viewport(page, 420, 'light', 480);
    const place = () => evaluate(page, `Math.round(document.querySelector('#dude-panel-overview [data-work-path]').getBoundingClientRect().top)`);
    assert.ok(await evaluate(page, `(${inCard('Open in Review')}).scrollIntoView({ block: 'nearest' }), document.querySelector('#dude-panel-overview').scrollTop`) > 0, 'the page is scrolled');
    const before = await place();
    await click(page, inCard('Open in Review'));
    await reviewPlays(page, 'the mockup in Review');
    assert.equal(await evaluate(page, `document.querySelector('.dude-review-prompt').innerText`), mockup.title);
    await passNext(fixture, NEXT_STEPS.questions);
    await until(() => evaluate(page, `document.querySelector('[data-next-status]').innerText === ${JSON.stringify(`Answer questions: ${questions.title}`)}`), 'the new card, behind Review');
    await click(page, `document.querySelector('[data-review-return]')`);
    await showsCard(page, questions);
    await until(async () => await place() === before, 'the same place in the page');
    await viewport(page, 1440, 'light');
    // The user has looked at the mockup by now, so its card leads to the approval.
    await passNext(fixture, null);
    await showsCard(page, { ...mockup, buttons: ['Approve in Inbox', 'Open in Review'], primary: ['Approve in Inbox'] });
    await click(page, inCard('Approve in Inbox'));
    await visible(page, 'Look at the mockup in Review. If something should change, mark it there. If not, approve it here.');
    await click(page, field('I approve the exact revision I reviewed.'));
    assert.equal(await heading(), mockup.title);
    review.controller.abort();
    await toWorkbench();

    const branches = ['e-g-c-refactored-guide', 'fix/canvas-artifact-import-073'];
    await publish(fixture, { ...requestFor(fixture, 'permission', { operation: 'git:delete-branches', effect: 'delete', targets: branches.map(target => ({ target, revision: 'merged' })),
      consequences: 'This deletes two branches on GitHub. Their content is in `main`.', eligibility: 'Both are merged.', confirmation: 'DELETE' }), title: 'Delete two branches that are in `main`?' });
    await showsCard(page, { kind: 'Allow Dude is waiting for this', title: 'Delete two branches that are in main?', why: 'This deletes two branches on GitHub. Their content is in main.',
      sign: 'To delete, lucide-trash', list: branches, buttons: ['Open the permission'], primary: ['Open the permission'] });
    await click(page, inCard('Open the permission'));
    await until(async () => await heading() === 'Delete two branches that are in main?', 'the permission in Inbox');
    assert.equal(await readCard(page), null, 'Inbox has no card');
  });
});

/*
 * 113: the status of a mockup on an item's page. The timeline, the status card, and the Design tab say the same, and only an open review
 * asks for an approval.
 */
const MOCKUP_STATUS = `(() => {
  const words = node => node?.innerText.replace(/\\s+/g, ' ').trim(), card = document.querySelector('.dude-status-card'), design = document.querySelector('section[aria-label="Design"]');
  const step = [...document.querySelectorAll('.dude-timeline button')].map(node => node.ariaLabel).find(label => label.startsWith('Design approval'));
  const buttons = [...(card ?? design).querySelectorAll('button:not([data-history-entry], figure *)')].filter(node => node.getClientRects().length && words(node));
  return [step.split('. ')[0], ...(card ? [card.querySelector('h2'), card.querySelector('h2 + span'), card.querySelector('p')] : [...design.querySelectorAll('dl ~ p')]).map(words),
    ...buttons.map(node => words(node) + (node.dataset.variant === 'default' ? ' (main)' : '')), ...(card ? [] : ['Diagram: ' + [...design.querySelectorAll('.dude-dag-node')].map(node => node.dataset.k).join(' ')])];
})()`;

test('113 mockup status: only an open review asks for the approval, otherwise the page offers to ask for a mockup, and it says when Dude got the answer', {
  timeout: 180_000,
  concurrency: false,
}, async context => {
  if (!browserReady(context)) return;
  await withPackJourney(context, 'install', { name: '113-mockup' }, async ({ fixture, page, network }) => {
    const { root } = fixture, idea = (/** @type {number} */ number, /** @type {string} */ slug, tasks = null) =>
      /** @type {{kind:'feature',ideaPath:string,specPath:string}} */ (createIdea(root, number, slug, 'defined', tasks));
    const missing = idea(131, 'without-a-mockup', '# Tasks\n\n- [!] T001@a1111111 Build the page.\n'), waiting = idea(132, 'not-up-for-review'), review = idea(133, 'up-for-review');
    const done = idea(134, 'finished-work', '# Tasks\n\n- [x] T001@a1111111 Build the page.\n');
    fs.rmSync(path.join(root, createPreview(root, missing).artifact.path));
    createPreview(root, waiting);
    // Canvas reads the files again after each of Dude's turns.
    const idle = () => fixture.provider.onEvent({ id: randomUUID(), type: 'session.idle', data: { aborted: false } });
    idle();
    const open = async (/** @type {{ideaPath:string}} */ item) => {
      await clickRailTab(page, 'overview');
      await click(page, `document.querySelector('[data-work-path="${item.ideaPath}"]')`);
    };
    /** The page says this about the mockup, in both tabs. It ends in the Design tab. */
    const shows = async (/** @type {string} */ step, /** @type {string[]} */ card, /** @type {string[]} */ design) => {
      for (const [tab, whole] of /** @type {const} */ ([['Overview', card], ['Design', design]])) {
        await click(page, choice('Work item views', tab));
        /** @type {any} */
        let seen;
        const expected = [`Design approval, ${step}`, ...whole];
        await until(async () => { seen = await evaluate(page, MOCKUP_STATUS); return isDeepStrictEqual(seen, expected); }, tab).catch(() => assert.deepEqual(seen, expected));
      }
    };
    const inReview = (/** @type {string[]} */ ...buttons) => shows('Waiting on you, Up for review',
      ['Waiting on you: approve the design', 'Who acts: You', '0 of 1 task done. The mockup isn\'t approved yet.', ...buttons, 'More work actions'],
      ['Waiting on you: approve the design', ...buttons, 'Diagram: done done gate up']);
    const answered = () => shows('Current, Dude got your answer',
      ['Dude got your answer', 'Who acts: Dude', 'Next, Dude records it or sends you a new version.', 'Ask for mockup', 'More work actions'],
      ['Dude got your answer', 'Next, Dude records it or sends you a new version.', 'Ask for mockup', 'Diagram: done done cur up']);
    const asked = () => network.filter(request => request.path === '/api/actions/lifecycle').map(request => request.body);

    // No mockup yet, although a task is blocked, too.
    await open(missing);
    await shows('Current, No mockup yet', ['No mockup yet', 'Who acts: You', 'The pages wait for a mockup that you approve.', 'Ask for mockup (main)', 'More work actions'],
      ['No mockup yet', 'The pages wait for a mockup that you approve.', 'Ask for mockup (main)', 'Diagram: done cur up up']);
    await click(page, choice('Work item views', 'Overview'));
    await click(page, button('Ask for mockup'));
    await visible(page, 'Ask for mockup: sent to Dude');
    assert.deepEqual(asked(), [{ action: 'mockup', target: missing }]);
    // Dude is busy with it now. That's no contradiction to the notice.
    await until(() => evaluate(page, `(${button('Ask for mockup')}).ariaDisabled === 'true'`), 'nothing more to send for now');
    assert.equal(await evaluate(page, `document.querySelector('.dude-status-card').innerText.includes('nothing is sent')`), false);
    assert.match(await evaluate(page, describedText(button('Ask for mockup'))), /^Ask for mockup: sent to Dude/);
    idle();

    // A mockup that isn't up for review.
    await open(waiting);
    await shows('Current, Not up for review', ['The mockup isn\'t up for review', 'Who acts: You', 'Dude can send it to you again.', 'Ask for mockup (main)', 'More work actions'],
      ['The mockup isn\'t up for review', 'Dude can send it to you again.', 'Ask for mockup (main)', 'Diagram: done cur up up']);
    await click(page, button('Ask for mockup'));
    await visible(page, 'Sent to Dude.');
    assert.deepEqual(asked().at(-1), { action: 'mockup', target: waiting });
    idle();
    // The card of a next stage knows that the approval comes first.
    await passNext(fixture, { kind: 'next_stage', title: '132 is defined', why: 'Its pages need a mockup first.', ideaPath: waiting.ideaPath, answers: [{ label: 'Ask for the mockup' }, { label: 'Leave it out' }] });
    await showsCard(page, { kind: 'Next stage 132 not up for review', title: '132 is defined', why: 'Its pages need a mockup first.',
      track: ['Captured, Done', 'Defined, Done', 'Design approval Next', 'Execution 0/1, Upcoming', 'Completed, Upcoming'],
      choices: ['Ask for the mockup', 'Leave it out', OWN], buttons: ['Send answer (waits)', 'Ship'], primary: ['Send answer'] });
    await passNext(fixture, null);

    // A mockup that is up for review. All other actions wait in the menu, which says why.
    const upload = async () => publish(fixture, requestFor(fixture, 'preview', createPreview(root, review), review));
    await upload();
    await open(review);
    await inReview('Open in Review (main)');
    await click(page, choice('Work item views', 'Overview'));
    await click(page, button('More work actions'));
    const menu = () => evaluate(page, `[...document.querySelectorAll('[role="menu"] :is([data-slot="menu-label"], [role="menuitem"])')].map(node => node.innerText.trim() + (node.ariaDisabled === 'true' ? ' (waits)' : ''))`);
    await until(async () => (await menu()).length, 'the menu');
    assert.deepEqual(await menu(), ['A request is waiting for you in Inbox. Finish it first; nothing is sent.', 'Ship (waits)', 'Flag (waits)', 'Keep brainstorming (waits)', 'Track in Beads (waits)']);
    await press(page, 'Escape');
    await until(async () => !(await menu()).length, 'the page again');
    await click(page, button('Open in Review'));
    await reviewPlays(page, 'the mockup in Review');
    await click(page, `document.querySelector('[data-review-return]')`);
    await inReview('Approve in Inbox (main)', 'Open in Review');
    await click(page, button('Approve in Inbox'));
    await click(page, field('I approve the exact revision I reviewed.'));
    await click(page, button('Approve this revision'));
    const inbox = () => evaluate(page, `document.querySelector('#dude-panel-needs').innerText`);
    await until(async () => /Awaiting acknowledgment(?![^]*(?:Look at the mockup|Review unavailable|I approve|Approve this))/.test(await inbox()), 'the answer, and nothing left to approve');
    await open(review);
    await answered();
    assert.match(await evaluate(page, describedText(button('Ask for mockup'))), /^Dude got your answer$/, 'while Dude is busy with it');
    // The same after marks on a new version.
    idle();
    await upload();
    await inReview('Open in Review (main)');
    await click(page, button('Open in Review'));
    await pauseReview(page);
    await click(page, `document.querySelector('[aria-label="Box (B)"]')`);
    await openReviewDetails(page);
    await click(page, button('Add at center'));
    await sendAnnotations(page);
    await visible(page, 'The original owner received this sealed submission.');
    await click(page, `document.querySelector('[data-review-return]')`);
    await answered();
    // Until Dude has recorded an approval.
    const spec = path.join(root, review.specPath);
    fs.writeFileSync(spec, fs.readFileSync(spec, 'utf8').replace('design_status: proposed', 'design_status: approved'));
    idle();
    await until(async () => isDeepStrictEqual(await evaluate(page, MOCKUP_STATUS), ['Design approval, Done, Approved', 'The design is approved', 'Diagram: done done done done']), 'the approved design');
    // Its task is still open, so on the card of a next stage, the work is now, and nothing is next.
    await passNext(fixture, { kind: 'next_stage', title: 'One task is left', why: 'It is almost done.', ideaPath: review.ideaPath, answers: [{ label: 'Go on' }] });
    await until(async () => isDeepStrictEqual((await readCard(page))?.track, ['Captured, Done', 'Defined, Done', 'Design approval, Done', 'Execution 0/1 Now', 'Completed, Upcoming']), 'the work that goes on');
    await passNext(fixture, null);

    // Finished work says what Canvas knows, not that nobody has anything to do.
    await clickRailTab(page, 'overview');
    await click(page, choice('Scope', 'All'));
    await open(done);
    await until(() => evaluate(page, `document.querySelector('.dude-status-card h2 + span')?.innerText === 'No open requests'`), 'finished work');
    assert.match(await evaluate(page, `document.querySelector('[data-progress-report]').innerText`), /Waiting for you\s+No open requests/);
  });
});
