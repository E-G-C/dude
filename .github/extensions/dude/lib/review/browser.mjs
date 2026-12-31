// @ts-check
// Browser discovery/HTML capture patterns adapted from Sharpie (MIT; NOTICE.txt).
// CDP pipe uses only Node >=24 APIs. No WebSocket, download, SDK install path,
// shared browser profile, foreground activation, or screenshot-only CLI.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DRAG_MOVES, UNSUPPORTED_REASONS, createInspector, imageIsStatic, joinDates, validScrolls } from '../../ui/review/inspector.mjs';
import { captureAnchorMatches, capturedElement, probePoint, projectAnnotation, insideClip, clipHidesAnchor } from '../../ui/review/geometry.mjs';
import { CAPTURE_WARNING, HURRIED_WARNING, REVIEW_LIMITS, ReviewError, assertImageSize, element, hash, imageTooLarge, same } from './data.mjs';
import { verifyComposite } from './png.mjs';

const STATIC_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../ui/review');
const COMMAND_MS = 4000;
const STARTUP_MS = 10000;
const WIRE_BYTES = 32 * 1024 * 1024;
const captureError = stage => new ReviewError('review_capture_failed', 503, { stage });

/**
 * The only removal seam for an owned profile; every path that created one runs
 * it and reports the outcome instead of leaking the directory. rmSync makes no
 * retries by default, so one write from a browser helper still flushing the
 * tree fails the whole removal with ENOTEMPTY.
 */
const removeProfile = directory => {
  try { fs.rmSync(directory, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 }); return true; }
  catch { return false; }
};

export function findBrowser() {
  const names = process.platform === 'win32' ? ['msedge.exe', 'chrome.exe', 'chromium.exe']
    : ['google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge'];
  const candidates = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)
    .flatMap(dir => names.map(name => path.join(dir, name)));
  if (process.platform === 'darwin') {
    for (const dir of ['/Applications', path.join(os.homedir(), 'Applications')]) {
      for (const name of ['Microsoft Edge', 'Google Chrome', 'Chromium']) {
        candidates.push(path.join(dir, `${name}.app`, 'Contents', 'MacOS', name));
      }
    }
  } else if (process.platform === 'win32') {
    for (const dir of [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean)) {
      for (const relative of ['Microsoft/Edge/Application/msedge.exe', 'Google/Chrome/Application/chrome.exe', 'Chromium/Application/chrome.exe']) {
        candidates.push(path.join(dir, relative));
      }
    }
  }
  return candidates.find(candidate => {
    try { fs.accessSync(candidate, fs.constants.X_OK); return fs.statSync(candidate).isFile(); } catch { return false; }
  }) ?? null;
}

/**
 * One process snapshot: pid to parent and, where ps reports it, the start time
 * it prints at one-second granularity. That start time is what keeps a recorded
 * pid identifiable after its parent is gone: an observed start time that
 * differs from the recorded one rejects a reused pid, while a pid the OS
 * recycles inside the same second still reads as equal, so this narrows the
 * reuse window rather than closing it. Hosts whose ps cannot report it still
 * map parentage, which finds helpers now but cannot re-identify them once their
 * parent is gone.
 */
function processTable() {
  for (const format of ['pid=,ppid=,lstart=', 'pid=,ppid=']) {
    const result = spawnSync('ps', ['-axo', format], { encoding: 'utf8', timeout: 1000, maxBuffer: 1024 * 1024 });
    if (result.status !== 0) continue;
    const table = new Map();
    for (const line of result.stdout.split('\n')) {
      const m = /^\s*(\d+)\s+(\d+)\s*(\S.*\S)?\s*$/.exec(line);
      if (m) table.set(Number(m[1]), { parent: Number(m[2]), started: m[3] ?? null });
    }
    if (table.size) return table;
  }
  return null;
}

/** Owned helper identities below one root, deepest first. */
function descendants(pid) {
  if (process.platform === 'win32') return [];
  const table = processTable();
  if (!table) return null;
  const byParent = new Map();
  for (const [child, row] of table) {
    const children = byParent.get(row.parent) ?? [];
    children.push(child); byParent.set(row.parent, children);
  }
  const found = [];
  const visit = parent => {
    for (const child of byParent.get(parent) ?? []) { visit(child); found.push({ pid: child, started: table.get(child).started }); }
  };
  visit(pid);
  return found;
}

/** One attached, isolated, owned process; every command has a deadline. */
export async function launchBrowser(signal, deviceScale = 1) {
  signal.throwIfAborted();
  if (!Number.isFinite(deviceScale) || deviceScale < 0.25 || deviceScale > 4) throw new ReviewError('review_invalid_input', 400);
  const executable = findBrowser();
  if (!executable) throw new ReviewError('review_browser_missing', 503);
  let profile, child;
  try {
    profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-browser-'));
    child = spawn(executable, [
      '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
      '--disable-background-networking', '--disable-component-update', '--disable-sync',
      '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding',
      // PNG readback and the SVG/Canvas compositor must use the same color space,
      // rather than a display ICC profile followed by Canvas's sRGB conversion.
      '--force-color-profile=srgb',
      // Metrics overrides on the top target alone do not change OOPIF DPR.
      `--force-device-scale-factor=${deviceScale}`,
      '--remote-debugging-pipe', `--user-data-dir=${profile}`, 'about:blank',
    ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true });
  } catch {
    const cleanupUncertain = profile !== undefined && !removeProfile(profile);
    throw new ReviewError('review_capture_failed', 503, { stage: 'launch', cleanupUncertain });
  }
  let nextId = 0, parts = [], size = 0, failure = null, closing = null;
  const pending = new Map(), listeners = new Map();
  const exited = new Promise(resolve => child.once('close', resolve));
  const withExit = error => new ReviewError(error.code, error.status, {
    ...error.detail, exitCode: child.exitCode, signal: child.signalCode,
  });
  const fail = error => {
    failure ??= error instanceof ReviewError ? error : captureError();
    for (const p of pending.values()) { clearTimeout(p.timer); p.reject(failure); }
    pending.clear();
  };
  child.once('error', () => fail(captureError('launch')));
  child.once('exit', () => {
    if (!closing) fail(captureError('child_exit'));
    if (failure) failure.detail = withExit(failure).detail;
  });
  child.stdio[3].on('error', () => fail(captureError('pipe_write')));
  child.stdio[4].on('error', () => fail(captureError('pipe_read')));
  child.stdio[4].on('data', chunk => {
    parts.push(chunk); size += chunk.length;
    if (size > WIRE_BYTES) {
      // A screenshot this long holds an image far over its own limit.
      fail([...pending.values()].some(p => p.method === 'Page.captureScreenshot') ? imageTooLarge() : captureError('protocol'));
      return;
    }
    // Joined only once a message ends: a large image comes in hundreds of chunks, and every join copies them all.
    if (!chunk.includes(0)) return;
    let buffer = Buffer.concat(parts), split;
    while ((split = buffer.indexOf(0)) !== -1) {
      const bytes = buffer.subarray(0, split); buffer = buffer.subarray(split + 1);
      parts = [buffer]; size = buffer.length;
      let message;
      try { message = JSON.parse(bytes.toString('utf8')); } catch { fail(captureError('protocol')); return; }
      if (!message || typeof message !== 'object' || Array.isArray(message)) { fail(captureError('protocol')); return; }
      if (message.id) {
        const p = pending.get(message.id);
        if (!p) continue;
        pending.delete(message.id); clearTimeout(p.timer);
        if (message.error) p.reject(captureError('protocol'));
        else p.resolve(message.result);
      } else for (const listener of listeners.get(message.method) ?? []) {
        Promise.resolve().then(() => listener(message.params, message.sessionId)).catch(fail);
      }
    }
  });
  function send(method, params = {}, sessionId) {
    if (failure) return Promise.reject(failure);
    if (signal.aborted) return Promise.reject(new ReviewError('review_capture_timeout', 503));
    const id = ++nextId, bytes = JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) });
    if (Buffer.byteLength(bytes) > WIRE_BYTES) return Promise.reject(captureError('protocol'));
    return new Promise((resolve, reject) => {
      // Only the initial Browser.getVersion includes process startup and CDP
      // readiness (measured valid replies at 4.9–7.6s on a loaded host).
      // Later commands, including Browser.close, retain the responsiveness
      // bound. Each capture also has its own 30s, and the provider still bounds
      // a whole open at 30s and a whole seal at 270s.
      const timer = setTimeout(() => {
        pending.delete(id); reject(new ReviewError('review_capture_timeout', 503, { stage: 'command_timeout' }));
      }, id === 1 ? STARTUP_MS : COMMAND_MS);
      pending.set(id, { resolve, reject, timer, method });
      try { child.stdio[3].write(`${bytes}\0`, error => { if (error) fail(captureError('pipe_write')); }); }
      catch { fail(captureError('pipe_write')); }
    });
  }
  async function close() {
    if (closing) return closing;
    closing = (async () => {
      let cleanupUncertain = false, owned = [], confirmed = new Set();
      signal.removeEventListener('abort', onAbort);
      const running = () => Boolean(child.pid) && child.exitCode === null && child.signalCode === null;
      // Helpers are only discoverable while the main child still parents them.
      // Once it exits they reparent, a later scan finds nothing, and the empty
      // set would let removal race a helper that is still flushing the profile,
      // so ownership is recorded before anything is asked to shut down. A scan
      // that could not run is not an empty tree: with no observed helper set
      // this cleanup stays bounded but can never report success.
      if (running()) {
        const inventory = descendants(child.pid);
        if (inventory) owned = inventory; else cleanupUncertain = true;
      }
      // A normal browser shutdown may exit without replying to Browser.close.
      const graceful = running() && !failure && !signal.aborted;
      if (graceful) await Promise.race([send('Browser.close').catch(() => {}), exited]);
      fail(captureError('cleanup'));
      const wait = async ms => {
        const deadline = Date.now() + ms;
        while (true) {
          // The main child's close does not cover helpers that have no CDP pipes.
          // One snapshot serves the whole pass, so a host whose ps keeps failing
          // cannot turn this into one scan per recorded helper.
          let table = null, scanned = false;
          const current = new Set();
          owned = owned.filter(({ pid, started }) => {
            try { process.kill(pid, 0); } catch (error) {
              if (error.code === 'ESRCH') return false;
              cleanupUncertain = true;
            }
            // A live pid is not ownership on its own: ownership holds only while
            // the table still reports the start time recorded for that pid, and
            // a different start time is that pid already recycled. A missing
            // recorded start, table, row, or start time is neither of those. It
            // is an unknown, which is not an exit and not a licence to signal.
            if (started === null) return true;
            if (!scanned) { table = processTable(); scanned = true; }
            const now = table?.get(pid)?.started ?? null;
            if (now === null) return true;
            if (now !== started) return false;
            current.add(pid);
            return true;
          });
          confirmed = current;
          if (!owned.length && !running()) return true;
          const remaining = deadline - Date.now();
          if (remaining <= 0) return false;
          await new Promise(resolve => setTimeout(resolve, Math.min(50, remaining)));
        }
      };
      const terminate = signalName => {
        for (const { pid } of owned.slice().reverse()) {
          // Every destructive signal needs the ownership the wait just observed
          // for that exact pid; anything else is left alone and reported.
          if (!confirmed.has(pid)) { cleanupUncertain = true; continue; }
          try { process.kill(pid, signalName); } catch (error) { if (error.code !== 'ESRCH') cleanupUncertain = true; }
        }
        if (running()) {
          try { process.kill(child.pid, signalName); } catch (error) { if (error.code !== 'ESRCH') cleanupUncertain = true; }
        }
      };
      // Owned helpers normally exit by themselves once the main child is gone,
      // so a graceful close waits for the recorded set before signalling it.
      let reaped = await wait(graceful ? 1000 : 0);
      if (!reaped) {
        terminate('SIGTERM');
        reaped = await wait(1000);
      }
      if (!reaped) {
        if (process.platform === 'win32' && child.pid) {
          const result = spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { timeout: 2000, windowsHide: true, stdio: 'ignore' });
          if (result.status !== 0) cleanupUncertain = true;
        } else terminate('SIGKILL');
      }
      child.stdio[3].destroy(); child.stdio[4].destroy();
      // Removal stays after the escalation because Windows cannot delete a file
      // an owned process still holds open, but it now runs even when the wait
      // timed out: leaking a temp directory is worse than reporting uncertainty,
      // and a POSIX unlink of an open file is safe.
      reaped = await wait(2000);
      const removed = removeProfile(profile);
      if (!reaped || !removed || cleanupUncertain) throw captureError('cleanup');
    })().catch(() => {
      throw withExit(new ReviewError('review_capture_failed', 503, { stage: 'cleanup', cleanupUncertain: true }));
    });
    return closing;
  }
  const onAbort = () => { fail(new ReviewError('review_capture_timeout', 503)); void close().catch(() => {}); };
  signal.addEventListener('abort', onAbort, { once: true });
  try {
    const version = await send('Browser.getVersion');
    if (typeof version?.product !== 'string' || version.product.length > 160
      || !/(?:Chrome|Chromium|Edg)\//.test(version.product)) throw captureError('protocol');
    return { send, close, version: version.product,
      on(method, listener) { const list = listeners.get(method) ?? []; list.push(listener); listeners.set(method, list); } };
  } catch (error) {
    let primary = error instanceof ReviewError ? error : captureError();
    try { await close(); }
    catch { primary = primary.uncertain(); }
    throw withExit(primary);
  }
}

export async function preflightCapture(signal) {
  const browser = await launchBrowser(signal);
  try { return { available: true, browser: browser.version, mode: 'fresh-viewport' }; }
  finally { await browser.close(); }
}

/**
 * Ask again while the page is unsettled, or refuses for one of the `retry`
 * reasons that its own delayed work can still resolve. A page that never
 * settles is reported by its last refusal, not by a generic wait.
 */
async function until(probe, signal, retry = [], pause = 100) {
  const deadline = Date.now() + 8000;
  let refusal = null;
  while (Date.now() < deadline) {
    signal.throwIfAborted();
    try {
      const result = await probe();
      if (result) return result;
    } catch (error) {
      if (error.code !== 'review_not_ready' && !retry.includes(error.code)) throw error;
      refusal = error;
    }
    await new Promise(resolve => setTimeout(resolve, pause));
  }
  throw refusal ?? new ReviewError('review_not_ready', 503);
}

/**
 * Runs beside the inspector in the capture's isolated world, so it is
 * self-contained too. It finds, focuses, and checks controls; only Node sends
 * input, and every recorded value arrives here as data.
 */
function createReplay(doc, win, inspector) {
  const TYPED = new Set(['text', 'search', 'url', 'tel', 'email', 'number', 'textarea']);
  let control = null;
  const refuse = () => { throw new Error('review_capture_mismatch'); };
  const typed = () => ['input', 'textarea'].includes(control.localName) && TYPED.has(control.type);
  function focus(node) {
    // With nothing focused, keys belong to the body, which cannot take focus.
    if (node === doc.body) doc.activeElement?.blur();
    else if (doc.activeElement !== node) node.focus({ preventScroll: true });
    if (!doc.hasFocus() || doc.activeElement !== node) refuse();
  }
  // In a drag only the page acts, as in the app's copy. By itself, this browser would select text, or take a link along instead of clicking it.
  const plain = new win.CSSStyleSheet();
  plain.replaceSync('* { user-select: none !important; -webkit-user-drag: none !important }');
  return {
    /** The recorded point on the exact target, in view and not covered. */
    aim({ target, x, y, scrolled }) {
      inspector.assertReady();
      const pressed = inspector.resolveTarget(target);
      inspector.scrollAround(pressed, scrolled);
      const root = doc.scrollingElement ?? doc.documentElement;
      const point = () => { const r = pressed.getBoundingClientRect(); return { x: r.left + r.width * x, y: r.top + r.height * y }; };
      // As for a mark, another part of the same drawing will do: letters can start a little earlier in this browser.
      const under = () => { const at = point(), found = doc.elementFromPoint(at.x, at.y);
        return pressed.contains(found) ? pressed : pressed.closest('svg')?.contains(found) ? found : null; };
      // Scrolling is not an action, so center the point itself; a target can be
      // taller than its port. The recorded offsets are restored afterward.
      if (!under()) for (let port = pressed.parentElement ?? root; port; port = port.parentElement) {
        const at = point(), r = port === root ? { left: 0, top: 0, width: win.innerWidth, height: win.innerHeight } : port.getBoundingClientRect();
        port.scrollBy({ left: at.x - r.left - r.width / 2, top: at.y - r.top - r.height / 2, behavior: 'instant' });
      }
      control = under();
      if (!control) refuse();
      return point();
    },
    over() { if (!control.matches(':hover')) refuse(); return true; },
    dragging(on) { doc.adoptedStyleSheets = on ? [...doc.adoptedStyleSheets, plain] : doc.adoptedStyleSheets.filter(s => s !== plain); },
    away: () => !doc.querySelector(':hover'),
    keys(target) { inspector.assertReady(); focus(inspector.resolveTarget(target)); return true; },
    /** The next input that brings a control to its recorded value, or `done`. */
    edit({ kind, target, value }) {
      inspector.assertReady();
      control = inspector.resolveTarget(target);
      if (control.localName === 'select' && !control.multiple) {
        if (control.value === value) return { done: true };
        // A closed list cycles through the options that share a first letter.
        const char = [...([...control.options].find(o => o.value === value)?.label.trim() ?? '')][0];
        if (!char) refuse();
        // Leaving the list first closes its popup and ends its type-ahead, so an
        // earlier press or letter cannot take part in this one.
        if (doc.activeElement === control) control.blur();
        focus(control);
        return { char, limit: control.length };
      }
      if (!typed()) refuse();
      if (kind === 'change' && control.value === value) return { done: true };
      focus(control); control.select();
      return value === '' && control.value ? { key: 'Backspace' } : { text: value };
    },
    // Asked of the same element, which the mock may since have replaced.
    holds: value => control.value === value,
    commit() { if (typed()) control.blur(); },
  };
}

const KEY_CODES = Object.freeze({ Backspace: 8, Tab: 9, Enter: 13, Escape: 27, Space: 32, PageUp: 33, PageDown: 34,
  End: 35, Home: 36, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 });

/**
 * Repeat the reviewer's actions as trusted browser input, then leave the page
 * as Pause does: pointer outside it and its frame unfocused. Returns whether
 * any of it had to run with faster transitions.
 */
async function replayTrace(trace, { ask, parent, send, sendFrame, signal, deadline }) {
  let ahead = trace.length, fast = false;
  const settled = probe => until(async () => {
    // Each step waits for the last one's transitions, at the speed the reviewer saw. Only when
    // the time left is what the rest may need, 0.2 s a step and 5 s to settle and be checked,
    // do transitions run 20 times faster, so that a long trace can finish. A script that
    // measures the page during one of those can leave an unmarked element in a place or size
    // that the reviewer never saw. Nothing refuses it, so the report says it can happen.
    if (!fast && performance.now() > deadline - 5000 - 200 * ahead) {
      fast = true;
      await sendFrame('Animation.enable');
      await sendFrame('Animation.setPlaybackRate', { playbackRate: 20 });
    }
    return probe();
  }, signal, ['review_anchor_invalid', 'review_capture_mismatch'], 20);
  const mouse = (type, point, buttons = 0, to = send) => to('Input.dispatchMouseEvent', { type, ...point, buttons,
    ...(type === 'mouseMoved' ? {} : { button: 'left', clickCount: 1 }) });
  const press = async (name, shift = false) => {
    const text = { Enter: '\r', Space: ' ' }[name];
    const key = { key: name === 'Space' ? ' ' : name, code: name, windowsVirtualKeyCode: KEY_CODES[name], modifiers: shift ? 8 : 0 };
    await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...key, ...(text ? { text } : {}) });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
  };
  await parent("(() => { const frame = document.querySelector('iframe'); frame.style.pointerEvents = 'auto'; frame.focus(); })()");
  for (const step of trace) {
    ahead -= 1;
    // As in the app's copy, a page gets time to remove what it closed.
    await ask('layoutReady');
    if (step.kind === 'click' || step.kind === 'drag') {
      // Input routing trails layout, so press only once the pointer has arrived.
      const point = await settled(async () => {
        const at = await ask('aim', step);
        await mouse('mouseMoved', at);
        return await ask('over') && at;
      });
      if (step.kind === 'click') {
        await mouse('mousePressed', point, 1);
        await mouse('mouseReleased', point);
        continue;
      }
      await ask('dragging', true);
      await mouse('mousePressed', point, 1);
      // A move that does not name the button would end a capture of the pointer. Outside the window, only the frame itself can be told.
      const at = part => ({ x: point.x + step.dx * part, y: point.y + step.dy * part, button: 'left' });
      for (const part of DRAG_MOVES) await mouse('mouseMoved', at(part), 1, sendFrame);
      await mouse('mouseReleased', at(1), 0, sendFrame);
      await ask('dragging', false);
      continue;
    }
    if (step.kind === 'key') {
      await settled(() => ask('keys', step.target));
      await press(step.key, step.shift);
      continue;
    }
    for (let inputs = 1; ; inputs++) {
      const next = await settled(() => ask('edit', step));
      if (next.done) break;
      if (next.key) await press(next.key);
      else if (next.char) await send('Input.dispatchKeyEvent', { type: 'char', text: next.char });
      else await send('Input.insertText', { text: next.text });
      if (await ask('holds', step.value)) break;
      if (inputs >= (next.limit ?? 1)) throw new ReviewError('review_capture_mismatch', 503);
    }
    if (step.kind === 'change') await ask('commit');
  }
  await parent("(() => { const frame = document.querySelector('iframe'); frame.style.pointerEvents = 'none'; frame.blur(); })()");
  // Leaving through the parent never reaches an out-of-process frame, which
  // would keep its last :hover. Tell the frame itself that the pointer is gone.
  await settled(async () => {
    await sendFrame('Input.dispatchMouseEvent', { type: 'mouseMoved', x: -1, y: -1 });
    return ask('away');
  });
  // The screen itself is always checked and captured at normal speed.
  if (fast) {
    await sendFrame('Animation.setPlaybackRate', { playbackRate: 1 });
    await sendFrame('Animation.disable');
  }
  return fast;
}

/**
 * Reach, verify, and capture one reviewed screen in its own fresh browser.
 * `state` is one snapshot plus the shared palette. No renderer-supplied PNG,
 * SVG, path, MIME, or executable enters this seam.
 */
export async function capturePage({ resources, framePath, origin, state, signal: parentSignal }) {
  // Each screen has its own allowance; the caller's signal still ends them all.
  const signal = AbortSignal.any([parentSignal, AbortSignal.timeout(REVIEW_LIMITS.captureMs)]);
  const deadline = performance.now() + REVIEW_LIMITS.captureMs;
  const browser = await launchBrowser(signal, state.view.viewport.deviceScale);
  let resourceFailure = false, primaryFailure = null;
  try {
    const target = await browser.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await browser.send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
    const send = (method, params = {}) => browser.send(method, params, sessionId);
    const pageSessions = new Set([sessionId]);
    const v = state.view.viewport;
    const capturePath = '/__dude_review_capture__', emptyPath = '/__dude_review_empty__';
    const frameUrl = `${origin}${framePath}`;
    const files = new Map(resources);
    // A frame can run its page before it has its size, and a mock may choose its layout only once.
    // So the frame first holds an empty page, and gets the mock when that has the reviewed size.
    const wrapper = `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;color-scheme:${v.theme}}iframe{border:0;width:100%;height:100%;display:block;pointer-events:none;color-scheme:${v.theme}}</style><iframe sandbox="allow-scripts" src="${origin}${emptyPath}"></iframe>`;
    files.set(capturePath, { bytes: Buffer.from(wrapper), mime: 'text/html; charset=utf-8' });
    files.set(emptyPath, { bytes: Buffer.from('<!doctype html><link rel="icon" href="data:,">'), mime: 'text/html; charset=utf-8' });
    for (const name of ['capture.mjs', 'shapes.mjs', 'geometry.mjs', 'inspector.mjs']) {
      files.set(`/review/${name}`, { bytes: fs.readFileSync(path.join(STATIC_ROOT, name)), mime: 'text/javascript; charset=utf-8' });
    }
    browser.on('Fetch.requestPaused', async (event, eventSession) => {
      if (!pageSessions.has(eventSession)) return;
      const reply = (method, params) => browser.send(method, params, eventSession);
      const url = new URL(event.request.url);
      const file = url.origin === origin && !url.search && !url.hash ? files.get(url.pathname) : null;
      if (!file || event.request.method !== 'GET') {
        resourceFailure = true;
        await reply('Fetch.failRequest', { requestId: event.requestId, errorReason: 'BlockedByClient' });
        return;
      }
      await reply('Fetch.fulfillRequest', { requestId: event.requestId, responseCode: 200,
        responseHeaders: [
          { name: 'Content-Type', value: file.mime },
          { name: 'Access-Control-Allow-Origin', value: '*' },
          { name: 'Cache-Control', value: 'no-store' },
          ...(file.csp ? [{ name: 'Content-Security-Policy', value: file.csp }] : []),
        ], body: file.bytes.toString('base64') });
    });
    browser.on('Network.loadingFailed', (event, eventSession) => {
      if (pageSessions.has(eventSession) && !event.canceled) resourceFailure = true;
    });
    // Opaque sandbox frames are out-of-process on supported Chromium builds.
    // Pause each owned child before execution, install the same closed network
    // interception, then inspect it through its own isolated CDP world.
    browser.on('Target.attachedToTarget', async (event, parentSession) => {
      if (!pageSessions.has(parentSession)) return;
      if (event.targetInfo.type !== 'iframe' || pageSessions.size >= 2) throw new ReviewError('review_capture_failed', 503);
      const childSession = event.sessionId;
      pageSessions.add(childSession);
      for (const method of ['Page.enable', 'Runtime.enable', 'Network.enable']) await browser.send(method, {}, childSession);
      await browser.send('Network.setCacheDisabled', { cacheDisabled: true }, childSession);
      await browser.send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] }, childSession);
      await browser.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, childSession);
      await browser.send('Runtime.runIfWaitingForDebugger', {}, childSession);
    });
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
    await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
    await send('Emulation.setDeviceMetricsOverride', { width: v.width, height: v.height,
      deviceScaleFactor: v.deviceScale, mobile: false });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: v.theme }] });
    await send('Page.navigate', { url: `${origin}${capturePath}` });
    /** The frame at this address and an isolated world in it. Not every browser gives a sandboxed frame a process, and so a session, of its own. */
    const frameAt = async address => {
      for (const pageSession of pageSessions) {
        const { frameTree: tree } = await browser.send('Page.getFrameTree', {}, pageSession);
        // The mock may change its own query while it loads. Another address would be another document, and none is served.
        const ours = frame => frame.url.split(/[?#]/, 1)[0] === address;
        const frame = ours(tree.frame) ? tree.frame : tree.childFrames?.find(f => ours(f.frame))?.frame;
        if (frame) return { pageSession, ...await browser.send('Page.createIsolatedWorld', {
          frameId: frame.id, worldName: 'dude-review-evidence', grantUniveralAccess: false,
        }, pageSession) };
      }
      return null;
    };
    await until(async () => {
      const empty = await frameAt(`${origin}${emptyPath}`);
      return empty && (await browser.send('Runtime.evaluate', { expression: `innerWidth === ${v.width} && innerHeight === ${v.height}`,
        contextId: empty.executionContextId, returnByValue: true }, empty.pageSession)).result?.value;
    }, signal, [], 5);
    await send('Runtime.evaluate', { expression: `document.querySelector('iframe').src = ${JSON.stringify(frameUrl)}` });
    const viewed = await until(() => frameAt(frameUrl), signal), { executionContextId } = viewed;
    async function evaluate(expression, contextId) {
      const result = await browser.send('Runtime.evaluate', {
        expression, ...(contextId ? { contextId } : {}), awaitPromise: true, returnByValue: true,
      }, contextId ? viewed.pageSession : sessionId);
      if (result.exceptionDetails) {
        const description = result.exceptionDetails.exception?.description ?? '';
        const code = ['review_not_ready', 'review_anchor_invalid', 'review_transient_unsupported',
          'review_capture_mismatch', 'review_document_too_large', 'review_invalid_input'].find(c => description.includes(c));
        throw new ReviewError(code ?? 'review_capture_failed', 503,
          { reason: Object.keys(UNSUPPORTED_REASONS).find(r => description.includes(`review_transient_unsupported ${r}`)) });
      }
      return result.result?.value;
    }
    await evaluate(`globalThis.__dudeReview = (${createInspector.toString()})(document, window, (${imageIsStatic.toString()}), (${validScrolls.toString()}), (${joinDates.toString()}));
      Object.assign(globalThis.__dudeReview, (${createReplay.toString()})(document, window, globalThis.__dudeReview)); true`, executionContextId);
    /** Arguments cross into the isolated world as JSON data, never as code. Only an error's text crosses back, so its fixed reason joins it. */
    const ask = (method, ...args) => evaluate(`Promise.resolve().then(() => globalThis.__dudeReview.${method}(${args.map(a => JSON.stringify(a)).join(', ')}))
      .catch(error => { throw new Error([error.message, error.reason].filter(Boolean).join(' ')); })`, executionContextId);
    await until(() => ask('readView'), signal);
    const hurried = state.trace.length > 0 && await replayTrace(state.trace, { ask, parent: evaluate, send, signal, deadline,
      sendFrame: (method, params) => browser.send(method, params, viewed.pageSession) });
    // The mock may still be finishing what the last action started. Keep asking
    // for the whole recorded screen; never accept the part that is there. Two
    // reads in a row must agree, so a refused read leaves nothing to agree with.
    let prior = null;
    const before = await until(async () => {
      const last = prior;
      prior = null;
      if (resourceFailure) throw new ReviewError('review_capture_failed', 503);
      const current = await ask('restoreView', state.view, true);
      if (await ask('stateRevision') !== state.stateRevision) throw new ReviewError('review_capture_mismatch', 503);
      prior = current.signature;
      return prior === last ? current : null;
    }, signal, ['review_capture_mismatch', 'review_anchor_invalid']);
    const readAnchors = async () => {
      // A target that cannot be described at all is null here, and refused below as the mark it belongs to.
      const anchors = await evaluate(`(${JSON.stringify(state.annotations.map(a => a.element ? [a.element.selector, probePoint(projectAnnotation(a, before.scrolls))] : null))})
        .map(a => { try { return a && globalThis.__dudeReview.describeSelector(...a); } catch { return null; } })`, executionContextId);
      for (const [i, a] of state.annotations.entries()) if (a.element) {
        const current = anchors[i], refuse = code => { throw new ReviewError(code, 409, { annotationId: a.id }); };
        if (!captureAnchorMatches(a.element, a.scrollBasis, current, before.scrolls)) refuse('review_anchor_invalid');
        if (!current.visible) refuse('review_outside_viewport');
        if (clipHidesAnchor(current.element.rect, current.clip)
          && !insideClip(projectAnnotation(a, before.scrolls), current.clip)) refuse('review_outside_viewport');
        // Last, so a hidden or clipped mark keeps its own explanation.
        if (!current.hit) refuse('review_anchor_invalid');
      }
      return anchors;
    };
    const anchors = await readAnchors();
    // markerSvg keeps each annotation inside the region it was admitted against,
    // so the sealed image must carry the same anchor clip the live overlay used,
    // including omitting a clip that hides no part of its own anchor.
    const annotations = state.annotations.map((a, i) => ({ ...projectAnnotation(a, before.scrolls),
      ...(anchors[i]?.clip && clipHidesAnchor(anchors[i].element.rect, anchors[i].clip)
        ? { clip: anchors[i].clip } : {}) }));
    const source = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
    const sourceBytes = Buffer.from(source.data, 'base64');
    assertImageSize(sourceBytes);
    const composite = await evaluate(`import(${JSON.stringify(`${origin}/review/capture.mjs`)}).then(m => m.compositePage(${JSON.stringify({
      png: source.data, annotations, viewport: v, palette: state.palette,
    })}))`);
    const after = await ask('readView');
    if (resourceFailure || before.signature !== after.signature || !same(before.viewport, after.viewport)
      || !same(before.scrolls, after.scrolls) || await ask('stateRevision') !== state.stateRevision) throw new ReviewError('review_capture_mismatch');
    const again = await readAnchors(), changed = state.annotations.find((_, i) => !same(anchors[i], again[i]));
    if (changed) throw new ReviewError('review_anchor_invalid', 409, { annotationId: changed.id });
    const image = Buffer.from(composite.image, 'base64'), overlay = Buffer.from(composite.overlay, 'base64');
    assertImageSize(image);
    const { width, height } = verifyComposite(sourceBytes, overlay, image, { ...state, annotations });
    return { image, capture: {
      mode: 'fresh-viewport', browser: browser.version, colorSpace: 'srgb',
      warnings: [CAPTURE_WARNING, ...(hurried ? [HURRIED_WARNING] : [])],
      width, height, viewport: before.viewport, beforeSignature: before.signature, afterSignature: after.signature,
      stateRevision: state.stateRevision,
      sourceImageRevision: hash(sourceBytes), overlayRevision: hash(overlay),
      selectors: anchors.flatMap((a, i) => {
        if (!a) return [];
        const target = element(a.element);
        return [{ annotationId: state.annotations[i].id, selector: target.selector, matches: target.selectorMatches,
          rect: target.rect, elementRevision: hash(JSON.stringify(capturedElement(target))) }];
      }),
    } };
  } catch (error) {
    primaryFailure = error instanceof ReviewError ? error
      : new ReviewError(signal.aborted ? 'review_capture_timeout' : 'review_capture_failed', 503);
    throw primaryFailure;
  } finally {
    try { await browser.close(); }
    catch (error) {
      if (!primaryFailure) throw error;
      throw primaryFailure.uncertain();
    }
  }
}
