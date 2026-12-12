// Minimal CDP driver for headless Chromium over Node 24's built-in WebSocket.
// Exact viewports come from Emulation.setDeviceMetricsOverride (--window-size loses about 87px).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const CHROMIUM = '/Applications/Chromium.app/Contents/MacOS/Chromium';
// R5_MOCK=<path> points every script at another copy of the mock.
export const MOCK = process.env.R5_MOCK ? pathToFileURL(path.resolve(process.env.R5_MOCK)).href : new URL('../dude-canvas-redesign.html', import.meta.url).href;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r5-chromium-'));
  const proc = spawn(CHROMIUM, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check',
    '--disable-gpu', '--hide-scrollbars', '--force-color-profile=srgb', '--font-render-hinting=none', '--disable-features=Translate,MediaRouter', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let port = null;
  for (let i = 0; i < 100 && !port; i += 1) {
    await sleep(100);
    try { port = fs.readFileSync(path.join(dir, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { /* not yet */ }
  }
  if (!port) throw new Error('Chromium did not start');
  const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  let id = 0;
  const pending = new Map(), listeners = new Set();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { const { res, rej } = pending.get(msg.id); pending.delete(msg.id); msg.error ? rej(new Error(`${msg.error.message} ${msg.error.data || ''}`)) : res(msg.result); }
    else if (msg.method) listeners.forEach((fn) => fn(msg));
  });
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => { id += 1; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const browser = {
    dir, proc, send, listeners,
    async newPage() {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      const page = makePage(send, listeners, sessionId, targetId);
      await page.init();
      return page;
    },
    async close() {
      try { await Promise.race([send('Browser.close'), sleep(1500)]); } catch { /* closing */ }
      try { ws.close(); } catch { /* closed */ }
      try { proc.kill('SIGKILL'); } catch { /* gone */ }
      await sleep(300);
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
  return browser;
}

function makePage(send, listeners, sessionId, targetId) {
  const s = (m, p) => send(m, p, sessionId);
  const logs = [];
  listeners.add((msg) => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning', 'assert'].includes(msg.params.type)) logs.push(`${msg.params.type}: ${msg.params.args.map((a) => a.value ?? a.description).join(' ')}`);
    if (msg.method === 'Runtime.exceptionThrown') logs.push(`exception: ${msg.params.exceptionDetails.exception ? msg.params.exceptionDetails.exception.description : msg.params.exceptionDetails.text}`);
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') logs.push(`log: ${msg.params.entry.text}`);
  });
  const page = {
    logs, targetId,
    async init() { await s('Page.enable'); await s('Runtime.enable'); await s('Log.enable'); await s('DOM.enable'); await s('CSS.enable'); },
    async viewport(width, height, dpr = 1) { await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile: false }); },
    async media(features = [], type = '') { await s('Emulation.setEmulatedMedia', { media: type, features }); },
    async goto(url, wait = 350) {
      const loaded = new Promise((res) => { const fn = (msg) => { if (msg.sessionId === sessionId && msg.method === 'Page.loadEventFired') { listeners.delete(fn); res(); } }; listeners.add(fn); });
      await s('Page.navigate', { url }); await loaded;
      // Revision 1: an unhandled Escape can leave a headless tab "hidden", which pauses rendering, rAF, and
      // ResizeObserver for later loads. Bringing the tab to the front keeps every load visible.
      await s('Page.bringToFront');
      await sleep(wait);
    },
    async eval(expr, awaitPromise = true) {
      const r = await s('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise });
      if (r.exceptionDetails) throw new Error(`eval failed: ${r.exceptionDetails.exception ? r.exceptionDetails.exception.description : r.exceptionDetails.text}`);
      return r.result.value;
    },
    async shot(file, { full = false } = {}) {
      let clip;
      if (full) {
        const m = await s('Page.getLayoutMetrics');
        const w = Math.ceil(m.cssContentSize.width), h = Math.ceil(m.cssContentSize.height);
        clip = { x: 0, y: 0, width: w, height: h, scale: 1 };
      }
      const r = await s('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full, ...(clip ? { clip } : {}) });
      const buf = Buffer.from(r.data, 'base64');
      if (file) fs.writeFileSync(file, buf);
      return buf;
    },
    async key(key, { shift = false, code } = {}) {
      const map = { Enter: [13, 'Enter', '\r'], Escape: [27, 'Escape'], Tab: [9, 'Tab'], ArrowDown: [40, 'ArrowDown'], ArrowUp: [38, 'ArrowUp'], ArrowLeft: [37, 'ArrowLeft'], ArrowRight: [39, 'ArrowRight'], Home: [36, 'Home'], End: [35, 'End'], ' ': [32, 'Space', ' '] };
      const [kc, c, text] = map[key] || [key.charCodeAt(0), code || `Key${key.toUpperCase()}`, key];
      const mods = shift ? 8 : 0;
      await s('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, code: c, windowsVirtualKeyCode: kc, nativeVirtualKeyCode: kc, modifiers: mods, text });
      await s('Input.dispatchKeyEvent', { type: 'keyUp', key, code: c, windowsVirtualKeyCode: kc, nativeVirtualKeyCode: kc, modifiers: mods });
      await sleep(30);
    },
    async type(text) { await s('Input.insertText', { text }); await sleep(30); },
    async mouse(type, x, y, button = 'left') { await s('Input.dispatchMouseEvent', { type, x, y, button, clickCount: 1 }); },
    async click(x, y) { await page.mouse('mouseMoved', x, y); await page.mouse('mousePressed', x, y); await page.mouse('mouseReleased', x, y); await sleep(60); },
    async clickSel(sel) {
      const r = await page.eval(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find((x)=>x.getClientRects().length && x.getBoundingClientRect().width>0); if(!e) return null; e.scrollIntoView({block:'nearest'}); const b=e.getBoundingClientRect(); return [b.left+b.width/2,b.top+b.height/2];})()`);
      if (!r) throw new Error(`no element ${sel}`);
      await page.click(r[0], r[1]);
    },
    async focusInfo() { return page.eval(`(()=>{const a=document.activeElement; return a ? {tag:a.tagName, fkey:a.dataset&&a.dataset.fkey||'', id:a.id, text:(a.getAttribute('aria-label')||a.textContent||'').trim().slice(0,80), role:a.getAttribute('role')||''} : null})()`); },
    send: s,
  };
  return page;
}

// Decode an 8-bit RGB/RGBA non-interlaced PNG (what Chromium writes) into RGBA pixels.
import zlib from 'node:zlib';
export function decodePng(buf) {
  let p = 8, w = 0, h = 0, ct = 0; const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9]; if (data[8] !== 8 || data[12] !== 0) throw new Error('unsupported png'); }
    else if (type === 'IDAT') idat.push(data); else if (type === 'IEND') break;
    p += 12 + len;
  }
  const bpp = ct === 6 ? 4 : ct === 2 ? 3 : 0; if (!bpp) throw new Error(`png color type ${ct}`);
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * bpp, out = Buffer.alloc(w * h * 4);
  let prev = Buffer.alloc(stride), off = 0;
  for (let y = 0; y < h; y += 1) {
    const f = raw[off]; off += 1;
    const line = Buffer.from(raw.subarray(off, off + stride)); off += stride;
    for (let x = 0; x < stride; x += 1) {
      const a = x >= bpp ? line[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
      let v = line[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      line[x] = v & 255;
    }
    for (let x = 0; x < w; x += 1) { out[(y * w + x) * 4] = line[x * bpp]; out[(y * w + x) * 4 + 1] = line[x * bpp + 1]; out[(y * w + x) * 4 + 2] = line[x * bpp + 2]; out[(y * w + x) * 4 + 3] = bpp === 4 ? line[x * bpp + 3] : 255; }
    prev = line;
  }
  return { w, h, px: out };
}
export { sleep };
