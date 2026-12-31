// @ts-check
/**
 * Exact-owner HTML review outputs. No workflow mutations or session sending.
 * Small-file/submission patterns adapted from Sharpie; MIT, ui/review/NOTICE.txt.
 * Copyright (c) 2026 Enrique Gonzalez.
 *
 * Only the joined Needs You provider calls this adapter. Allocations and capture
 * attestations are ephemeral; files alone can never supply a live binding.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolveFeatureOwner } from '../../../skills/dude-engine/lib/feature.mjs';
import { parseFrontmatterScalars, parseIdeaIdentity, parseSpecIdentity } from '../../../skills/dude-engine/lib/feature-identity.mjs';
import { resolveMutationPath } from '../../../skills/dude-engine/lib/workspace-paths.mjs';
import { capturePage, preflightCapture } from './review/browser.mjs';
import { decodePng } from './review/png.mjs';
import { imageIsStatic } from '../ui/review/inspector.mjs';
import { capturedElement, portableElement, projectElement, withinTolerance } from '../ui/review/geometry.mjs';
import {
  REVIEW_LIMITS, CAPTURE_WARNING, HURRIED_WARNING, ReviewError, requireReview, tooLarge, hash, jsonBytes, same, isHash, isUuid,
  object, string, workingState, draftState, emptyDraft, assertMarksStay, submittedSnapshots, ordinalName, sealedSnapshot,
  pendingSnapshots, assertVisibleAnnotations, buildReport, buildSnapshotReport, assertReportSize,
} from './review/data.mjs';

export { REVIEW_LIMITS, ReviewError } from './review/data.mjs';

const UI_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../ui/review');
const MIME = Object.freeze({
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.txt': 'text/plain; charset=utf-8', '.json': 'application/json; charset=utf-8',
});
/** What a seal writes before its provenance, in this version or an earlier one. */
const OUTPUTS = Object.freeze(['report.md', 'annotated.png',
  ...Array.from({ length: REVIEW_LIMITS.snapshots }, (_, index) => ordinalName(index).filename)]);
const identity = stat => ({ dev: stat.dev, ino: stat.ino });
const sameFile = (a, b) => a.dev === b.dev && a.ino === b.ino;
const liveBinding = input => ({
  workspaceId: input.workspaceId, sessionId: input.sessionId,
  providerGeneration: input.providerGeneration, toolCallId: input.toolCallId,
  requestHandle: input.requestHandle,
});
const encodePath = value => value.split('/').map(encodeURIComponent).join('/');
const CSP_NONE_TOKENS = new Set(["'none'", '&#39;none&#39;', '&apos;none&apos;', '&#x27;none&#x27;']);

/**
 * Permit only the exact Review bridge modules inside one `<meta>` CSP policy
 * string while keeping every other mock-declared restriction intact.
 * @param {string} policy
 * @param {string[]} bridgeSources
 */
function amendMetaCspPolicy(policy, bridgeSources) {
  const directives = policy.split(';').map(part => part.trim()).filter(Boolean).map(raw => {
    const parts = raw.split(/\s+/);
    return { rawName: parts[0], name: parts[0].toLowerCase(), tokens: parts.slice(1) };
  });
  /** @param {string[]} tokens */
  const withBridge = tokens => {
    const kept = tokens.filter(token => !CSP_NONE_TOKENS.has(token.toLowerCase()));
    for (const sourceUrl of bridgeSources) {
      if (!kept.includes(sourceUrl)) kept.push(sourceUrl);
    }
    return kept;
  };
  const elemIndex = directives.findIndex(d => d.name === 'script-src-elem');
  const scriptIndex = directives.findIndex(d => d.name === 'script-src');
  const defaultIndex = directives.findIndex(d => d.name === 'default-src');
  if (elemIndex >= 0) {
    directives[elemIndex].tokens = withBridge(directives[elemIndex].tokens);
  } else if (scriptIndex >= 0) {
    directives[scriptIndex].tokens = withBridge(directives[scriptIndex].tokens);
  } else if (defaultIndex >= 0) {
    directives.push({ rawName: 'script-src-elem', name: 'script-src-elem', tokens: withBridge(directives[defaultIndex].tokens) });
  } else {
    return policy;
  }
  return directives.map(d => (d.tokens.length ? `${d.rawName} ${d.tokens.join(' ')}` : d.rawName)).join('; ');
}

/**
 * Offline canonical mocks commonly embed `<meta http-equiv="Content-Security-Policy">`
 * with `script-src 'unsafe-inline'` or `default-src 'none'`. Because browsers enforce
 * the intersection of HTTP and `<meta>` CSPs, that policy otherwise blocks the
 * injected Review bridge module and leaves a visible mock unresponsive.
 * @param {string} html
 * @param {string} origin
 */
function allowBridgeInMetaCsp(html, origin) {
  const bridgeSources = [`${origin}/review/bridge.mjs`, `${origin}/review/inspector.mjs`];
  let out = '';
  let last = 0;
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt < 0) break;
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      i = end < 0 ? html.length : end + 3;
      continue;
    }
    const rawMatch = /^<(script|style|textarea|title)(?=[\s/>])/i.exec(html.slice(lt, lt + 12));
    if (rawMatch) {
      let openEnd = lt + rawMatch[0].length;
      let q = '';
      while (openEnd < html.length) {
        const ch = html[openEnd];
        if (q) { if (ch === q) q = ''; }
        else if (ch === '"' || ch === "'") q = ch;
        else if (ch === '>') break;
        openEnd++;
      }
      if (openEnd >= html.length) break;
      const closer = new RegExp(`</${rawMatch[1]}[\\s>]`, 'gi');
      closer.lastIndex = openEnd + 1;
      const closed = closer.exec(html);
      if (!closed) break;
      const gt = closed[0].endsWith('>') ? closed.index + closed[0].length - 1 : html.indexOf('>', closed.index + closed[0].length);
      i = gt < 0 ? html.length : gt + 1;
      continue;
    }
    if (!/^<meta(?=[\s/>])/i.test(html.slice(lt, lt + 7))) {
      i = lt + 1;
      continue;
    }
    let pos = lt + 5;
    /** @type {Array<{name:string, value:string, start:number, end:number, quote:string}>} */
    const attrs = [];
    while (pos < html.length) {
      while (pos < html.length && /[\s/]/.test(html[pos])) pos++;
      if (pos >= html.length || html[pos] === '>') break;
      const nameStart = pos;
      while (pos < html.length && !/[\s=/>]/.test(html[pos])) pos++;
      const name = html.slice(nameStart, pos).toLowerCase();
      while (pos < html.length && /\s/.test(html[pos])) pos++;
      if (html[pos] !== '=') continue;
      pos++;
      while (pos < html.length && /\s/.test(html[pos])) pos++;
      if (html[pos] === '"' || html[pos] === "'") {
        const quote = html[pos++];
        const valStart = pos;
        const valEnd = html.indexOf(quote, pos);
        if (valEnd < 0) { pos = html.length; break; }
        attrs.push({ name, value: html.slice(valStart, valEnd), start: valStart, end: valEnd, quote });
        pos = valEnd + 1;
      } else {
        const valStart = pos;
        while (pos < html.length && !/[\s>]/.test(html[pos])) pos++;
        attrs.push({ name, value: html.slice(valStart, pos), start: valStart, end: pos, quote: '' });
      }
    }
    const tagEnd = pos < html.length && html[pos] === '>' ? pos + 1 : html.length;
    const httpEquiv = attrs.find(a => a.name === 'http-equiv');
    const content = attrs.find(a => a.name === 'content');
    if (httpEquiv && httpEquiv.value.trim().toLowerCase() === 'content-security-policy' && content) {
      const amended = amendMetaCspPolicy(content.value, bridgeSources);
      if (amended !== content.value) {
        const replacement = content.quote ? amended : `"${amended}"`;
        out += html.slice(last, content.start) + replacement;
        last = content.end;
      }
    }
    i = tagEnd;
  }
  return last === 0 ? html : out + html.slice(last);
}

/** Runs before every script of the mock and keeps from it that the reviewer goes away or comes back, because no copy hears that. */
const FIRST_SCRIPT = `<script>for (const type of ['focus', 'blur', 'visibilitychange']) addEventListener(type, event => {
  if (![window, document].includes(event.target) || !event.isTrusted) return;
  event.stopImmediatePropagation();
  if (type === 'blur') dispatchEvent(new Event('dude-review-blur'));
}, true);
document.currentScript.remove();</script>`;

/** @param {{root:string}} options */
export function createReview({ root }) {
  root = path.resolve(root);
  const initialRoot = fs.lstatSync(root), realRoot = fs.realpathSync(root);
  const allocations = new Map();
  let closed = false;
  let capability = null;

  function safePath(relative) {
    try {
      const current = fs.lstatSync(root);
      requireReview(!closed && current.isDirectory() && !current.isSymbolicLink()
        && sameFile(current, initialRoot) && fs.realpathSync(root) === realRoot, 'review_unsafe_path');
      requireReview(typeof relative === 'string' && !/[\\?#%]/.test(relative)
        && !path.posix.isAbsolute(relative) && !path.win32.isAbsolute(relative)
        && relative.split('/').every(p => p && p !== '.' && p !== '..'), 'review_unsafe_path');
      return resolveMutationPath(root, relative);
    } catch (error) {
      if (error instanceof ReviewError) throw error;
      throw new ReviewError('review_unsafe_path');
    }
  }
  function readRegular(relative, limit) {
    let fd;
    try {
      const absolute = safePath(relative);
      fd = fs.openSync(absolute, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
      const before = fs.fstatSync(fd);
      requireReview(before.isFile() && before.nlink === 1 && before.size <= limit, 'review_unsafe_path');
      const bytes = Buffer.alloc(before.size + 1);
      let count = 0;
      while (count < bytes.length) {
        const n = fs.readSync(fd, bytes, count, bytes.length - count, null);
        if (!n) break;
        count += n;
      }
      const after = fs.fstatSync(fd), current = fs.lstatSync(safePath(relative));
      requireReview(count === before.size && sameFile(before, after) && sameFile(after, current)
        && before.size === after.size && current.size === after.size
        && before.mtimeMs === after.mtimeMs && before.ctimeMs === after.ctimeMs
        && current.mtimeMs === after.mtimeMs && current.ctimeMs === after.ctimeMs, 'review_source_changed');
      return bytes.subarray(0, count);
    } catch (error) {
      if (error instanceof ReviewError) throw error;
      throw new ReviewError('review_unsafe_path');
    } finally { if (fd !== undefined) fs.closeSync(fd); }
  }
  function parse(bytes) {
    try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
    catch { throw new ReviewError('review_evidence_invalid', 422); }
  }
  function source(input) {
    input.signal.throwIfAborted();
    requireReview(input.root === root && input.request.class === 'preview'
      && input.request.scope.kind === 'feature', 'review_unavailable');
    const { scope, fields: preview } = input.request;
    safePath(scope.specPath); safePath(scope.ideaPath);
    const resolved = resolveFeatureOwner({ root, specPath: scope.specPath });
    requireReview(!resolved.diagnostics.length && resolved.owner?.ideaPath === scope.ideaPath, 'review_source_changed');
    const spec = readRegular(scope.specPath, 8 * 1024 * 1024);
    const scalars = parseFrontmatterScalars(spec);
    const designRoot = `${path.posix.dirname(scope.specPath)}/design/`;
    requireReview(scalars.scalars.get('preview_path')?.value === preview.artifact.path
      && preview.artifact.path.startsWith(designRoot) && /\.html?$/.test(preview.artifact.path), 'review_source_changed');
    const files = new Map();
    let total = 0;
    for (const entry of [preview.artifact, ...preview.assets]) {
      requireReview(entry.path.startsWith(designRoot) && isHash(entry.revision), 'review_source_changed');
      const bytes = readRegular(entry.path, 8 * 1024 * 1024);
      total += bytes.length;
      requireReview(total <= 32 * 1024 * 1024 && hash(bytes) === entry.revision, 'review_source_changed');
      const mime = MIME[path.extname(entry.path).toLowerCase()];
      requireReview(mime, 'review_unavailable');
      if (mime.startsWith('image/')) requireReview(imageIsStatic(bytes), 'review_transient_unsupported');
      files.set(entry.path, { bytes, mime });
    }
    return { files, designRoot };
  }
  function directory(input) {
    requireReview(isUuid(input.submissionId));
    return `${path.posix.dirname(input.request.scope.specPath)}/reviews/${input.submissionId}`;
  }
  function allocated(input) {
    const entry = allocations.get(input.submissionId);
    requireReview(entry && same(entry.binding, liveBinding(input))
      && entry.requestRef === input.request.requestRef && entry.requestRevision === input.request.revision
      && same(entry.scope, input.request.scope) && same(entry.preview, input.request.fields), 'review_historical');
    const current = fs.lstatSync(safePath(directory(input)));
    requireReview(current.isDirectory() && sameFile(entry.directoryIdentity, current), 'review_unsafe_path');
    return entry;
  }
  function exists(relative) {
    const absolute = safePath(relative);
    try { fs.lstatSync(absolute); return true; }
    catch (error) { if (error.code === 'ENOENT') return false; throw error; }
  }
  /** A missing file adds nothing here; whoever reads it reports that. */
  const fileSize = relative => fs.lstatSync(safePath(relative), { throwIfNoEntry: false })?.size ?? 0;
  const hasOutput = dir => OUTPUTS.some(name => exists(`${dir}/${name}`));
  function onlyWorking(input) {
    const dir = directory(input);
    if (exists(`${dir}/provenance.json`)) throw new ReviewError('review_sealed');
    if (hasOutput(dir)) throw new ReviewError('review_incomplete');
  }
  function storedWorking(scope, submissionId) {
    const dir = `${path.posix.dirname(scope.specPath)}/reviews/${submissionId}`;
    const bytes = readRegular(`${dir}/working.json`, REVIEW_LIMITS.workingBytes);
    const value = parse(bytes);
    object(value, ['version', 'submissionId', 'scope', 'preview', 'requestRef', 'requestRevision', 'state']);
    requireReview((value.version === 1 || value.version === 2) && value.submissionId === submissionId
      && same(value.scope, scope), 'review_source_changed');
    object(value.preview, ['artifact', 'assets']);
    requireReview(Array.isArray(value.preview.assets) && value.preview.assets.length <= 32);
    const seen = new Set(), designRoot = `${path.posix.dirname(scope.specPath)}/design/`;
    for (const entry of [value.preview.artifact, ...value.preview.assets]) {
      object(entry, ['path', 'revision']);
      requireReview(typeof entry.path === 'string' && entry.path.startsWith(designRoot)
        && isHash(entry.revision) && !seen.has(entry.path), 'review_evidence_invalid');
      safePath(entry.path);
      seen.add(entry.path);
    }
    requireReview(/\.html?$/.test(value.preview.artifact.path), 'review_evidence_invalid');
    string(value.requestRef, 160); string(value.requestRevision, 160);
    const state = value.version === 1 ? workingState(value.state) : draftState(value.state);
    requireReview(same(value.state, state), 'review_evidence_invalid');
    return { value, bytes, revision: hash(bytes) };
  }
  function readWorking(input) {
    const working = storedWorking(input.request.scope, input.submissionId);
    const { value } = working;
    requireReview(same(value.preview, input.request.fields), 'review_source_changed');
    const live = allocations.get(input.submissionId);
    if (live && same(live.binding, liveBinding(input))) {
      // Version 1 files are historical; a live allocation only ever wrote version 2.
      requireReview(value.version === 2 && value.requestRef === live.requestRef
        && value.requestRevision === live.requestRevision, 'review_evidence_invalid');
    }
    return working;
  }
  function exclusiveWrite(relative, bytes, created) {
    const absolute = safePath(relative);
    let fd;
    try {
      fd = fs.openSync(absolute, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
      const stat = fs.fstatSync(fd);
      created.push({ relative, identity: identity(stat) });
      let count = 0;
      while (count < bytes.length) count += fs.writeSync(fd, bytes, count, bytes.length - count);
      fs.fsyncSync(fd);
      const current = fs.lstatSync(safePath(relative));
      requireReview(current.isFile() && current.nlink === 1 && sameFile(current, stat), 'review_unsafe_path');
    } finally { if (fd !== undefined) fs.closeSync(fd); }
  }
  function cleanup(created) {
    // Never recursive: unknown/replaced paths and files survive a caught failure.
    for (const entry of created.slice().reverse()) {
      try {
        const absolute = safePath(entry.relative), stat = fs.lstatSync(absolute);
        if (stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1 && sameFile(entry.identity, stat)) fs.unlinkSync(absolute);
      } catch { /* Uncertain interruption remains incomplete evidence. */ }
    }
  }
  async function writeBoundary(input) {
    await input.checkCurrent();
    source(input);
    input.signal.throwIfAborted();
  }

  function resources(input, origin) {
    requireReview(/^http:\/\/127\.0\.0\.1:\d+$/.test(origin), 'review_unavailable');
    const { files, designRoot } = source(input);
    const base = `/review-source/${input.submissionId}/`;
    const routes = new Map();
    for (const [name, file] of files) routes.set(`${base}${encodePath(name.slice(designRoot.length))}`, { ...file });
    const urls = [...routes.keys()].map(p => `${origin}${p}`).join(' ');
    const csp = `sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' ${urls} ${origin}/review/bridge.mjs ${origin}/review/inspector.mjs; style-src 'unsafe-inline' ${urls}; img-src data: ${urls}; font-src data: ${urls}; connect-src ${urls}; worker-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`;
    const framePath = `${base}${encodePath(input.request.fields.artifact.path.slice(designRoot.length))}`;
    const frame = routes.get(framePath);
    let html;
    try { html = new TextDecoder('utf-8', { fatal: true }).decode(frame.bytes); }
    catch { throw new ReviewError('review_unavailable'); }
    // The bridge has no file/parent authority. sandbox allow-scripts deliberately
    // omits allow-same-origin, both on the element and in the response CSP.
    const servedHtml = allowBridgeInMetaCsp(html, origin);
    // A script before the doctype would change the layout.
    const start = /^(?:\s|<!--[^]*?-->|<\?[^>]*>)*<!doctype[^>]*>/i.exec(servedHtml)?.[0].length ?? 0;
    frame.bytes = Buffer.from(`${servedHtml.slice(0, start)}${FIRST_SCRIPT}${servedHtml.slice(start)}\n<script type="module" data-dude-review-bridge="scrolled" src="${origin}/review/bridge.mjs"></script>\n`);
    frame.csp = csp;
    // The mock can open its other pages and its SVG files in the same frame, and their scripts run there too.
    for (const [route, file] of routes) if (route !== framePath && [MIME['.html'], MIME['.svg']].includes(file.mime)) file.csp = csp;
    for (const name of ['bridge.mjs', 'inspector.mjs']) {
      routes.set(`/review/${name}`, { bytes: fs.readFileSync(path.join(UI_ROOT, name)), mime: MIME['.mjs'] });
    }
    return { routes, framePath };
  }

  async function openReview(input) {
    await writeBoundary(input);
    const dir = directory(input);
    if (input.allocate) {
      requireReview(!allocations.has(input.submissionId) && allocations.size < 64, 'review_conflict');
      if (!capability) {
        try { capability = await preflightCapture(input.signal); }
        catch (error) {
          if (input.signal.aborted) throw error;
          const failure = error instanceof ReviewError ? error : new ReviewError('review_capture_failed', 503);
          capability = { available: false, reason: failure.code, ...(failure.detail ? { detail: failure.detail } : {}) };
        }
      }
      await writeBoundary(input);
      const parent = path.posix.dirname(dir);
      if (!exists(parent)) fs.mkdirSync(safePath(parent), { mode: 0o700 });
      requireReview(fs.lstatSync(safePath(parent)).isDirectory(), 'review_unsafe_path');
      const created = [];
      let directoryIdentity;
      try {
        fs.mkdirSync(safePath(dir), { mode: 0o700 });
        directoryIdentity = identity(fs.lstatSync(safePath(dir)));
        const value = { version: 2, submissionId: input.submissionId,
          scope: input.request.scope, preview: input.request.fields,
          requestRef: input.request.requestRef, requestRevision: input.request.revision, state: emptyDraft() };
        exclusiveWrite(`${dir}/working.json`, jsonBytes(value), created);
        allocations.set(input.submissionId, { binding: liveBinding(input), directoryIdentity,
          requestRef: input.request.requestRef, requestRevision: input.request.revision,
          scope: input.request.scope, preview: input.request.fields, seal: null });
      } catch (error) {
        cleanup(created);
        if (directoryIdentity) {
          try {
            const absolute = safePath(dir), stat = fs.lstatSync(absolute);
            if (stat.isDirectory() && sameFile(directoryIdentity, stat)) fs.rmdirSync(absolute);
          } catch { /* Do not remove a nonempty or replaced directory. */ }
        }
        if (error instanceof ReviewError) throw error;
        throw new ReviewError('review_write_failed', 503);
      }
    }
    source(input);
    const working = readWorking(input);
    const live = allocations.has(input.submissionId)
      && same(allocations.get(input.submissionId).binding, liveBinding(input));
    if (live) allocated(input);
    const sealed = exists(`${dir}/provenance.json`);
    const incomplete = !sealed && hasOutput(dir);
    const evidence = sealed ? readEvidence(input, working) : null;
    return { submissionId: input.submissionId, scope: working.value.scope, preview: working.value.preview,
      requestRef: working.value.requestRef, requestRevision: working.value.requestRevision,
      working: working.value.state, workingRevision: working.revision,
      status: !live ? 'historical' : sealed ? 'sealed' : incomplete ? 'incomplete' : 'editing',
      editable: live && !sealed && !incomplete,
      framePath: resources(input, input.origin).framePath,
      capture: capability ?? { available: false, reason: 'review_unavailable' },
      ...(evidence ? { evidence: { report: evidence.report, provenance: evidence.provenance,
        provenanceRevision: evidence.provenanceRevision, snapshots: evidence.snapshots } } : {}),
    };
  }

  async function saveReview(input) {
    await writeBoundary(input);
    allocated(input); onlyWorking(input);
    const prior = readWorking(input);
    requireReview(input.workingRevision === prior.revision, 'review_conflict');
    const state = draftState(input.working);
    assertMarksStay(prior.value.state, state);
    const bytes = jsonBytes({ ...prior.value, state });
    requireReview(bytes.length <= REVIEW_LIMITS.workingBytes);
    const temporary = `${directory(input)}/.working-${randomUUID()}.tmp`;
    const created = [];
    try {
      exclusiveWrite(temporary, bytes, created);
      source(input); allocated(input); onlyWorking(input);
      requireReview(readWorking(input).revision === prior.revision, 'review_conflict');
      fs.renameSync(safePath(temporary), safePath(`${directory(input)}/working.json`));
      requireReview(readWorking(input).revision === hash(bytes), 'review_conflict');
      return { status: 'saved', submissionId: input.submissionId, workingRevision: hash(bytes) };
    } catch (error) {
      if (error instanceof ReviewError) throw error;
      throw new ReviewError('review_write_failed', 503);
    } finally { cleanup(created); }
  }

  /** `state` is the one reviewed screen: a whole version 1 state, or one version 2 snapshot. */
  function validateCapture(capture, state, version) {
    object(capture, ['mode', 'browser', 'colorSpace', 'warnings', 'width', 'height', 'viewport', 'beforeSignature',
      'afterSignature', 'sourceImageRevision', 'overlayRevision', 'selectors', ...(version === 3 ? ['stateRevision'] : [])], version === 3 ? [] : ['scrolls'], 'review_evidence_invalid');
    if (version === 3) requireReview(capture.stateRevision === state.stateRevision, 'review_evidence_invalid');
    const v = state.view.viewport, { documentWidth, documentHeight } = (version === 3 && capture.viewport) || v;
    requireReview(capture.mode === 'fresh-viewport' && capture.colorSpace === 'srgb' && typeof capture.browser === 'string'
      && /^(?:Chrome|Chromium|Edg)\/[\d.]+$/.test(capture.browser)
      && Array.isArray(capture.warnings) && (capture.warnings.length === 1
        || version === 3 && capture.warnings.length === 2 && capture.warnings[1] === HURRIED_WARNING)
      && capture.warnings.every(w => typeof w === 'string' && w.length <= 512)
      // The version 3 report explains this one once for all screens, so its words are fixed.
      && (version !== 3 || capture.warnings[0] === CAPTURE_WARNING)
      && capture.width === v.width * v.deviceScale && capture.height === v.height * v.deviceScale
      // Version 3 records the page size that the capture measured. Nothing else may differ from the reviewed view.
      && same(capture.viewport, { ...v, documentWidth, documentHeight })
      && [documentWidth, documentHeight].every(n => Number.isSafeInteger(n) && n >= 1 && n <= 1000000)
      && isHash(capture.beforeSignature)
      && capture.beforeSignature === capture.afterSignature
      // Version 3 lists the scroll positions once, with its screen, because the capture refuses to continue at any other.
      && (version === 3 || Object.hasOwn(capture, 'scrolls') === Object.hasOwn(state.view, 'scrolls') && same(capture.scrolls, state.view.scrolls))
      && isHash(capture.sourceImageRevision) && isHash(capture.overlayRevision)
      && Array.isArray(capture.selectors), 'review_evidence_invalid');
    // Only historical version-1 seals claimed equality with the host renderer.
    if (version === 1) requireReview(capture.beforeSignature === state.view.signature, 'review_evidence_invalid');
    const selectors = state.annotations.flatMap(a => {
      if (!a.element) return [];
      const projected = projectElement(a.element, a.scrollBasis, state.view.scrolls);
      const target = { annotationId: a.id, selector: a.element.selector, matches: 1 };
      if (version < 3) return [{ ...target, elementRevision: hash(JSON.stringify(version === 1 ? projected : portableElement(projected))) }];
      // The measured box is evidence of its own, so its distance from the reviewed one is checked again at every read.
      const { x, y, width, height } = capture.selectors.find(s => s?.annotationId === a.id)?.rect ?? {}, rect = { x, y, width, height };
      requireReview([x, y, width, height].every(Number.isFinite) && width > 0 && height > 0
        && withinTolerance(projected.rect, rect), 'review_evidence_invalid');
      return [{ ...target, rect, elementRevision: hash(JSON.stringify(capturedElement({ ...projected, rect }))) }];
    });
    requireReview(same(capture.selectors, selectors), 'review_evidence_invalid');
  }
  /** The closed version 3 seal, built one way for writing and for checking. */
  function sealRecord({ value, revision }, snapshots, revisionText, report) {
    return { version: 3, submissionId: value.submissionId, scope: value.scope,
      requestRef: value.requestRef, requestRevision: value.requestRevision, preview: value.preview,
      workingRevision: revision, reportRevision: hash(report), revisionText, snapshots };
  }
  function checkRevisionText(text) {
    if (text === null) return;
    string(text, 32768);
    requireReview(text.trim());
  }
  function verifySnapshots(p, working) {
    const { state } = working.value, submitted = submittedSnapshots(state);
    requireReview(submitted.length && Array.isArray(p.snapshots) && p.snapshots.length === submitted.length, 'review_evidence_invalid');
    const sealed = submitted.map((snapshot, index) => {
      const { imageRevision, capture } = p.snapshots[index] ?? {};
      assertVisibleAnnotations({ ...snapshot, palette: state.palette });
      requireReview(isHash(imageRevision), 'review_evidence_invalid');
      validateCapture(capture, snapshot, 3);
      return sealedSnapshot(snapshot, index, imageRevision, capture);
    });
    const report = buildSnapshotReport(working.value, sealed, p.revisionText);
    // Everything but the pixels, captures, and requested text is recomputed.
    requireReview(same(p, sealRecord(working, sealed, p.revisionText, report)), 'review_evidence_invalid');
    return { report, snapshots: sealed.map(({ id, label, filename, imageRevision, width, height, traceSummary, traceRevision }, index) => ({
      id, label, filename, marks: submitted[index].annotations.length, imageRevision, width, height, traceSummary, traceRevision })) };
  }
  /** Versions 1 and 2 keep their own rules. What they never recorded stays null. */
  function verifyLegacy(p, working) {
    object(p, ['version', 'submissionId', 'scope', 'requestRef', 'requestRevision', 'preview',
      'workingRevision', 'annotationRevision', 'reportRevision', 'imageRevision', 'revisionText', 'capture'], [], 'review_evidence_invalid');
    const { value } = working;
    assertVisibleAnnotations(value.state);
    requireReview(p.submissionId === value.submissionId && same(p.scope, value.scope) && same(p.preview, value.preview)
      && p.requestRef === value.requestRef && p.requestRevision === value.requestRevision
      && p.workingRevision === working.revision
      && p.annotationRevision === hash(JSON.stringify(value.state.annotations))
      && isHash(p.reportRevision) && isHash(p.imageRevision), 'review_evidence_invalid');
    validateCapture(p.capture, value.state, p.version);
    return { report: buildReport(value, p.capture, p.revisionText, p.version),
      snapshots: [{ id: 'S1', label: null, filename: 'annotated.png', marks: value.state.annotations.length,
        imageRevision: p.imageRevision, width: p.capture.width, height: p.capture.height, traceSummary: null, traceRevision: null }] };
  }
  /** Every claim of one bundle except its pixels, checked against its own working file. */
  function readSeal(scope, submissionId, working = storedWorking(scope, submissionId)) {
    const dir = `${path.posix.dirname(scope.specPath)}/reviews/${submissionId}`;
    const bytes = readRegular(`${dir}/provenance.json`, REVIEW_LIMITS.workingBytes), p = parse(bytes);
    requireReview([1, 2, 3].includes(p?.version) && working.value.version === (p.version === 3 ? 2 : 1), 'review_evidence_invalid');
    // Version 3 has one encoding, so an edit that changes no value is still an edit.
    requireReview(p.version !== 3 || bytes.equals(jsonBytes(p)), 'review_evidence_invalid');
    checkRevisionText(p.revisionText);
    const { report, snapshots } = p.version === 3 ? verifySnapshots(p, working) : verifyLegacy(p, working);
    // The images share one limit, checked before any of them is decoded, as it was when they were written.
    requireReview(p.version !== 3 || snapshots.reduce((total, { filename }) => total + fileSize(`${dir}/${filename}`), 0)
      <= REVIEW_LIMITS.pngTotalBytes, 'review_evidence_invalid');
    const reportBytes = readRegular(`${dir}/report.md`, REVIEW_LIMITS.reportBytes);
    requireReview(reportBytes.equals(Buffer.from(report)) && hash(reportBytes) === p.reportRevision, 'review_evidence_invalid');
    return { dir, working, bytes, report, provenance: p, provenanceRevision: hash(bytes), snapshots };
  }
  /** Decoding takes about 9 ms per megapixel, so the history list only asks whether a version 3 file is still the sealed one. */
  function readImage(seal, { filename, imageRevision, width, height }, listed = false) {
    const image = readRegular(`${seal.dir}/${filename}`, REVIEW_LIMITS.pngBytes);
    requireReview(hash(image) === imageRevision, 'review_evidence_invalid');
    const size = listed && seal.provenance.version === 3 ? { width: image.readUInt32BE(16), height: image.readUInt32BE(20) } : decodePng(image);
    requireReview(size.width === width && size.height === height, 'review_evidence_invalid');
    return image;
  }
  /** The working file and seal are still the ones just verified. */
  function assertSealed({ dir, working, bytes }) {
    requireReview(storedWorking(working.value.scope, working.value.submissionId).revision === working.revision
      && readRegular(`${dir}/provenance.json`, REVIEW_LIMITS.workingBytes).equals(bytes), 'review_evidence_invalid');
  }
  // File integrity is shared with history. Live callers below ALSO retain
  // current-source, allocation and in-memory capture attestation validation.
  function readEvidenceFiles(scope, submissionId, working, listed = false) {
    const seal = readSeal(scope, submissionId, working);
    const images = seal.snapshots.map(snapshot => readImage(seal, snapshot, listed));
    assertSealed(seal);
    return { ...seal, images };
  }
  function readEvidence(input, working = readWorking(input)) {
    const evidence = readEvidenceFiles(input.request.scope, input.submissionId, working);
    source(input);
    requireReview(readWorking(input).revision === working.revision, 'review_evidence_invalid');
    return evidence;
  }

  function historyOwner(scope) {
    object(scope, ['kind', 'ideaPath', 'specPath']);
    requireReview(scope.kind === 'feature' && parseIdeaIdentity(scope.ideaPath)
      && parseSpecIdentity(scope.specPath), 'review_invalid_input');
    safePath(scope.ideaPath); safePath(scope.specPath);
    const resolved = resolveFeatureOwner({ root, specPath: scope.specPath });
    requireReview(!resolved.diagnostics.length && resolved.owner?.ideaPath === scope.ideaPath, 'review_source_changed');
  }

  /**
   * Selected-owner sealed history only. No live frame, allocation, saved-state
   * writes, restored waiter, send response, or session/handle credentials.
   * Old source hashes remain historical and need not match today's artifact.
   */
  function readHistory({ scope, submissionId, signal }) {
    signal.throwIfAborted();
    historyOwner(scope);
    const parent = `${path.posix.dirname(scope.specPath)}/reviews`;
    const readOne = (id, listed = false) => {
      requireReview(isUuid(id));
      const working = storedWorking(scope, id);
      const evidence = readEvidenceFiles(scope, id, working, listed);
      historyOwner(scope);
      signal.throwIfAborted();
      return { submissionId: id, scope, preview: working.value.preview,
        status: 'historical', editable: false, report: evidence.report, provenance: evidence.provenance,
        provenanceRevision: evidence.provenanceRevision, snapshots: evidence.snapshots };
    };
    if (submissionId !== undefined) return readOne(submissionId);
    if (!exists(parent)) return { scope, items: [], coverage: { state: 'current', reason: null } };
    const entries = [], items = [];
    let partial = false, bytes = 0;
    const dir = fs.opendirSync(safePath(parent));
    try {
      for (let entry; (entry = dir.readSync());) {
        if (entries.length === 64) { partial = true; break; }
        entries.push(entry);
      }
    } finally { dir.closeSync(); }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      signal.throwIfAborted();
      if (!entry.isDirectory() || !isUuid(entry.name)) { partial = true; continue; }
      try {
        // Working-only reviews are not submissions. A partial seal never
        // supplies a fabricated time, priority, or historical record.
        const bundle = `${parent}/${entry.name}`;
        if (!exists(`${bundle}/provenance.json`)) {
          if (hasOutput(bundle)) partial = true;
          continue;
        }
        // Every image counts against the scan before any of them is read.
        for (const name of ['working.json', 'provenance.json', ...OUTPUTS]) bytes += fileSize(`${bundle}/${name}`);
        if (bytes > 32 * 1024 * 1024) { partial = true; break; }
        const record = readOne(entry.name, true);
        items.push({ submissionId: record.submissionId, preview: record.preview,
          requestRef: record.provenance.requestRef, requestRevision: record.provenance.requestRevision,
          reportRevision: record.provenance.reportRevision, snapshots: record.snapshots });
      } catch { partial = true; }
    }
    historyOwner(scope);
    return { scope, items, coverage: { state: partial ? 'partial' : 'current',
      reason: partial ? 'Some review entries were unreadable, incomplete, or outside the bounded history read.' : null } };
  }

  /** One image of one exact seal. Its name comes from verified position, never from the caller. */
  function readHistoryImage({ scope, submissionId, snapshotId, provenanceRevision, signal }) {
    signal.throwIfAborted();
    historyOwner(scope);
    requireReview(isUuid(submissionId));
    const seal = readSeal(scope, submissionId);
    requireReview(seal.provenanceRevision === provenanceRevision, 'review_evidence_invalid');
    const snapshot = seal.snapshots.find(entry => entry.id === snapshotId);
    requireReview(snapshot);
    const image = readImage(seal, snapshot);
    assertSealed(seal);
    historyOwner(scope);
    signal.throwIfAborted();
    return image;
  }

  async function sealReview(input) {
    await writeBoundary(input);
    const entry = allocated(input);
    onlyWorking(input);
    // Freeze the actual working bytes, not an HTTP-supplied report or image.
    const working = readWorking(input);
    requireReview(input.workingRevision === working.revision, 'review_conflict');
    const { state } = working.value, submitted = submittedSnapshots(state);
    requireReview(submitted.length);
    const revisionText = input.revisionText ?? null;
    checkRevisionText(revisionText);
    /** Any of eight screens can refuse, so a refusal says which one it is about, in words and by its draft ID. A missing browser is about none. */
    const refuse = (error, snapshot) => {
      if (error instanceof ReviewError && error.code !== 'review_browser_missing') {
        error.message = `Screen ${state.snapshots.indexOf(snapshot) + 1} (${snapshot.label}): ${error.message}`;
        error.detail = { ...error.detail, snapshotId: snapshot.id };
      }
      return error;
    };
    for (const snapshot of submitted) {
      try { assertVisibleAnnotations({ ...snapshot, palette: state.palette }); }
      catch (error) { throw refuse(error, snapshot); }
    }
    // Measured before the first capture. A hurried replay can still add its sentence, so it is measured again below.
    assertReportSize(buildSnapshotReport(working.value, pendingSnapshots(state, capability?.browser ?? ''), revisionText));
    const { routes, framePath } = resources(input, input.origin);
    const images = [], sealed = [];
    let total = 0;
    for (const [index, snapshot] of submitted.entries()) {
      try {
        const { image, capture } = await capturePage({ resources: routes, framePath, origin: input.origin,
          state: { ...snapshot, palette: state.palette }, signal: input.signal });
        validateCapture(capture, snapshot, 3);
        const { width, height } = decodePng(image);
        requireReview(width === capture.width && height === capture.height, 'review_evidence_invalid');
        images.push(image);
        sealed.push(sealedSnapshot(snapshot, index, hash(image), capture));
      } catch (error) { throw refuse(error, snapshot); }
      total += images[index].length;
      if (total > REVIEW_LIMITS.pngTotalBytes) throw tooLarge('The images together would exceed the limit of 16 MiB. Remove a screen or its marks.');
      // A changed request, source, or draft ends the sequence between captures;
      // after the last one, this is also the final check before any output.
      await writeBoundary(input);
      allocated(input); onlyWorking(input);
      requireReview(readWorking(input).bytes.equals(working.bytes), 'review_conflict');
    }
    const report = buildSnapshotReport(working.value, sealed, revisionText);
    assertReportSize(report);
    const seal = jsonBytes(sealRecord(working, sealed, revisionText, report));
    requireReview(seal.length <= REVIEW_LIMITS.workingBytes);
    const created = [], dir = directory(input);
    let written = false;
    try {
      exclusiveWrite(`${dir}/report.md`, Buffer.from(report), created);
      for (const [index, image] of images.entries()) exclusiveWrite(`${dir}/${sealed[index].filename}`, image, created);
      source(input); allocated(input);
      requireReview(readWorking(input).bytes.equals(working.bytes), 'review_conflict');
      // Last write is the immutable seal. Never overwrite/recover an old seal.
      exclusiveWrite(`${dir}/provenance.json`, seal, created);
      written = true;
      entry.seal = { provenanceRevision: hash(seal), reportRevision: hash(report), imageRevisions: sealed.map(s => s.imageRevision) };
      readEvidence(input, working);
      return { status: 'sealed', submissionId: input.submissionId, workingRevision: working.revision,
        reportPath: `${dir}/report.md`, imagePaths: sealed.map(s => `${dir}/${s.filename}`),
        provenancePath: `${dir}/provenance.json`, sent: false, applied: false };
    } catch (error) {
      if (!written) cleanup(created);
      if (error instanceof ReviewError) throw error;
      throw new ReviewError('review_write_failed', 503);
    }
  }

  async function readSealedSubmission(input) {
    source(input);
    const entry = allocated(input);
    requireReview(entry.seal, 'review_historical');
    const evidence = readEvidence(input);
    const p = evidence.provenance;
    requireReview(p.requestRef === input.request.requestRef && p.requestRevision === input.request.revision
      && p.revisionText === input.revisionText
      && evidence.provenanceRevision === entry.seal.provenanceRevision && p.reportRevision === entry.seal.reportRevision
      && same(evidence.snapshots.map(s => s.imageRevision), entry.seal.imageRevisions), 'review_evidence_invalid');
    input.signal.throwIfAborted();
    return {
      binding: { ...entry.binding }, submissionId: input.submissionId,
      requestRef: p.requestRef, requestRevision: p.requestRevision, scope: p.scope, preview: p.preview,
      revisionText: p.revisionText, report: { text: evidence.report, revision: p.reportRevision },
      snapshots: evidence.snapshots.map(({ imageRevision, width, height, ...snapshot }, index) => ({
        ...snapshot, image: { bytes: evidence.images[index], revision: imageRevision, width, height } })),
      provenanceRevision: evidence.provenanceRevision,
    };
  }

  return {
    openReview, saveReview, sealReview, readSealedSubmission, readHistory, readHistoryImage,
    readResource(input) {
      const { routes } = resources(input, input.origin);
      const file = routes.get(input.resourcePath);
      requireReview(file && input.resourcePath.startsWith(`/review-source/${input.submissionId}/`), 'review_unavailable');
      return file;
    },
    dispose() { closed = true; allocations.clear(); },
  };
}
