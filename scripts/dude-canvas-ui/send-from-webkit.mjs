// @ts-check
/**
 * Can a mockup be reviewed and sent from the macOS app?
 *
 * The app shows mockups in WebKit, and Send captures them in Chromium. The two lay out the
 * same page slightly differently, so Review can refuse a mockup that nobody changed. The
 * other tests here use Chromium on both sides and cannot see that.
 *
 *   node scripts/dude-canvas-ui/send-from-webkit.mjs [1200x800 ...] <mockup.html> ...
 *
 * For each window size and mockup it opens the first screen in WebKit, marks the middle of the
 * window with one box, and sends it to a waiting request, all through this repository's own
 * Canvas server and Review code. It prints "sent" once the requester has the report and the
 * image, or else the message a reviewer would read.
 *
 * Exit code: 0 all sent, 1 at least one refused, 2 it could not run.
 *
 * Limits: it does not run Review's editor (engine.mjs, bridge.mjs), only builds the record that
 * the editor would save. It leaves out the app's own panels, later screens, hover, focus, and the
 * dark theme. It misses files that a script or a style sheet loads, so it may refuse a mockup
 * that the app can send.
 */
import { execFile, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { closeInstance, openInstance } from '../../src/extensions/dude/lib/canvas-server.mjs';
import { createNeedsYou } from '../../src/extensions/dude/lib/needs-you.mjs';
import { ReviewError, createReview } from '../../src/extensions/dude/lib/review.mjs';
import { findBrowser } from '../../src/extensions/dude/lib/review/browser.mjs';
import { hash } from '../../src/extensions/dude/lib/review/data.mjs';
import { probePoint } from '../../src/extensions/dude/ui/review/geometry.mjs';

/** Review said no. Anything else that goes wrong is a fault of this script. */
class Refused extends Error {}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function cannotRun(message) {
  console.error(message);
  process.exit(2);
}

const isSize = argument => /^\d+x\d+$/.test(argument), given = process.argv.slice(2);
const mockups = given.filter(argument => !isSize(argument)), sizes = given.filter(isSize);
if (!sizes.length) sizes.push('1200x800');
if (!mockups.length) cannotRun('Usage: node scripts/dude-canvas-ui/send-from-webkit.mjs [1200x800 ...] <mockup.html> ...');
for (const mockup of mockups) if (!fs.existsSync(mockup)) cannotRun(`There is no mockup at ${mockup}.`);

const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dude-send-from-webkit-')));
// The temporary files of the compiler and the capture browser go away with it. WebKit still keeps
// one file of its own, a privacy rule list of 4 KB, in ~/Library/WebKit/webkit.
process.env.TMPDIR = scratch;
process.on('exit', () => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(130));
const webkit = path.join(scratch, 'webkit'), swift = path.join(import.meta.dirname, 'send-from-webkit.swift');
const swiftc = (...options) => spawnSync('swiftc', options, { encoding: 'utf8' });
if (process.platform !== 'darwin') cannotRun('This needs macOS. Only there does the app show mockups in WebKit.');
if (swiftc('--version').status !== 0) cannotRun('This needs swiftc. Install the Xcode command line tools: xcode-select --install');
if (!findBrowser()) cannotRun('This needs Chromium, Google Chrome, or Microsoft Edge, in Applications or on the PATH.');
const built = swiftc('-o', webkit, swift);
if (built.status !== 0) cannotRun(`swiftc could not build ${swift}.\n${built.stderr}`);

/** Runs inside the mockup, in WebKit: what Review records when a reviewer draws a box there. */
const recordFile = path.join(scratch, 'record.js');
fs.writeFileSync(recordFile, `
// The Canvas server gives the app this same file.
const { createInspector } = await import(new URL('/review/inspector.mjs', location.href).href);
const inspector = createInspector(document, window), deadline = Date.now() + 20000;
const refused = error => JSON.stringify({ code: error.message, reason: error.reason });
let view, last, problem = new Error('review_not_ready');
while (!view && Date.now() < deadline) {
  try {
    const next = await inspector.readView();
    if (next.signature === last) view = next;
    last = next.signature;
  } catch (error) {
    problem = error;
    if (error.message !== 'review_not_ready') break;
  }
  await new Promise(resolve => setTimeout(resolve, 100));
}
if (!view) return refused(problem);
const { viewport, scrolls, signature } = view;
const x = viewport.scrollX + Math.round(viewport.width / 2), y = viewport.scrollY + Math.round(viewport.height / 2);
const box = { tool: 'box', x1: x - 60, y1: y - 30, x2: x + 60, y2: y + 30 }, point = (${probePoint})(box);
let target = null, stateRevision;
try {
  stateRevision = await inspector.stateRevision();
  target = inspector.describeAt(point.x, point.y);
} catch (error) {
  // Review leaves a box free when the element under it holds too much text.
  if (error.message !== 'review_element_too_large') return refused(error);
}
return JSON.stringify({ view: { viewport, scrolls, signature }, stateRevision, box, target });
`);

async function record(url, width, height) {
  const { stdout } = await promisify(execFile)(webkit, [url, width, height, recordFile], { maxBuffer: 64 * 1024 * 1024 })
    .catch(error => { throw error.code === 3 ? new Refused(error.stderr.trim()) : error; });
  const { code, reason, ...recorded } = JSON.parse(stdout);
  if (code) throw new Refused(new ReviewError(code, 409, { reason }).message);
  return recorded;
}

/** A workspace that holds one mockup, a request that waits for its review, and the Canvas server. */
async function openRequest(mockup) {
  const root = fs.mkdtempSync(path.join(scratch, 'workspace-'));
  const write = (name, bytes) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), bytes);
    return { path: name, revision: hash(bytes) };
  };
  const ideaPath = '.dude/ideas/001-mockup.md', specPath = '.dude/specs/001-mockup/spec.md', design = '.dude/specs/001-mockup/design';
  const html = fs.readFileSync(mockup), folder = path.dirname(mockup);
  const artifact = write(`${design}/${path.basename(mockup)}`, html);
  // A request also names the files that the page loads from its own folder.
  const loads = html.toString().matchAll(/(?:<link\b[^>]*?\shref=|\ssrc=|\burl\()["']?(?:\.\/)?(\w[^"'?#:)]*)/g);
  const assets = [...new Set([...loads].map(([, name]) => name))]
    .filter(name => fs.statSync(path.join(folder, name), { throwIfNoEntry: false })?.isFile())
    .map(name => write(`${design}/${name}`, fs.readFileSync(path.join(folder, name))));
  write(specPath, `---\ntitle: Mockup\npreview_path: ${artifact.path}\n---\n`);
  const idea = write(ideaPath, `---\ntitle: Mockup\nslug: mockup\nstatus: defined\nspec_path: ${specPath}\n---\n`);

  const provider = createNeedsYou({ root, reviewAdapter: createReview({ root }) });
  const sessionId = randomUUID(), instanceId = randomUUID(), revision = 'r1', stop = new AbortController();
  const queue = { items: [], steeringMessages: [], inFlightSteeringCount: 0 };
  provider.bindSession({ sessionId, send: async () => {}, rpc: { queue: { pendingItems: async () => queue } } });
  const received = provider.tool.handler({
    op: 'request',
    request: {
      owner: 'dude-spec-lead', requestRef: 'mockup', revision, class: 'preview', blocking: true,
      scope: { kind: 'feature', ideaPath, specPath }, source: { kind: 'file', ...idea }, fields: { artifact, assets },
      prompt: 'Review this mockup.', whyHuman: 'It needs visual feedback.', unblocks: 'The next revision.',
    },
  }, { sessionId, toolName: 'dude_needs_you', toolCallId: randomUUID(), signal: stop.signal });
  let pending, ended;
  received.then(result => { ended = result; });
  const canvas = await openInstance(instanceId, () => {}, Object.freeze({ complete: true }), { root }, provider);
  const { origin } = new URL(canvas.url);
  while (!(pending = provider.read().requests.find(request => request.phase === 'pending'))) {
    if (ended) cannotRun(`The request to review ${mockup} ended early: ${ended.textResultForLlm}`);
    await wait(20);
  }

  return {
    origin, received,
    async post(action, body) {
      const response = await fetch(`${origin}/api/needs-you/${action}`, {
        method: 'POST', headers: { 'content-type': 'application/json', origin },
        body: JSON.stringify({ requestHandle: pending.requestHandle, revision, ...body }),
      });
      const answer = await response.json();
      if (!response.ok) throw new Refused(answer.message ?? answer.error);
      return answer;
    },
    async close() {
      stop.abort();
      await closeInstance(instanceId);
      provider.dispose();
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}

/** Send one mockup at one size. Returns the element the box was attached to, if any. */
async function send(mockup, width, height) {
  const request = await openRequest(mockup);
  try {
    const { submissionId, workingRevision, framePath } = await request.post('review/open', {});
    const { view, stateRevision, box, target } = await record(`${request.origin}${framePath}`, width, height);
    const mark = { id: randomUUID(), ...box, comment: 'Sent from WebKit', replacement: '', styleNote: '',
      element: target?.element ?? null, ...(target && { scrollBasis: target.scrollBasis }) };
    const working = {
      snapshots: [{ id: randomUUID(), label: 'First screen', trace: [], view, stateRevision, annotations: [mark] }],
      notes: '', tool: 'select', selectedId: null, caret: null,
      palette: { stroke: '#d13438', background: '#ffffff', foreground: '#242424', highlightFill: '#fff4ce',
        highlightStroke: '#c19c00', selection: '#0f6cbd', fontFamily: 'system-ui' },
    };
    const saved = await request.post('review/save', { submissionId, workingRevision, working });
    await request.post('review/seal', { submissionId, workingRevision: saved.workingRevision });
    await request.post('respond', { response: { class: 'preview', action: 'annotations', submissionId } });

    const { textResultForLlm, binaryResultsForLlm: images = [] } = await request.received;
    const { report } = JSON.parse(textResultForLlm).review, png = Buffer.from(images[0].data, 'base64');
    const scale = view.viewport.deviceScale;
    if (images.length !== 1 || png.readUInt32BE(16) !== width * scale || png.readUInt32BE(20) !== height * scale
      || !report.text.includes(hash(png)) || !report.text.includes(mark.comment)) {
      throw new Error('The requester did not receive this report and image.');
    }
    return target?.element.selector;
  } finally {
    await request.close();
  }
}

for (const size of sizes) {
  const [width, height] = size.split('x').map(Number);
  let attached = 0, free = 0;
  for (const mockup of mockups) {
    try {
      const target = await send(mockup, width, height);
      if (target) attached += 1; else free += 1;
      console.log(`${size}  sent     ${mockup}  ${target ? `on ${target}` : 'as a free drawing'}`);
    } catch (error) {
      if (!(error instanceof Refused)) { console.error(error); process.exit(2); }
      process.exitCode = 1;
      console.log(`${size}  refused  ${mockup}  ${error.message}`);
    }
  }
  console.log(`${size}  ${attached + free} of ${mockups.length} sent: ${attached} attached to an element, ${free} free\n`);
}
