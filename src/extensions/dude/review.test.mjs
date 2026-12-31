// @ts-check
/**
 * T010 regressions for the exact-owner Review adapter and its data boundary.
 *
 * Filesystem cases use only disposable workspaces. Browser-backed capture and
 * the mounted engine are exercised by scripts/dude-canvas-ui/browser.test.mjs;
 * this file keeps storage, restoration, validation, and report behavior
 * independently runnable under the ordinary Node test runner.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomFillSync, randomUUID } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createReview, ReviewError, REVIEW_LIMITS } from './lib/review.mjs';
import {
  CAPTURE_WARNING,
  assertImageSize,
  assertVisibleAnnotations,
  buildReport,
  buildSnapshotReport,
  draftState,
  hash,
  imageTooLarge,
  jsonBytes,
  pendingSnapshots,
  workingState,
} from './lib/review/data.mjs';
import { decodePng } from './lib/review/png.mjs';
import {
  BADGE_PAINT,
  anchorMatches,
  captureAnchorMatches,
  BADGE_RADIUS,
  badgeAnchor,
  bounds,
  clipHidesAnchor,
  constrainBox,
  constrainSegment,
  cursorForHandle,
  evidencePoints,
  handlesFor,
  hitBoundary,
  hitTest,
  insideClip,
  moveBy,
  paintClip,
  portableElement,
  probePoint,
  projectAnnotation,
  projectElement,
  resizeBy,
  withinClip,
} from './ui/review/geometry.mjs';
import { PAUSE_REASONS, UNSUPPORTED_REASONS, imageIsStatic, joinDates, validScrolls } from './ui/review/inspector.mjs';
import { rememberCaret, restoreCaret } from './ui/review/panel.mjs';
import { markerSvg, renderAnnotation } from './ui/review/shapes.mjs';

let sequence = 0;

/** @param {string} root @param {string} relative @param {string|Buffer} value */
function write(root, relative, value) {
  const absolute = path.join(root, ...relative.split('/'));
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, value);
}

/** @param {string} root @param {string} relative */
function read(root, relative) {
  return fs.readFileSync(path.join(root, ...relative.split('/')));
}

/** @param {string} root */
function snapshot(root) {
  /** @type {Map<string, {type:string,bytes?:Buffer,target?:string}>} */
  const result = new Map();
  /** @param {string} directory */
  function visit(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })
      .sort((left, right) => left.name.localeCompare(right.name))) {
      const absolute = path.join(directory, entry.name);
      const relative = path.relative(root, absolute).split(path.sep).join('/');
      const stat = fs.lstatSync(absolute);
      if (stat.isSymbolicLink()) {
        result.set(relative, { type: 'symlink', target: fs.readlinkSync(absolute) });
      } else if (stat.isDirectory()) {
        result.set(relative, { type: 'directory' });
        visit(absolute);
      } else {
        assert.equal(stat.isFile(), true, `unsupported fixture entry ${relative}`);
        result.set(relative, { type: 'file', bytes: fs.readFileSync(absolute) });
      }
    }
  }
  visit(root);
  return result;
}

/**
 * @param {string} root
 * @param {string} number
 * @param {string} slug
 * @param {{html?:string,assets?:Record<string,string|Buffer>,status?:string}} [options]
 */
function createFeature(root, number, slug, options = {}) {
  const directory = `.dude/specs/${number}-${slug}`;
  const ideaPath = `.dude/ideas/${number}-${slug}.md`;
  const specPath = `${directory}/spec.md`;
  const artifactPath = `${directory}/design/mock.html`;
  const defaultAssets = {
    'mock.css': 'html { color-scheme: light dark; }\nmain { color: #123456; }\n',
    'copy.json': '{"label":"fixture"}\n',
    'logo.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect width="24" height="24" fill="#246"/></svg>\n',
    'fixture.woff': Buffer.from('declared-font-route-fixture'),
  };
  const assets = { ...defaultAssets, ...options.assets };
  const html = options.html ?? [
    '<!doctype html>',
    '<meta charset="utf-8">',
    '<link rel="stylesheet" href="mock.css">',
    '<main id="fixture">Fixture <img alt="logo" src="logo.svg"></main>',
    '',
  ].join('\n');
  write(root, artifactPath, html);
  for (const [name, value] of Object.entries(assets)) write(root, `${directory}/design/${name}`, value);
  write(root, specPath, [
    '---',
    `title: ${slug}`,
    `preview_path: ${artifactPath}`,
    '---',
    '',
    `# ${slug}`,
    '',
  ].join('\n'));
  write(root, `${directory}/tasks.md`, '- [ ] T001@aaaaaaaa Fixture task\n');
  write(root, ideaPath, [
    '---',
    `title: ${slug}`,
    `slug: ${slug}`,
    `status: ${options.status ?? 'defined'}`,
    `spec_path: ${specPath}`,
    '---',
    '',
    '## Idea',
    '',
    `${slug} review fixture.`,
    '',
  ].join('\n'));
  const assetEntries = Object.keys(assets).map((name) => {
    const assetPath = `${directory}/design/${name}`;
    return { path: assetPath, revision: hash(read(root, assetPath)) };
  });
  return {
    root,
    directory,
    ideaPath,
    specPath,
    artifactPath,
    preview: {
      artifact: { path: artifactPath, revision: hash(read(root, artifactPath)) },
      assets: assetEntries,
    },
    scope: { kind: /** @type {'feature'} */ ('feature'), ideaPath, specPath },
  };
}

/** @param {ReturnType<typeof createFeature>} feature @param {Partial<any>} [overrides] */
function requestFor(feature, overrides = {}) {
  return {
    owner: 'dude-spec-lead',
    requestRef: `review-${++sequence}`,
    scope: feature.scope,
    source: { kind: 'file', path: feature.ideaPath, revision: hash(read(feature.root, feature.ideaPath)) },
    revision: `request-revision-${sequence}`,
    class: 'preview',
    prompt: 'Review this exact mock.',
    whyHuman: 'Visual feedback requires the user.',
    unblocks: 'The design owner can revise the canonical mock.',
    blocking: true,
    fields: feature.preview,
    ...overrides,
  };
}

/**
 * @param {string} root
 * @param {any} request
 * @param {{submissionId?:string,allocate?:boolean,binding?:Partial<any>,checkCurrent?:()=>Promise<void>}} [options]
 */
function adapterInput(root, request, options = {}) {
  const controller = new AbortController();
  const binding = {
    workspaceId: 'workspace-fixture',
    sessionId: 'session-fixture',
    providerGeneration: 'generation-fixture',
    toolCallId: 'tool-fixture',
    requestHandle: 'request-handle-fixture',
    ...options.binding,
  };
  return {
    root: path.resolve(root),
    ...binding,
    request,
    submissionId: options.submissionId ?? randomUUID(),
    allocate: options.allocate ?? true,
    origin: 'http://127.0.0.1:43123',
    signal: controller.signal,
    checkCurrent: options.checkCurrent ?? (async () => {}),
    controller,
  };
}

function palette() {
  return {
    stroke: '#d13438',
    background: '#ffffff',
    foreground: '#242424',
    highlightFill: '#fff4ce',
    highlightStroke: '#c19c00',
    selection: '#0f6cbd',
    fontFamily: 'Segoe UI',
  };
}

/** @param {{width?:number,height?:number,scrollX?:number,scrollY?:number,deviceScale?:number,theme?:'light'|'dark'}} [options] */
function view(options = {}) {
  const viewport = {
    width: options.width ?? 800,
    height: options.height ?? 600,
    scrollX: options.scrollX ?? 0,
    scrollY: options.scrollY ?? 0,
    deviceScale: options.deviceScale ?? 1,
    theme: options.theme ?? 'light',
    documentWidth: 800,
    documentHeight: 1200,
  };
  return { viewport, signature: hash(`view:${JSON.stringify(viewport)}`) };
}

/** @param {Partial<any>} [overrides] */
function annotation(overrides = {}) {
  return {
    id: randomUUID(),
    tool: 'box',
    x1: 80,
    y1: 90,
    x2: 220,
    y2: 180,
    comment: '',
    replacement: '',
    styleNote: '',
    element: null,
    ...overrides,
  };
}

/** @param {Partial<any>} [overrides] */
function savedState(overrides = {}) {
  return {
    annotations: [annotation()],
    notes: '',
    tool: 'box',
    selectedId: null,
    caret: null,
    view: view(),
    palette: palette(),
    ...overrides,
  };
}

const TARGET = Object.freeze({ selector: '#field', tag: 'input', type: 'text', name: 'field' });

/** One locked version 2 screen. @param {Partial<any>} [overrides] */
function screen(overrides = {}) {
  const { viewport, signature } = view();
  return {
    id: randomUUID(),
    label: 'Screen A',
    trace: [],
    view: { viewport, scrolls: [], signature },
    stateRevision: hash('reached state'),
    annotations: [annotation()],
    ...overrides,
  };
}

/** One version 2 draft. @param {Partial<any>} [overrides] */
function draft(overrides = {}) {
  return {
    snapshots: [screen()],
    notes: '',
    palette: palette(),
    tool: 'box',
    selectedId: null,
    caret: null,
    ...overrides,
  };
}

/** @param {unknown} error @param {string} code */
function isReviewError(error, code) {
  return error instanceof ReviewError && error.code === code;
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value >>> 0;
});

/** @param {Buffer} bytes */
function crc32(bytes) {
  let value = 0xffffffff;
  for (const byte of bytes) value = (value >>> 8) ^ CRC_TABLE[(value ^ byte) & 255];
  return (value ^ 0xffffffff) >>> 0;
}

/** @param {string} type @param {Buffer} data */
function pngChunk(type, data) {
  const name = Buffer.from(type);
  const result = Buffer.alloc(data.length + 12);
  result.writeUInt32BE(data.length, 0);
  name.copy(result, 4);
  data.copy(result, 8);
  result.writeUInt32BE(crc32(Buffer.concat([name, data])), result.length - 4);
  return result;
}

/** @param {number} width @param {number} height @param {number} [shade] Tells one fixture image from the next. */
function png(width, height, shade = 0) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const rows = Buffer.concat(Array.from({ length: height }, (_, y) => Buffer.concat([
    Buffer.from([0]),
    Buffer.from(Array.from({ length: width * 4 }, (_unused, index) => (
      index % 4 === 3 ? 255 : (index + y * 17 + shade * 40) % 256
    ))),
  ])));
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(rows)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/** The same picture in a file of exactly this size. @param {number} width @param {number} height @param {number} bytes */
function paddedPng(width, height, bytes) {
  const image = png(width, height), end = image.length - 12;
  return Buffer.concat([image.subarray(0, end), pngChunk('prVt', Buffer.alloc(bytes - image.length - 12)), image.subarray(end)]);
}

/** Every image opened while `work` runs. @template T @param {()=>T} work @returns {{result:T,opened:string[]}} */
function imagesOpened(work) {
  const { openSync } = fs, opened = /** @type {string[]} */ ([]);
  fs.openSync = /** @type {any} */ ((target, ...rest) => {
    if (String(target).endsWith('.png')) opened.push(path.relative(path.dirname(path.dirname(String(target))), String(target)).split(path.sep).join('/'));
    return /** @type {any} */ (openSync)(target, ...rest);
  });
  try { return { result: work(), opened }; } finally { fs.openSync = openSync; }
}

/**
 * Create immutable Review evidence through the same serialized formats the
 * production history reader validates. This deliberately supplies no live
 * allocation, invocation, provider, session, or request-handle state.
 * @param {string} root
 * @param {ReturnType<typeof createFeature>} feature
 * @param {{
 *   submissionId?:string,
 *   requestRef?:string,
 *   requestRevision?:string,
 *   revisionText?:string|null,
 *   version?:1|2,
 *   state?:any,
 *   capture?:Record<string,unknown>,
 * }} [options]
 */
function sealedHistory(root, feature, options = {}) {
  const submissionId = options.submissionId ?? randomUUID();
  const version = options.version ?? 1;
  const state = options.state ?? savedState({
    annotations: [annotation({ x1: 40, y1: 40, x2: 120, y2: 90, comment: 'Retained historical feedback.' })],
    view: view({ width: 320, height: 240 }),
  });
  const working = {
    version: 1,
    submissionId,
    scope: feature.scope,
    preview: feature.preview,
    requestRef: options.requestRef ?? `history-${submissionId}`,
    requestRevision: options.requestRevision ?? 'history-request-revision',
    state,
  };
  const workingBytes = jsonBytes(working);
  const localSignature = version === 1
    ? state.view.signature
    : hash(`history-capture:${submissionId}`);
  const selectors = state.annotations.flatMap((entry) => {
    if (!entry.element) return [];
    const projected = projectElement(entry.element, entry.scrollBasis, state.view.scrolls);
    return [{
      annotationId: entry.id,
      selector: entry.element.selector,
      matches: 1,
      elementRevision: hash(JSON.stringify(
        version === 1 ? projected : portableElement(projected),
      )),
    }];
  });
  const capture = {
    mode: 'fresh-viewport',
    browser: 'Chromium/133.0.0.0',
    colorSpace: 'srgb',
    warnings: ['Fresh source rendering.'],
    width: state.view.viewport.width * state.view.viewport.deviceScale,
    height: state.view.viewport.height * state.view.viewport.deviceScale,
    viewport: state.view.viewport,
    beforeSignature: localSignature,
    afterSignature: localSignature,
    ...(Object.hasOwn(state.view, 'scrolls') ? { scrolls: state.view.scrolls } : {}),
    sourceImageRevision: hash('history-source-image'),
    overlayRevision: hash('history-overlay'),
    selectors,
    ...options.capture,
  };
  const revisionText = options.revisionText === undefined ? 'Revise this exact source.' : options.revisionText;
  const report = buildReport(working, capture, revisionText, version);
  const image = png(capture.width, capture.height);
  const provenance = {
    version,
    submissionId,
    scope: feature.scope,
    requestRef: working.requestRef,
    requestRevision: working.requestRevision,
    preview: feature.preview,
    workingRevision: hash(workingBytes),
    annotationRevision: hash(JSON.stringify(state.annotations)),
    reportRevision: hash(report),
    imageRevision: hash(image),
    revisionText,
    capture,
  };
  const directory = `${feature.directory}/reviews/${submissionId}`;
  write(root, `${directory}/working.json`, workingBytes);
  write(root, `${directory}/report.md`, report);
  write(root, `${directory}/annotated.png`, image);
  write(root, `${directory}/provenance.json`, jsonBytes(provenance));
  return { submissionId, directory, working, workingBytes, report, image, provenance };
}

/**
 * A version 3 bundle. Its records are spelled out from the plan's closed contract,
 * so a writer or reader that drifts from them fails here. Its report comes from
 * the production builder, and another test pins the exact bytes of that.
 * `measured` changes what the capture of one screen found: its page size, or the
 * box and text of its first target.
 * @param {string} root
 * @param {ReturnType<typeof createFeature>} feature
 * @param {{submissionId?:string,revisionText?:string|null,state?:any,image?:(index:number,width:number,height:number)=>Buffer,warnings?:(index:number)=>string[],measured?:(index:number)=>{page?:Record<string,number>,box?:Record<string,number>,text?:string}}} [options]
 */
function sealedSnapshots(root, feature, options = {}) {
  const submissionId = options.submissionId ?? randomUUID();
  const revisionText = options.revisionText === undefined ? 'Revise both screens.' : options.revisionText;
  const state = options.state ?? draft({
    snapshots: [
      screen({ trace: [{ kind: 'click', target: TARGET, x: 0.5, y: 0.25 }], view: { ...screen().view, viewport: view({ width: 320, height: 240 }).viewport } }),
      screen({ label: 'Unmarked', annotations: [] }),
      screen({ label: 'Screen A', view: { ...screen().view, viewport: view({ width: 200, height: 160 }).viewport }, annotations: [annotation({ x1: 40, y1: 40, x2: 120, y2: 90 })] }),
    ],
  });
  const working = {
    version: 2, submissionId, scope: feature.scope, preview: feature.preview,
    requestRef: `snapshots-${submissionId}`, requestRevision: 'snapshots-request-revision', state,
  };
  const workingBytes = jsonBytes(working);
  const images = [];
  const snapshots = state.snapshots.filter(({ annotations }) => annotations.length).map((entry, index) => {
    const { viewport, scrolls } = entry.view;
    const width = viewport.width * viewport.deviceScale, height = viewport.height * viewport.deviceScale;
    const image = options.image?.(index, width, height) ?? png(width, height, index), measured = options.measured?.(index) ?? {};
    images.push(image);
    const count = (...kinds) => entry.trace.filter(({ kind }) => kinds.includes(kind)).length;
    return {
      id: `S${index + 1}`,
      label: entry.label,
      filename: `snapshot-0${index + 1}.png`,
      imageRevision: hash(image),
      width,
      height,
      viewport,
      scrolls,
      traceSummary: { steps: entry.trace.length, clicks: count('click', 'drag'), edits: count('input', 'change'), keys: count('key') },
      traceRevision: hash(JSON.stringify(entry.trace)),
      annotationRevision: hash(JSON.stringify(entry.annotations)),
      capture: {
        mode: 'fresh-viewport', browser: 'Chromium/133.0.0.0', colorSpace: 'srgb', warnings: options.warnings?.(index) ?? [CAPTURE_WARNING],
        width, height, viewport: { ...viewport, ...measured.page },
        beforeSignature: hash(`capture ${index}`), afterSignature: hash(`capture ${index}`),
        stateRevision: entry.stateRevision,
        sourceImageRevision: hash(`source ${index}`), overlayRevision: hash(`overlay ${index}`),
        selectors: entry.annotations.filter(({ element }) => element).map((mark, position) => {
          const projected = projectElement(mark.element, mark.scrollBasis, scrolls), { selector, tag } = projected;
          const { box, text = projected.text } = position ? {} : measured, rect = { ...projected.rect, ...box };
          return { annotationId: mark.id, selector, matches: 1, rect,
            elementRevision: hash(JSON.stringify({ selector, selectorMatches: 1, tag, text, rect })) };
        }),
      },
    };
  });
  const report = buildSnapshotReport(working, snapshots, revisionText);
  const provenance = {
    version: 3, submissionId, scope: feature.scope, requestRef: working.requestRef, requestRevision: working.requestRevision,
    preview: feature.preview, workingRevision: hash(workingBytes), reportRevision: hash(report), revisionText, snapshots,
  };
  const directory = `${feature.directory}/reviews/${submissionId}`;
  write(root, `${directory}/working.json`, workingBytes);
  write(root, `${directory}/report.md`, report);
  images.forEach((image, index) => write(root, `${directory}/snapshot-0${index + 1}.png`, image));
  write(root, `${directory}/provenance.json`, jsonBytes(provenance));
  return { submissionId, directory, working, report, images, provenance, provenanceRevision: hash(jsonBytes(provenance)) };
}

/** @param {any} adapter @param {any} scope @param {Partial<any>} [selected] */
const history = (adapter, scope, selected = {}) => adapter.readHistory({ scope, ...selected, signal: new AbortController().signal });
/** @param {any} adapter @param {any} scope @param {any} selected */
const historyImage = (adapter, scope, selected) => adapter.readHistoryImage({ scope, ...selected, signal: new AbortController().signal });

test('ReviewError exposes only closed, bounded capture diagnostic fields', () => {
  // Arrange
  const callerDetail = {
    stage: 'protocol',
    exitCode: 23,
    signal: 'SIGTERM',
    cleanupUncertain: true,
    stderr: 'DO_NOT_ECHO_STDERR',
    raw: 'DO_NOT_ECHO_RAW',
    path: '/private/DO_NOT_ECHO_PATH',
    env: { TOKEN: 'DO_NOT_ECHO_TOKEN' },
    command: ['DO_NOT_ECHO_COMMAND'],
    log: 'DO_NOT_ECHO_LOG',
  };
  const closedStages = [
    'launch', 'pipe_read', 'pipe_write', 'protocol',
    'child_exit', 'command_timeout', 'cleanup',
  ];

  // Act
  const accepted = new ReviewError('review_capture_failed', 503, callerDetail);
  const acceptedStages = closedStages.map(
    (stage) => new ReviewError('review_capture_failed', 503, { stage }).detail?.stage,
  );
  const rejected = new ReviewError('review_capture_failed', 503, {
    stage: 'transport',
    exitCode: 4_294_967_296,
    signal: 'NOT_AN_OS_SIGNAL',
    cleanupUncertain: false,
    raw: 'DO_NOT_ECHO_UNKNOWN',
  });

  // Assert
  assert.deepEqual(acceptedStages, closedStages);
  assert.deepEqual(accepted.detail, {
    stage: 'protocol',
    exitCode: 23,
    signal: 'SIGTERM',
    cleanupUncertain: true,
  });
  assert.equal(Object.hasOwn(rejected, 'detail'), false);
  assert.doesNotMatch(
    `${accepted.message}\n${JSON.stringify(accepted)}\n${rejected.message}\n${JSON.stringify(rejected)}`,
    /DO_NOT_ECHO|private|TOKEN|COMMAND/,
  );
});

test('100 a refusal adds a fixed reason and two draft IDs to its words, and keeps them when cleanup fails too', () => {
  // Arrange
  const snapshotId = randomUUID(), annotationId = randomUUID(), cleanup = ' Cleanup of the capture browser or its temporary profile could not be confirmed.';
  const plain = new ReviewError('review_transient_unsupported', 503), limit = imageTooLarge(), words = limit.message;

  // Act + Assert
  for (const [reason, sentence] of Object.entries(UNSUPPORTED_REASONS)) {
    const refused = new ReviewError('review_transient_unsupported', 503, { reason });
    assert.deepEqual([refused.message, refused.detail], [`${plain.message} ${sentence}`, { reason }]);
  }
  assert.deepEqual(new ReviewError('review_anchor_invalid', 409, { snapshotId, annotationId }).detail, { snapshotId, annotationId });
  // A capture names one of the seven. The two others belong to Pause alone.
  const pauseOnly = Object.keys(PAUSE_REASONS).map((reason) => ({ reason }));
  assert.deepEqual([Object.keys(UNSUPPORTED_REASONS).length, pauseOnly.length], [7, 2]);
  for (const detail of [...pauseOnly, { reason: 'constructor' }, { reason: '<b>Mock</b>' }, { snapshotId: 'S1' }, { annotationId: 'S1-2' }, { annotationId: 2 }]) {
    const refused = new ReviewError('review_transient_unsupported', 503, detail);
    assert.deepEqual([refused.message, refused.detail], [plain.message, undefined], JSON.stringify(detail));
  }
  assert.equal(limit.uncertain().uncertain(), limit, 'the refusal stays the first thing that went wrong');
  assert.deepEqual([limit.message, limit.detail], [`${words}${cleanup}`, { cleanupUncertain: true }]);
});

test('review data preserves literal authored text, caret ranges, geometry, and complete PNG validation', () => {
  // Arrange
  const id = randomUUID();
  const literal = '  第一\u00a0line\n```` nested ` fence\nfinal  ';
  const target = {
    selector: '#primary',
    selectorMatches: 1,
    tag: 'button',
    text: 'Save\u00a0now',
    rect: { x: 30, y: 40, width: 140, height: 36 },
    styles: { color: 'rgb(17, 34, 51)', 'font-family': '"Segoe UI"' },
  };
  const state = savedState({
    annotations: [annotation({
      id,
      tool: 'comment',
      x1: 96,
      y1: 112,
      x2: 96,
      y2: 112,
      comment: literal,
      replacement: 'Replace\u00a0verbatim',
      styleNote: 'font-weight: 600',
      element: target,
    })],
    notes: `Notes:\n${literal}`,
    tool: 'comment',
    selectedId: id,
    caret: { id, field: 'comment', start: 2, end: 10, direction: 'backward' },
  });
  const working = {
    submissionId: randomUUID(),
    scope: { kind: 'feature', ideaPath: '.dude/ideas/001-a.md', specPath: '.dude/specs/001-a/spec.md' },
    preview: {
      artifact: { path: '.dude/specs/001-a/design/mock.html', revision: hash('mock') },
      assets: [],
    },
    requestRef: 'literal-review',
    requestRevision: 'revision-a',
    state,
  };
  const capture = {
    width: 800,
    height: 600,
    mode: 'fresh-viewport',
    warnings: ['Fresh source rendering.'],
  };
  const textarea = {
    selectionStart: 2,
    selectionEnd: 10,
    selectionDirection: 'backward',
    calls: [],
    setSelectionRange(...args) { this.calls.push(args); },
  };

  // Act
  const validated = workingState(state);
  assertVisibleAnnotations(validated);
  const report = buildReport(working, capture, literal);
  const remembered = rememberCaret(/** @type {any} */ (textarea), id);
  const restored = restoreCaret(/** @type {any} */ (textarea), remembered, id);
  const validPng = png(7, 5);
  const decoded = decodePng(validPng);

  // Assert
  assert.deepEqual(validated, state, 'validation does not normalize, trim, or replace authored bytes');
  assert.equal(report.includes(literal), true);
  assert.match(report, /Revise the canonical mock through its design owner/);
  assert.match(report, /not approval or authority to edit production UI/);
  assert.match(report, /Captured target \(exactly one visible match\)/);
  assert.match(report, /`````text\n  第一\u00a0line\n```` nested ` fence\nfinal  \n`````/);
  assert.deepEqual(remembered, { id, field: 'comment', start: 2, end: 10, direction: 'backward' });
  assert.equal(restored, true);
  assert.deepEqual(textarea.calls, [[2, 10, 'backward']]);
  assert.equal(restoreCaret(/** @type {any} */ (textarea), remembered, 'another-id'), false);
  assert.deepEqual({ width: decoded.width, height: decoded.height, bytes: decoded.pixels.length }, {
    width: 7,
    height: 5,
    bytes: 7 * 5 * 4,
  });

  const badCrc = Buffer.from(validPng);
  badCrc[badCrc.length - 8] ^= 1;
  assert.throws(() => decodePng(badCrc), (error) => isReviewError(error, 'review_evidence_invalid'));
  const trailing = Buffer.concat([validPng, Buffer.from([0])]);
  assert.throws(() => decodePng(trailing), (error) => isReviewError(error, 'review_evidence_invalid'));
  assert.equal(imageIsStatic(validPng), true);
  assert.equal(imageIsStatic(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><animate attributeName="x"/></svg>')), false);
  assert.equal(imageIsStatic(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>')), true);
});

test('geometry stays in document CSS pixels for hit testing, constrained drawing, handles, and evidence anchors', () => {
  // Arrange
  const box = annotation({ x1: 200, y1: 180, x2: 80, y2: 90 });
  const line = annotation({ tool: 'line', x1: 20, y1: 30, x2: 120, y2: 130 });

  // Act + Assert
  assert.deepEqual(bounds(box), { x: 80, y: 90, width: 120, height: 90 });
  assert.equal(hitTest(box, { x: 80, y: 130 }), true);
  assert.equal(hitTest(box, { x: 140, y: 130 }), true, 'a box answers to its whole marked face');
  assert.equal(hitTest(box, { x: 140, y: 260 }), false, 'the marked face ends with the drawing');
  assert.deepEqual(constrainBox({ x: 10, y: 10 }, { x: 30, y: 50 }), { x: 50, y: 50 });
  assert.deepEqual(constrainSegment({ x: 10, y: 10 }, { x: 80, y: 20 }), { x: 80, y: 10 });
  assert.deepEqual(handlesFor(line), [
    { name: 'p1', x: 20, y: 30 },
    { name: 'p2', x: 120, y: 130 },
  ]);
  assert.deepEqual(evidencePoints(line), [
    { x: 20, y: 30 },
    { x: 70, y: 80 },
    { x: 120, y: 130 },
  ]);
  moveBy(box, 5, 7);
  assert.deepEqual(bounds(box), { x: 85, y: 97, width: 120, height: 90 });
  resizeBy(box, 'se', { x: 260, y: 240 });
  assert.deepEqual(bounds(box), { x: 85, y: 97, width: 175, height: 143 });
});

test('a press answers to an annotation number where that number is painted, and to a box face', () => {
  // Arrange
  const box = annotation({ x1: 120, y1: 140, x2: 300, y2: 260 });
  const line = annotation({ tool: 'line', x1: 120, y1: 140, x2: 320, y2: 300 });
  const circle = annotation({ tool: 'circle', x1: 120, y1: 140, x2: 320, y2: 300 });
  const pin = annotation({ tool: 'comment', x1: 400, y1: 420, x2: 400, y2: 420 });
  const viewport = { scrollX: 0, scrollY: 0, width: 800, height: 600 };
  const free = paintClip(viewport);
  const pushed = paintClip(viewport, { left: 100, top: 220, right: 420, bottom: 520 });

  // Act
  const freeBadge = badgeAnchor(box, free);
  const pushedBadge = badgeAnchor(box, pushed);

  // Assert
  assert.deepEqual(freeBadge, { x: 111, y: 131 });
  assert.deepEqual(pushedBadge, { x: 111, y: 229.75 },
    'the renderer-independent clip boundary fixes the moved badge location');
  assert.equal(hitTest(box, freeBadge, free), true, 'the number answers for the annotation it labels');
  assert.equal(hitTest(box, pushedBadge, pushed), true, 'a moved badge answers where it is drawn');
  assert.equal(hitTest(box, freeBadge, pushed), false, 'and not where it is no longer drawn');
  assert.equal(hitTest(line, badgeAnchor(line, free), free), true, 'a segment badge answers beside its tail');
  assert.equal(hitTest(line, { x: 300, y: 160 }, free), false, 'a line is still only its line');
  assert.equal(hitTest(circle, { x: 220, y: 220 }, free), false, 'a circle is still only its ring');
  assert.equal(badgeAnchor(pin, free), null, 'the comment marker already draws its own number');
  assert.equal(hitTest(pin, { x: 425, y: 420 }, free), false, 'so no badge widens its radius');
  assert.equal(hitTest(box, { x: 210, y: 200 }, free), true, 'a box answers to its whole marked face');
});

test('drawing-mode grabs answer only to a selected shape boundary, ring, or stroke', () => {
  // Arrange
  const box = annotation({ x1: 120, y1: 140, x2: 300, y2: 260 });
  const highlight = annotation({ tool: 'highlight', x1: 300, y1: 140, x2: 120, y2: 260 });
  const circle = annotation({ tool: 'circle', x1: 120, y1: 140, x2: 320, y2: 300 });
  const line = annotation({ tool: 'line', x1: 120, y1: 140, x2: 320, y2: 300 });
  const arrow = annotation({ tool: 'arrow', x1: 120, y1: 140, x2: 320, y2: 140 });
  const pin = annotation({ tool: 'comment', x1: 400, y1: 420, x2: 400, y2: 420 });
  const thin = annotation({ x1: 200, y1: 200, x2: 206, y2: 206 });
  const viewport = { scrollX: 0, scrollY: 0, width: 800, height: 600 };
  const free = paintClip(viewport);

  // Act + Assert: the painted edge answers, the face inside it does not.
  assert.equal(hitBoundary(box, { x: 120, y: 200 }), true, 'the left edge is a move target');
  assert.equal(hitBoundary(box, { x: 127, y: 200 }), true, 'the existing 8 px body tolerance is unchanged');
  assert.equal(hitBoundary(box, { x: 129, y: 200 }), false, 'just inside that tolerance is drawing space');
  assert.equal(hitBoundary(box, { x: 210, y: 200 }), false, 'a box face is not a drawing-mode grab target');
  assert.equal(hitTest(box, { x: 210, y: 200 }, free), true, 'while Select still answers to that same face');
  assert.equal(hitBoundary(box, { x: 210, y: 400 }), false, 'and the mark ends with its drawing');
  assert.equal(hitBoundary(highlight, { x: 300, y: 200 }), true,
    'a reversed highlight answers on its painted edge');
  assert.equal(hitBoundary(highlight, { x: 210, y: 200 }), false, 'but not across its whole fill');
  assert.equal(hitBoundary(box, badgeAnchor(box, free)), false, 'a number badge adds no drawing-mode target');
  assert.equal(hitTest(box, badgeAnchor(box, free), free), true, 'though Select keeps answering to it');

  // Act + Assert: a circle keeps its ring, and segments their stroke.
  assert.equal(hitBoundary(circle, { x: 120, y: 220 }), true, 'a circle answers on its ring');
  assert.equal(hitBoundary(circle, { x: 220, y: 220 }), false, 'never inside the enclosed area');
  assert.equal(hitBoundary(circle, { x: 125, y: 145 }), false,
    'and never on the enclosing rectangle corner it does not paint');
  assert.equal(hitBoundary(line, { x: 220, y: 220 }), true, 'a line answers along its stroke');
  assert.equal(hitBoundary(line, { x: 300, y: 160 }), false, 'not across its bounding box');
  assert.equal(hitBoundary(arrow, { x: 220, y: 149 }), true,
    'an arrow keeps the existing +2 stroke allowance');
  assert.equal(hitBoundary(arrow, { x: 220, y: 151 }), false, 'and nothing past it');
  assert.equal(hitBoundary(pin, { x: 400, y: 420 }), false, 'a comment pin gains no drawing-mode grab');
  assert.equal(hitTest(pin, { x: 400, y: 420 }, free), true, 'its existing Select behavior is unchanged');
  assert.equal(hitBoundary(thin, { x: 203, y: 203 }), true,
    'a shape thinner than two tolerances has no interior left to draw in');

  // Act + Assert: a grab must land where the affordance is actually painted.
  const clipped = paintClip(viewport, { left: 100, top: 220, right: 420, bottom: 520 });
  assert.equal(withinClip({ x: 210, y: 300 }, clipped), true, 'a visible point is inside its paint region');
  assert.equal(withinClip({ x: 210, y: 200 }, clipped), false, 'a clipped-away point is not');
  assert.equal(withinClip({ x: 210, y: 300 }, null), false, 'and an unusable region reaches nothing');

  // Act + Assert: each handle names the resize it performs.
  assert.deepEqual(handlesFor(box).map(h => cursorForHandle(box, h.name)),
    ['nwse-resize', 'nesw-resize', 'nwse-resize', 'nesw-resize'],
    'corners follow the platform diagonal pair');
  assert.equal(cursorForHandle(arrow, 'p2'), 'ew-resize', 'a horizontal segment end resizes sideways');
  assert.equal(cursorForHandle(annotation({ tool: 'line', x1: 0, y1: 0, x2: 0, y2: 100 }), 'p1'),
    'ns-resize', 'a vertical segment end resizes up and down');
  assert.equal(cursorForHandle(line, 'p1'), 'nwse-resize', 'and a diagonal follows its own direction');
  assert.equal(cursorForHandle(annotation({ tool: 'line', x1: 0, y1: 100, x2: 100, y2: 0 }), 'p2'),
    'nesw-resize', 'including the opposite diagonal');
});

test('server Send validation accepts optional blank numbered comment pins', () => {
  // Arrange
  const target = {
    selector: '#feedback-target',
    selectorMatches: 1,
    tag: 'button',
    text: 'Visible feedback target',
    rect: { x: 40, y: 40, width: 180, height: 60 },
    styles: { color: 'rgb(36, 36, 36)', display: 'block' },
  };
  const legalBlankShapes = workingState(savedState({
    annotations: [
      annotation({ tool: 'box', x1: 60, y1: 80, x2: 180, y2: 160 }),
      annotation({ tool: 'arrow', x1: 240, y1: 220, x2: 340, y2: 120 }),
    ],
  }));
  const blankComment = workingState(savedState({
    tool: 'comment',
    annotations: [annotation({
      tool: 'comment',
      x1: 120,
      y1: 100,
      x2: 120,
      y2: 100,
      element: target,
    })],
  }));
  const replacementOnlyComment = workingState({
    ...blankComment,
    annotations: [{
      ...blankComment.annotations[0],
      replacement: 'Use the shorter visible label.',
    }],
  });

  // Act
  const shapeResult = (() => {
    try {
      assertVisibleAnnotations(legalBlankShapes);
      return 'accepted';
    } catch (error) {
      return error;
    }
  })();
  const blankCommentResult = (() => {
    try {
      assertVisibleAnnotations(blankComment);
      return 'accepted';
    } catch (error) {
      return error;
    }
  })();
  const replacementResult = (() => {
    try {
      assertVisibleAnnotations(replacementOnlyComment);
      return 'accepted';
    } catch (error) {
      return error;
    }
  })();

  // Assert
  assert.equal(shapeResult, 'accepted',
    'blank box and arrow drawings remain legal production feedback');
  assert.equal(blankCommentResult, 'accepted',
    'a uniquely anchored numbered pin remains valid when all optional text fields are blank');
  assert.deepEqual(
    blankComment.annotations.map(({ tool, comment, replacement, styleNote }) => (
      { tool, comment, replacement, styleNote }
    )),
    [{ tool: 'comment', comment: '', replacement: '', styleNote: '' }],
    'admission preserves the blank comment instead of manufacturing authored prose',
  );
  assert.equal(replacementResult, 'accepted',
    'a comment marker may carry its authored feedback in an existing alternate text field');
});

test('every rendered annotation carries its list number while hidden markers paint nothing', () => {
  // Arrange
  class SvgNode {
    constructor(name) {
      this.tagName = name;
      this.attributes = {};
      this.children = [];
      this.textContent = '';
    }
    setAttribute(name, value) { this.attributes[name] = value; }
    append(...children) { this.children.push(...children); }
  }
  const originalDocument = globalThis.document;
  globalThis.document = /** @type {any} */ ({
    createElementNS(_namespace, name) { return new SvgNode(name); },
  });
  const annotations = [
    annotation({ id: 'comment-1', tool: 'comment', x1: 60, y1: 70, x2: 60, y2: 70 }),
    annotation({ id: 'box-2', tool: 'box', x1: 160, y1: 140, x2: 100, y2: 90 }),
    annotation({ id: 'circle-3', tool: 'circle', x1: 180, y1: 100, x2: 240, y2: 160 }),
    annotation({ id: 'arrow-4', tool: 'arrow', x1: 300, y1: 200, x2: 340, y2: 200 }),
    annotation({ id: 'line-5', tool: 'line', x1: 400, y1: 250, x2: 400, y2: 300 }),
    annotation({ id: 'highlight-6', tool: 'highlight', x1: 450, y1: 80, x2: 520, y2: 125 }),
  ];
  const expectedTags = [
    ['circle', 'text'],
    ['rect', 'circle', 'text'],
    ['ellipse', 'circle', 'text'],
    ['line', 'polygon', 'circle', 'text'],
    ['line', 'circle', 'text'],
    ['rect', 'circle', 'text'],
  ];

  try {
    // Act
    const anchors = annotations.map(badgeAnchor);
    const groups = annotations.map((value, index) => renderAnnotation(value, index, palette()));
    const rendered = markerSvg(
      annotations,
      { width: 640, height: 480, scrollX: 0, scrollY: 0 },
      palette(),
      new Set(['box-2']),
    );
    const clipRegions = rendered.children[0].children;
    const visibleGroups = rendered.children[1].children;

    // Assert
    assert.equal(BADGE_RADIUS, 9);
    assert.deepEqual(
      rendered.children.map(({ tagName }) => tagName),
      ['defs', 'g'],
      'markerSvg exposes clip definitions before its painted annotation layer',
    );
    assert.deepEqual(anchors, [
      null,
      { x: 91, y: 81 },
      { x: 171, y: 91 },
      { x: 286, y: 200 },
      { x: 400, y: 236 },
      { x: 441, y: 71 },
    ], 'comments use their own marker; segments use their tail and other tools use their corner');
    assert.equal(groups.length, annotations.length, 'the guard cannot pass with an empty annotation set');
    groups.forEach((group, index) => {
      assert.equal(group.attributes['data-annotation'], annotations[index].id);
      assert.deepEqual(group.children.map(({ tagName }) => tagName), expectedTags[index]);
      const labels = group.children.filter(({ tagName }) => tagName === 'text');
      assert.equal(labels.length, 1, `${annotations[index].tool} paints exactly one numeral`);
      assert.equal(labels[0].textContent, String(index + 1));
      assert.equal(labels[0].attributes.fill, palette().foreground);
      assert.equal(labels[0].attributes['font-family'], palette().fontFamily);
      if (annotations[index].tool !== 'comment') {
        const disc = group.children.at(-2);
        assert.equal(disc.tagName, 'circle');
        assert.equal(disc.attributes.r, String(BADGE_RADIUS));
        assert.equal(disc.attributes.fill, palette().background);
        assert.equal(disc.attributes.stroke, palette().stroke);
      }
    });
    assert.deepEqual(
      visibleGroups.map((group) => group.attributes['data-annotation']),
      ['comment-1', 'circle-3', 'arrow-4', 'line-5', 'highlight-6'],
    );
    assert.deepEqual(
      visibleGroups.map((group) => group.attributes['clip-path']),
      ['comment-1', 'circle-3', 'arrow-4', 'line-5', 'highlight-6']
        .map((id) => `url(#dude-review-clip-${id})`),
      'every painted annotation is bound to its own paint clip',
    );
    assert.deepEqual(
      clipRegions.map((region) => region.attributes.id),
      ['comment-1', 'circle-3', 'arrow-4', 'line-5', 'highlight-6']
        .map((id) => `dude-review-clip-${id}`),
      'only painted annotations receive clip regions',
    );
    assert.equal(
      [...visibleGroups, ...clipRegions].some((node) => (
        node.attributes['data-annotation'] === 'box-2'
          || node.attributes.id === 'dude-review-clip-box-2'
      )),
      false,
      'a hidden annotation emits neither a painted group nor a clip region',
    );
    assert.deepEqual(
      visibleGroups.flatMap((group) => group.children
        .filter(({ tagName }) => tagName === 'text')
        .map(({ textContent }) => textContent)),
      ['1', '3', '4', '5', '6'],
      'a hidden annotation paints no shape or badge and survivors keep their list indexes',
    );
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

test('synthetic stored Review arrows retain their pinned endpoint-two arrowheads', () => {
  // Arrange
  const savedArrows = [
    {
      tail: { x: 20, y: 30 },
      head: { x: 140, y: 45 },
    },
    {
      tail: { x: 160, y: 150 },
      head: { x: 60, y: 80 },
    },
    {
      tail: { x: 90, y: 180 },
      head: { x: 90, y: 40 },
    },
  ].map(({ tail, head }) => {
    const arrow = annotation({
      tool: 'arrow',
      x1: tail.x,
      y1: tail.y,
      x2: head.x,
      y2: head.y,
    });
    const bytes = Buffer.from(JSON.stringify({ state: { annotations: [arrow] } }));
    return { bytes, revision: hash(bytes), index: 0, tail, head };
  });
  class SvgNode {
    constructor(name) {
      this.tagName = name;
      this.attributes = {};
      this.children = [];
      this.textContent = '';
    }
    setAttribute(name, value) { this.attributes[name] = value; }
    append(...children) { this.children.push(...children); }
  }
  const originalDocument = globalThis.document;
  globalThis.document = /** @type {any} */ ({
    createElementNS(_namespace, name) { return new SvgNode(name); },
  });

  try {
    // Act
    const rendered = savedArrows.map((saved) => {
      const arrow = JSON.parse(saved.bytes.toString('utf8')).state.annotations[saved.index];
      const polygon = renderAnnotation(arrow, saved.index, palette()).children
        .find(({ tagName }) => tagName === 'polygon');
      const [tipX, tipY] = polygon.attributes.points.split(' ')[0].split(',').map(Number);
      return {
        revision: hash(saved.bytes),
        tool: arrow.tool,
        tail: { x: arrow.x1, y: arrow.y1 },
        head: { x: arrow.x2, y: arrow.y2 },
        probe: probePoint(arrow),
        renderedTip: { x: tipX, y: tipY },
      };
    });

    // Assert
    assert.equal(rendered.length, 3, 'the guard cannot pass without all three stored directions');
    assert.deepEqual(rendered, savedArrows.map(({ revision, tail, head }) => ({
      revision,
      tool: 'arrow',
      tail,
      head,
      probe: head,
      renderedTip: head,
    })));
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

test('annotation paint envelopes, not anchor points or target bounds, determine clip visibility', () => {
  // Arrange
  const nestedClip = { left: 0, top: 111, right: 908, bottom: 541 };
  const fieldClip = { left: 45, top: 55, right: 339, bottom: 249 };
  const nestedComment = annotation({
    tool: 'comment',
    x1: 661,
    y1: 554,
    x2: 661,
    y2: 554,
  });
  const partialTargetMarker = annotation({
    tool: 'comment',
    x1: 81,
    y1: 231,
    x2: 81,
    y2: 231,
  });
  const edgeMarker = annotation({
    tool: 'comment',
    x1: 221,
    y1: 245,
    x2: 221,
    y2: 245,
  });
  const exactBox = annotation({
    tool: 'box',
    x1: 47,
    y1: 57,
    x2: 337,
    y2: 247,
  });
  const exactArrow = annotation({
    tool: 'arrow',
    x1: 56,
    y1: 66,
    x2: 328,
    y2: 238,
  });
  const rootClip = { left: 0, top: 0, right: 1000, bottom: 400 };
  const rootEdgeBox = annotation({
    tool: 'box',
    x1: 2,
    y1: 133.33333333333334,
    x2: 750,
    y2: 240,
  });
  const footprint = (point) => ({
    left: point.x - BADGE_PAINT,
    top: point.y - BADGE_PAINT,
    right: point.x + BADGE_PAINT,
    bottom: point.y + BADGE_PAINT,
  });

  // Act
  const visibility = {
    nestedComment: insideClip(nestedComment, nestedClip),
    partialTargetMarker: insideClip(partialTargetMarker, fieldClip),
    edgeMarker: insideClip(edgeMarker, fieldClip),
    exactBox: insideClip(exactBox, fieldClip),
    exactArrow: insideClip(exactArrow, fieldClip),
  };
  const anchors = {
    exactBox: {
      bare: badgeAnchor(exactBox),
      clamped: badgeAnchor(exactBox, fieldClip),
    },
    exactArrow: {
      bare: badgeAnchor(exactArrow),
      clamped: badgeAnchor(exactArrow, fieldClip),
    },
    rootEdgeBox: {
      bare: badgeAnchor(rootEdgeBox),
      clamped: badgeAnchor(rootEdgeBox, rootClip),
    },
  };

  // Assert
  assert.deepEqual(visibility, {
    nestedComment: false,
    partialTargetMarker: true,
    edgeMarker: false,
    exactBox: true,
    exactArrow: true,
  });
  assert.equal(BADGE_PAINT, 9.75, 'the containment contract includes the badge stroke paint');
  assert.deepEqual(anchors.exactBox, {
    bare: { x: 38, y: 48 },
    clamped: { x: 54.75, y: 64.75 },
  }, 'the Sharpie anchor is preserved without a clip and minimally clamped with one');
  assert.deepEqual(footprint(anchors.exactBox.bare), {
    left: 28.25,
    top: 38.25,
    right: 47.75,
    bottom: 57.75,
  }, 'the control proves the bare exact-box disc really crosses the field clip');
  assert.deepEqual(footprint(anchors.exactBox.clamped), {
    left: 45,
    top: 55,
    right: 64.5,
    bottom: 74.5,
  }, 'the full exact-box disc, not merely its centre, lands inside the correct clip edges');
  assert.deepEqual(anchors.exactArrow.clamped, { x: 54.75, y: 64.75 });
  assert.ok(
    Math.abs(anchors.exactArrow.bare.x - 44.167292068959576) < 1e-12
      && Math.abs(anchors.exactArrow.bare.y - 58.51755233772444) < 1e-12,
    `the bare Sharpie arrow anchor is preserved: ${JSON.stringify(anchors.exactArrow.bare)}`,
  );
  assert.deepEqual(footprint(anchors.exactArrow.clamped), {
    left: 45,
    top: 55,
    right: 64.5,
    bottom: 74.5,
  }, 'the exact-arrow badge is clamped by its complete painted radius');
  assert.equal(
    insideClip(rootEdgeBox, rootClip),
    true,
    'the UI-reachable root-edge box remains sendable under the unchanged shape predicate',
  );
  assert.deepEqual(anchors.rootEdgeBox, {
    bare: { x: -7, y: 124.33333333333334 },
    clamped: { x: 9.75, y: 124.33333333333334 },
  }, 'the root-edge badge moves only on the escaping axis');
  assert.deepEqual(footprint(anchors.rootEdgeBox.clamped), {
    left: 0,
    top: 114.58333333333334,
    right: 19.5,
    bottom: 134.08333333333334,
  }, 'the complete root-edge badge touches, but never crosses, the root clip');
  assert.equal(
    edgeMarker.y1 < fieldClip.bottom,
    true,
    'a point inside the clip is insufficient when the comment envelope crosses it',
  );
  assert.equal(
    insideClip({ ...exactBox, x1: 46 }, fieldClip),
    false,
    'ordinary shapes retain their two-pixel paint allowance',
  );
  assert.equal(
    insideClip({ ...exactArrow, x1: 55 }, fieldClip),
    false,
    'arrows retain their eleven-pixel arrowhead allowance',
  );
});

test('anchor clipping begins only when the effective clip hides part of its own target', () => {
  // Arrange
  const rect = { x: 20, y: 30, width: 80, height: 40 };
  const fullyContained = { left: 20, top: 30, right: 100, bottom: 70 };
  const onePixelOverhangs = {
    left: { ...fullyContained, left: 21 },
    top: { ...fullyContained, top: 31 },
    right: { ...fullyContained, right: 99 },
    bottom: { ...fullyContained, bottom: 69 },
  };
  const unusable = {
    missing: null,
    empty: { left: 20, top: 30, right: 20, bottom: 70 },
    invalid: { left: 20, top: 30, right: Number.NaN, bottom: 70 },
  };

  // Act
  const result = {
    fullyContained: clipHidesAnchor(rect, fullyContained),
    overhangs: Object.fromEntries(Object.entries(onePixelOverhangs)
      .map(([edge, clip]) => [edge, clipHidesAnchor(rect, clip)])),
    unusable: Object.fromEntries(Object.entries(unusable)
      .map(([kind, clip]) => [kind, clipHidesAnchor(rect, clip)])),
  };

  // Assert
  assert.equal(Object.keys(result.overhangs).length, 4, 'all four clip edges are exercised');
  assert.deepEqual(result, {
    fullyContained: false,
    overhangs: { left: true, top: true, right: true, bottom: true },
    unusable: { missing: true, empty: true, invalid: true },
  });
});

test('capture matching excludes renderer styles but rejects portable identity, geometry, and scroll drift', () => {
  // Arrange
  const hostElement = {
    selector: '#portable-target',
    selectorMatches: 1,
    tag: 'button',
    text: 'Open review',
    rect: { x: 120, y: 84, width: 180, height: 44 },
    styles: {
      'font-family': '"system-ui"',
      border: 'rgb(118, 118, 118)',
      overflow: 'clip',
    },
  };
  const chromiumElement = {
    ...hostElement,
    styles: {
      'font-family': 'BlinkMacSystemFont',
      border: '0px none rgb(128, 128, 128)',
      overflow: 'visible',
    },
  };
  const basis = [{ selector: '#review-port', scrollLeft: 0, scrollTop: 120 }];
  const scrolls = [{ selector: '#review-port', scrollLeft: 0, scrollTop: 120 }];
  const current = {
    element: chromiumElement,
    scrollBasis: scrolls,
    visible: true,
  };
  const changedPortableEvidence = [
    ['missing descriptor', null],
    ['selector', { ...current, element: { ...chromiumElement, selector: '#other-target' } }],
    ['selector match count', {
      ...current,
      element: { ...chromiumElement, selectorMatches: 2 },
    }],
    ['tag', { ...current, element: { ...chromiumElement, tag: 'div' } }],
    ['text', { ...current, element: { ...chromiumElement, text: 'Close review' } }],
    ['rectangle x', {
      ...current,
      element: {
        ...chromiumElement,
        rect: { ...chromiumElement.rect, x: chromiumElement.rect.x + 10.01 },
      },
    }],
    ['rectangle width', {
      ...current,
      element: {
        ...chromiumElement,
        rect: { ...chromiumElement.rect, width: chromiumElement.rect.width * 1.15 + 0.01 },
      },
    }],
    ['ancestor order', {
      ...current,
      scrollBasis: [
        { selector: '#inner-port', scrollLeft: 0, scrollTop: 0 },
        ...scrolls,
      ],
    }],
    ['nested scroll offset', {
      ...current,
      scrollBasis: [{ ...scrolls[0], scrollTop: scrolls[0].scrollTop + 1 }],
    }],
  ];

  // Act
  const portableHost = portableElement(hostElement);
  const portableChromium = portableElement(chromiumElement);
  const captureMatches = captureAnchorMatches(hostElement, basis, current, scrolls);
  const oldStyleInclusiveMatch = anchorMatches(hostElement, basis, current, scrolls);
  const rejected = changedPortableEvidence.map(([name, evidence]) => ({
    name,
    matches: captureAnchorMatches(hostElement, basis, evidence, scrolls),
  }));

  // Assert
  assert.deepEqual(portableChromium, portableHost,
    'the capture contract compares selector, match count, tag, text, and projected rect');
  assert.notDeepEqual(chromiumElement.styles, hostElement.styles,
    'the positive fixture contains all three known renderer-specific serializations');
  assert.equal(captureMatches, true,
    'style-only host/Chromium differences are accepted at the production capture matcher');
  assert.equal(oldStyleInclusiveMatch, false,
    'the prior full-descriptor equality gate fails this positive case, pinning its removal');
  assert.deepEqual(rejected, changedPortableEvidence.map(([name]) => ({ name, matches: false })),
    'every portable descriptor or nested-scroll change remains a hard mismatch');
});

test('100 a capture may lay a target out 10 px away and 15% wider or narrower, and the app may not', () => {
  // Arrange: the list has scrolled by 40 px since the target was marked.
  const scrolls = (top) => [{ selector: '#list', scrollLeft: 0, scrollTop: top }];
  const element = (rect = {}) => ({ selector: '#due', selectorMatches: 1, tag: 'p', text: 'Read Dec 6 at 9:09 PM',
    rect: { x: 104.1, y: 124.2, width: 20, height: 44, ...rect }, styles: { color: 'teal' } });
  const seen = (rect, changed = {}) => ({ element: { ...element(rect), styles: {}, text: 'Read Dec 6, 9:09 PM', ...changed }, scrollBasis: scrolls(40) });
  const matches = (reviewed, current) => captureAnchorMatches(reviewed, scrolls(0), current, scrolls(40));
  const { x, y, width, height } = element({ y: 84.2 }).rect;

  // Act + Assert
  for (const [key, at] of Object.entries({ x, y, width, height })) for (const sign of [-1, 1]) {
    assert.deepEqual([10, 10.01].map((by) => matches(element(), seen({ y, [key]: Math.round((at + sign * by) * 100) / 100 }))), [true, false], `${key} ${sign}`);
  }
  for (const [reviewed, limit] of [[66, 10], [67, 10.05], [100, 15]]) for (const sign of [-1, 1]) {
    assert.deepEqual([limit, limit + 0.01].map((by) => matches(element({ width: reviewed }), seen({ y, width: reviewed + sign * by }))), [true, false], `${reviewed} wide, ${sign}`);
  }
  for (const changed of [{ selector: '#other' }, { selectorMatches: 2 }, { tag: 'div' }, { text: 'Read Dec 6, 9:10 PM' }]) {
    assert.equal(matches(element(), seen({ y }, changed)), false, JSON.stringify(changed));
  }
  const current = (rect = {}) => ({ element: element({ y, ...rect }), scrollBasis: scrolls(40) });
  assert.deepEqual([{}, { x: x + 0.01 }, { width: 20.01 }].map((rect) => anchorMatches(element(), scrolls(0), current(rect), scrolls(40))), [true, false, false], 'one app, one renderer');
});

test('100 "at" and a comma are the same only between a date and a clock time', () => {
  for (const [date, time] of [['Dec 6', '9:09 PM'], ['December 6, 2026', '11:00\u202fPM'], ['Sun, May 26, 26', '21:05'], ['6 Dec', '09:09'], ['1 Sept 2026', '9 PM'], ['dec 6', '9am']]) {
    assert.equal(joinDates(`Read ${date} at ${time}, twice`), `Read ${date}, ${time}, twice`);
  }
  assert.equal(joinDates('Dec 6 at 9:09 PM, then Dec 7 at 9:09 PM'), 'Dec 6, 9:09 PM, then Dec 7, 9:09 PM');
  for (const text of ['Step 2 at 3', 'Step 2 at 3:30', 'Dec 6 at 3', 'Dec 6 at 9 AMPS', 'Dec 6 at 1:1000', 'Decade 6 at 9:09', 'Dec 6 at noon', 'Dec 6, 9:09 PM']) assert.equal(joinDates(text), text);
});

test('nested-scroll projection preserves original evidence and matches only the same current ancestor chain', () => {
  // Arrange
  const originalElement = {
    selector: '#target',
    selectorMatches: 1,
    tag: 'button',
    text: 'Open',
    rect: { x: 244, y: 164, width: 238, height: 30 },
    styles: { color: 'rgb(36, 36, 36)', display: 'block' },
  };
  const basis = [
    { selector: '#outer', scrollLeft: -20, scrollTop: 100 },
    { selector: '#main', scrollLeft: 5, scrollTop: 376 },
  ];
  const currentScrolls = [
    { selector: '#outer', scrollLeft: -10, scrollTop: 80 },
    { selector: '#main', scrollLeft: 20, scrollTop: 250 },
    { selector: '#independent', scrollLeft: 0, scrollTop: 143 },
  ];
  const original = annotation({
    tool: 'comment',
    x1: 278,
    y1: 201,
    x2: 278,
    y2: 201,
    comment: 'Keep this target.',
    element: originalElement,
    scrollBasis: basis,
  });
  const freeDrawing = annotation({
    x1: 620,
    y1: 490,
    x2: 800,
    y2: 535,
    element: null,
  });
  const originalSnapshot = structuredClone(original);

  // Act
  const current = projectAnnotation(original, currentScrolls);
  const projectedElement = projectElement(originalElement, basis, currentScrolls);
  const inspected = {
    element: projectedElement,
    scrollBasis: currentScrolls.slice(0, 2),
    visible: true,
  };

  // Assert
  assert.deepEqual(
    { x1: current.x1, y1: current.y1, x2: current.x2, y2: current.y2 },
    { x1: 253, y1: 347, x2: 253, y2: 347 },
  );
  assert.deepEqual(projectedElement.rect, { x: 219, y: 310, width: 238, height: 30 });
  assert.deepEqual(projectAnnotation(current, currentScrolls, true), original);
  assert.deepEqual(projectAnnotation(freeDrawing, currentScrolls), freeDrawing,
    'elementless drawings remain in document coordinates');
  assert.equal(anchorMatches(originalElement, basis, inspected, currentScrolls), true);
  assert.equal(anchorMatches(
    originalElement,
    basis,
    { ...inspected, visible: false },
    currentScrolls,
  ), true, 'viewport clipping is not an identity or uniqueness failure');

  for (const changed of [
    null,
    { ...inspected, element: { ...projectedElement, text: 'Closed' } },
    { ...inspected, element: { ...projectedElement, rect: { ...projectedElement.rect, y: 311 } } },
    { ...inspected, element: { ...projectedElement, rect: { ...projectedElement.rect, width: 239 } } },
    {
      ...inspected,
      element: { ...projectedElement, styles: { ...projectedElement.styles, color: 'rgb(0, 0, 0)' } },
    },
    { ...inspected, scrollBasis: inspected.scrollBasis.slice().reverse() },
    {
      ...inspected,
      scrollBasis: [...inspected.scrollBasis, currentScrolls[2]],
    },
  ]) {
    assert.equal(anchorMatches(originalElement, basis, changed, currentScrolls), false);
  }
  assert.equal(
    anchorMatches(originalElement, basis, inspected, currentScrolls.filter(s => s.selector !== '#main')),
    false,
    'a missing current scrollport cannot be inferred',
  );
  assert.equal(
    anchorMatches(originalElement, undefined, {
      element: originalElement,
      scrollBasis: [currentScrolls[1]],
      visible: true,
    }, currentScrolls),
    false,
    'a legacy anchor with no basis remains unknown when it has a scroll ancestor',
  );
  assert.throws(
    () => projectAnnotation(original, currentScrolls.filter(s => s.selector !== '#main')),
    /review_anchor_invalid/,
  );
  assert.deepEqual(original, originalSnapshot, 'projection never rewrites original semantic evidence');
});

test('nested-scroll records are bounded and reports distinguish current projection from original evidence', () => {
  // Arrange
  const target = {
    selector: '#target',
    selectorMatches: 1,
    tag: 'button',
    text: 'Open',
    rect: { x: 244, y: 84, width: 238, height: 30 },
    styles: { color: 'rgb(36, 36, 36)', display: 'block' },
  };
  const basis = [{ selector: '#main', scrollLeft: 0, scrollTop: 376 }];
  const currentScrolls = [
    { selector: '#main', scrollLeft: 0, scrollTop: 300 },
    { selector: '#independent', scrollLeft: -12, scrollTop: 143 },
  ];
  const id = '11111111-1111-4111-8111-111111111111';
  const state = savedState({
    annotations: [annotation({
      id,
      tool: 'comment',
      x1: 278,
      y1: 100,
      x2: 278,
      y2: 100,
      comment: 'Project this exact comment.',
      element: target,
      scrollBasis: basis,
    })],
    selectedId: id,
    view: {
      ...view({ width: 908, height: 586, deviceScale: 2 }),
      scrolls: currentScrolls,
    },
  });
  const working = {
    submissionId: '22222222-2222-4222-8222-222222222222',
    scope: {
      kind: 'feature',
      ideaPath: '.dude/ideas/057-dude-canvas-needs-you.md',
      specPath: '.dude/specs/057-dude-canvas-needs-you/spec.md',
    },
    preview: {
      artifact: {
        path: '.dude/specs/057-dude-canvas-needs-you/design/mock.html',
        revision: hash('nested mock'),
      },
      assets: [],
    },
    requestRef: 'nested-report',
    requestRevision: 'revision-1',
    state,
  };
  const oversizedScrolls = Array.from({ length: 600 }, (_, index) => ({
    selector: `#port-${index}-${'x'.repeat(990)}`,
    scrollLeft: 0,
    scrollTop: index,
  }));
  const malformed = [
    [{ selector: '#main', scrollLeft: 0, scrollTop: 0, extra: true }],
    [
      { selector: '#main', scrollLeft: 0, scrollTop: 0 },
      { selector: '#main', scrollLeft: 0, scrollTop: 1 },
    ],
    [{ selector: '#main', scrollLeft: 0, scrollTop: Number.NaN }],
    [{ selector: '#main', scrollLeft: 0, scrollTop: -1 }],
    [{ selector: '#main', scrollLeft: 1_000_001, scrollTop: 0 }],
    [{ selector: `#${'x'.repeat(1024)}`, scrollLeft: 0, scrollTop: 0 }],
    oversizedScrolls,
  ];

  // Act
  const validated = workingState(state);
  const report = buildReport(working, {
    width: 1816,
    height: 1172,
    mode: 'fresh-viewport',
    warnings: ['Fresh source rendering.'],
  }, null);

  // Assert
  assertVisibleAnnotations(validated);
  assert.deepEqual(validated.annotations[0].scrollBasis, basis);
  assert.deepEqual(
    { x1: validated.annotations[0].x1, y1: validated.annotations[0].y1 },
    { x1: 278, y1: 100 },
    'storage validation retains original coordinates',
  );
  assert.deepEqual(validated.view.scrolls, currentScrolls);
  assert.match(report, /Geometry: at \(278, 176\)\./);
  assert.match(report, /Original annotation geometry: at \(278, 100\)\./);
  assert.match(report, /"selector": "#independent"[\s\S]*"scrollLeft": -12[\s\S]*"scrollTop": 143/);
  assert.match(report, /Current validated target geometry:[\s\S]*"y": 160/);
  assert.equal(validScrolls(currentScrolls), true, 'negative RTL scrollLeft is a supported browser value');
  for (const records of malformed) assert.equal(validScrolls(records), false);
  assert.throws(
    () => workingState({
      ...state,
      view: { ...state.view, scrolls: currentScrolls.slice(1) },
    }),
    (error) => isReviewError(error, 'review_anchor_invalid'),
    'every stored basis selector must exist in the current view snapshot',
  );
  assert.throws(
    () => workingState({
      ...state,
      annotations: [{ ...state.annotations[0], element: null }],
    }),
    (error) => isReviewError(error, 'review_anchor_invalid'),
    'scroll basis is valid only for an element anchor',
  );
  assert.throws(
    () => workingState({
      ...state,
      view: { ...state.view, extra: true },
    }),
    (error) => isReviewError(error, 'review_invalid_input'),
    'the persisted view boundary remains closed',
  );
});

test('root-only legacy state and report bytes remain unchanged while nested legacy basis stays unknown', () => {
  // Arrange
  const id = '33333333-3333-4333-8333-333333333333';
  const target = {
    selector: '#legacy-target',
    selectorMatches: 1,
    tag: 'button',
    text: 'Legacy target',
    rect: { x: 30, y: 40, width: 140, height: 36 },
    styles: { color: 'rgb(17, 34, 51)', 'font-family': '"Segoe UI"' },
  };
  const state = savedState({
    annotations: [annotation({
      id,
      tool: 'comment',
      x1: 96,
      y1: 112,
      x2: 96,
      y2: 112,
      comment: 'Legacy root-only comment.',
      element: target,
    })],
    selectedId: id,
    tool: 'comment',
  });
  const working = {
    submissionId: '44444444-4444-4444-8444-444444444444',
    scope: {
      kind: 'feature',
      ideaPath: '.dude/ideas/001-legacy.md',
      specPath: '.dude/specs/001-legacy/spec.md',
    },
    preview: {
      artifact: {
        path: '.dude/specs/001-legacy/design/mock.html',
        revision: hash('legacy mock'),
      },
      assets: [],
    },
    requestRef: 'legacy-review',
    requestRevision: 'legacy-revision',
    state,
  };
  const capture = {
    width: 800,
    height: 600,
    mode: 'fresh-viewport',
    warnings: ['Fresh source rendering.'],
  };

  // Act
  const validated = workingState(state);
  const report = buildReport(working, capture, null);

  // Assert
  assertVisibleAnnotations(validated);
  assert.deepEqual(Object.keys(validated.view).sort(), ['signature', 'viewport']);
  assert.equal(Object.hasOwn(validated.annotations[0], 'scrollBasis'), false);
  assert.doesNotMatch(report, /nested scroll|Original annotation geometry|Ancestor scroll basis/i);
  assert.equal(
    hash(report),
    'sha256:01993e29837a9bee2c0adf8b2488a7385a3c2408b44259dfcc18abf46fa69986',
    'the representative pre-scroll report serialization remains byte-identical',
  );
  assert.equal(anchorMatches(target, undefined, {
    element: target,
    scrollBasis: [],
    visible: true,
  }, []), true, 'legacy root-only anchors remain usable after proving no scroll ancestor');
  assert.equal(anchorMatches(target, undefined, {
    element: target,
    scrollBasis: [{ selector: '#main', scrollLeft: 0, scrollTop: 0 }],
    visible: true,
  }, [{ selector: '#main', scrollLeft: 0, scrollTop: 0 }]), false,
  'legacy nested anchors are retained as unknown, not inferred or retargeted');
});

test('real adapter allocates beneath each exact owner, serves only admitted resources, and saves one concurrent revision', { timeout: 30_000 }, async () => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-storage-'));
  const alpha = createFeature(root, '101', 'alpha');
  const beta = createFeature(root, '202', 'beta');
  const adapter = createReview({ root });
  const alphaRequest = requestFor(alpha);
  const betaRequest = requestFor(beta);
  const alphaInput = adapterInput(root, alphaRequest);
  const betaInput = adapterInput(root, betaRequest, {
    binding: {
      toolCallId: 'tool-beta',
      requestHandle: 'request-handle-beta',
    },
  });
  try {
    // Act
    const [openedAlpha, openedBeta] = await Promise.all([
      adapter.openReview(alphaInput),
      adapter.openReview(betaInput),
    ]);

    // Assert: caller bindings select a current request; they do not select an
    // output directory outside the exact request owner.
    assert.equal(openedAlpha.status, 'editing');
    assert.equal(openedBeta.status, 'editing');
    assert.equal(openedAlpha.editable, true);
    assert.match(openedAlpha.submissionId, /^[a-f0-9-]{36}$/);
    assert.deepEqual(
      fs.readdirSync(path.join(root, ...alpha.directory.split('/'), 'reviews')),
      [alphaInput.submissionId],
    );
    assert.deepEqual(
      fs.readdirSync(path.join(root, ...beta.directory.split('/'), 'reviews')),
      [betaInput.submissionId],
    );
    assert.equal(fs.existsSync(path.join(root, ...alpha.directory.split('/'), 'reviews', betaInput.submissionId)), false);
    assert.equal(fs.existsSync(path.join(root, ...beta.directory.split('/'), 'reviews', alphaInput.submissionId)), false);

    const frame = adapter.readResource({ ...alphaInput, resourcePath: openedAlpha.framePath });
    assert.equal(frame.mime, 'text/html; charset=utf-8');
    assert.match(frame.bytes.toString('utf8'), /data-dude-review-bridge/);
    assert.match(frame.csp, /^sandbox allow-scripts;/);
    assert.doesNotMatch(frame.csp, /allow-same-origin/);
    assert.match(frame.csp, /default-src 'none'/);
    assert.match(frame.csp, /worker-src 'none'/);
    assert.match(frame.csp, /form-action 'none'/);
    const fontPath = `${path.posix.dirname(openedAlpha.framePath)}/fixture.woff`;
    const font = adapter.readResource({ ...alphaInput, resourcePath: fontPath });
    assert.equal(font.mime, 'font/woff');
    assert.deepEqual(font.bytes, Buffer.from('declared-font-route-fixture'));
    assert.throws(
      () => adapter.readResource({
        ...alphaInput,
        resourcePath: `${path.posix.dirname(openedAlpha.framePath)}/not-declared.json`,
      }),
      (error) => isReviewError(error, 'review_unavailable'),
    );

    const first = draft({ notes: 'first \u00a0 revision' });
    const second = draft({ notes: 'second revision', tool: 'circle' });
    const outcomes = await Promise.allSettled([
      adapter.saveReview({
        ...alphaInput,
        workingRevision: openedAlpha.workingRevision,
        working: first,
      }),
      adapter.saveReview({
        ...alphaInput,
        workingRevision: openedAlpha.workingRevision,
        working: second,
      }),
    ]);
    assert.equal(outcomes.filter(({ status }) => status === 'fulfilled').length, 1);
    const rejected = outcomes.find(({ status }) => status === 'rejected');
    assert.ok(rejected && rejected.status === 'rejected');
    assert.equal(isReviewError(rejected.reason, 'review_conflict'), true);
    const reopened = await adapter.openReview({ ...alphaInput, allocate: false });
    assert.equal(reopened.status, 'editing');
    assert.equal(reopened.editable, true);
    assert.ok(['first \u00a0 revision', 'second revision'].includes(reopened.working.notes));
    assert.equal(
      fs.readdirSync(path.join(root, ...alpha.directory.split('/'), 'reviews', alphaInput.submissionId))
        .some((name) => name.startsWith('.working-')),
      false,
      'losing concurrent save leaves no adapter-created temporary file',
    );
  } finally {
    adapter.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('100 every file of a mock that can run a script as a page has the policy of the mock', { timeout: 30_000 }, async (t) => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-pages-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const feature = createFeature(root, '754', 'pages', { assets: { 'second.html': '<!doctype html><p>Second page</p>' } });
  const adapter = createReview({ root }), input = adapterInput(root, requestFor(feature));
  t.after(() => adapter.dispose());
  const { framePath } = await adapter.openReview(input);

  // Act
  const [mock, ...others] = ['mock.html', 'second.html', 'logo.svg', 'mock.css']
    .map((name) => adapter.readResource({ ...input, resourcePath: `${path.posix.dirname(framePath)}/${name}` }).csp);

  // Assert
  assert.match(mock, /default-src 'none'.*connect-src http/);
  assert.deepEqual(others, [mock, mock, undefined]);
});

test('unchanged saved work reopens as editable only in its live allocation and as read-only evidence after provider loss', { timeout: 30_000 }, async () => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-restore-'));
  const feature = createFeature(root, '303', 'restore');
  const request = requestFor(feature);
  const adapter = createReview({ root });
  const input = adapterInput(root, request);
  let revision;
  try {
    const opened = await adapter.openReview(input);
    const state = draft({
      notes: '  preserve\u00a0notes\nand formatting  ',
      tool: 'highlight',
    });
    const saved = await adapter.saveReview({
      ...input,
      workingRevision: opened.workingRevision,
      working: state,
    });
    revision = saved.workingRevision;
    const live = await adapter.openReview({ ...input, allocate: false });
    assert.equal(live.editable, true);
    assert.equal(live.status, 'editing');
    assert.equal(live.workingRevision, revision);
    assert.deepEqual(live.working, state);
  } finally {
    adapter.dispose();
  }

  const restoredAdapter = createReview({ root });
  const historical = adapterInput(root, request, {
    submissionId: input.submissionId,
    allocate: false,
    binding: {
      sessionId: 'fresh-session',
      providerGeneration: 'fresh-generation',
      toolCallId: 'fresh-tool',
      requestHandle: 'fresh-handle',
    },
  });
  try {
    // Act
    const reopened = await restoredAdapter.openReview(historical);

    // Assert
    assert.equal(reopened.status, 'historical');
    assert.equal(reopened.editable, false);
    assert.equal(reopened.workingRevision, revision);
    assert.equal(reopened.working.notes, '  preserve\u00a0notes\nand formatting  ');
    await assert.rejects(
      restoredAdapter.saveReview({
        ...historical,
        workingRevision: reopened.workingRevision,
        working: reopened.working,
      }),
      (error) => isReviewError(error, 'review_historical'),
    );
    assert.deepEqual(
      fs.readdirSync(path.join(root, ...feature.directory.split('/'), 'reviews', input.submissionId)),
      ['working.json'],
    );
  } finally {
    restoredAdapter.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('blank, draft, resolved, malformed, duplicate, other-owner, traversal, symlink, and nonregular sources refuse before review output', { timeout: 60_000 }, async (t) => {
  const cases = [
    {
      name: 'blank workspace',
      arrange(root) {
        const missing = createFeature(root, '401', 'removed');
        const request = requestFor(missing);
        fs.rmSync(path.join(root, '.dude'), { recursive: true });
        return request;
      },
      code: 'review_source_changed',
    },
    {
      name: 'draft owner',
      arrange(root) {
        const feature = createFeature(root, '402', 'draft', { status: 'draft' });
        return requestFor(feature);
      },
      code: 'review_source_changed',
    },
    {
      name: 'resolved owner',
      arrange(root) {
        const feature = createFeature(root, '403', 'resolved', { status: 'resolved' });
        return requestFor(feature);
      },
      code: 'review_source_changed',
    },
    {
      name: 'malformed idea',
      arrange(root) {
        const feature = createFeature(root, '404', 'malformed');
        write(root, feature.ideaPath, 'not frontmatter\n');
        return requestFor(feature);
      },
      code: 'review_source_changed',
    },
    {
      name: 'duplicate exact owner',
      arrange(root) {
        const feature = createFeature(root, '405', 'duplicate');
        write(root, '.dude/ideas/406-copy.md', [
          '---',
          'title: copy',
          'slug: copy',
          'status: defined',
          `spec_path: ${feature.specPath}`,
          '---',
          '',
          '## Idea',
          '',
          'Duplicate owner.',
          '',
        ].join('\n'));
        return requestFor(feature);
      },
      code: 'review_source_changed',
    },
    {
      name: 'other owner scope',
      arrange(root) {
        const alpha = createFeature(root, '407', 'alpha');
        const beta = createFeature(root, '408', 'beta');
        return requestFor(alpha, { scope: beta.scope });
      },
      code: 'review_source_changed',
    },
    {
      name: 'traversal artifact',
      arrange(root) {
        const feature = createFeature(root, '409', 'traversal');
        return requestFor(feature, {
          fields: {
            ...feature.preview,
            artifact: { path: '../outside.html', revision: hash('outside') },
          },
        });
      },
      code: 'review_source_changed',
    },
    {
      name: 'symlink asset',
      arrange(root) {
        const feature = createFeature(root, '410', 'symlink');
        const asset = feature.preview.assets.find(({ path: assetPath }) => assetPath.endsWith('/copy.json'));
        const absolute = path.join(root, ...asset.path.split('/'));
        fs.rmSync(absolute);
        fs.symlinkSync(path.join(root, ...feature.artifactPath.split('/')), absolute);
        feature.preview = {
          ...feature.preview,
          assets: feature.preview.assets.map((entry) => (
            entry.path === asset.path ? { ...entry, revision: hash(read(root, entry.path)) } : entry
          )),
        };
        return requestFor(feature);
      },
      code: 'review_unsafe_path',
    },
    {
      name: 'nonregular asset',
      arrange(root) {
        const feature = createFeature(root, '411', 'directory');
        const asset = feature.preview.assets.find(({ path: assetPath }) => assetPath.endsWith('/copy.json'));
        const absolute = path.join(root, ...asset.path.split('/'));
        fs.rmSync(absolute);
        fs.mkdirSync(absolute);
        feature.preview = {
          ...feature.preview,
          assets: feature.preview.assets.map((entry) => (
            entry.path === asset.path ? { ...entry, revision: hash('directory') } : entry
          )),
        };
        return requestFor(feature);
      },
      code: 'review_unsafe_path',
    },
  ];

  for (const fixture of cases) {
    await t.test(fixture.name, async () => {
      // Arrange
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-refusal-'));
      let adapter;
      try {
        const request = fixture.arrange(root);
        const before = snapshot(root);
        adapter = createReview({ root });
        const input = adapterInput(root, request);

        // Act + Assert
        await assert.rejects(
          adapter.openReview(input),
          (error) => isReviewError(error, fixture.code),
        );
        assert.deepEqual(snapshot(root), before, 'refusal writes no review directory or unrelated .dude bytes');
      } finally {
        adapter?.dispose();
        fs.rmSync(root, { recursive: true, force: true });
      }
    });
  }
});

test('source, owner, cancellation, and root identity are rechecked before each live save', { timeout: 30_000 }, async (t) => {
  await t.test('asset drift and cancellation retain the prior working bytes', async () => {
    // Arrange
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-boundary-'));
    const feature = createFeature(root, '501', 'boundary');
    const request = requestFor(feature);
    const adapter = createReview({ root });
    const input = adapterInput(root, request);
    try {
      const opened = await adapter.openReview(input);
      const workingPath = `${feature.directory}/reviews/${input.submissionId}/working.json`;
      const before = read(root, workingPath);
      const asset = feature.preview.assets.find(({ path: assetPath }) => assetPath.endsWith('/mock.css'));
      fs.appendFileSync(path.join(root, ...asset.path.split('/')), '/* drift */\n');

      // Act + Assert
      await assert.rejects(
        adapter.saveReview({
          ...input,
          workingRevision: opened.workingRevision,
          working: draft({ notes: 'must not persist' }),
        }),
        (error) => isReviewError(error, 'review_source_changed'),
      );
      assert.deepEqual(read(root, workingPath), before);
      input.controller.abort();
      await assert.rejects(
        adapter.saveReview({
          ...input,
          workingRevision: opened.workingRevision,
          working: draft(),
        }),
        { name: 'AbortError' },
      );
      assert.deepEqual(read(root, workingPath), before);
    } finally {
      adapter.dispose();
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  await t.test('replaced workspace root cannot redirect an existing adapter', async () => {
    // Arrange
    const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-root-'));
    const root = path.join(parent, 'workspace');
    fs.mkdirSync(root);
    const feature = createFeature(root, '502', 'root');
    const request = requestFor(feature);
    const adapter = createReview({ root });
    const input = adapterInput(root, request);
    const opened = await adapter.openReview(input);
    const moved = `${root}-original`;
    fs.renameSync(root, moved);
    fs.mkdirSync(root);
    write(root, 'sentinel.txt', 'replacement root\n');
    try {
      // Act + Assert
      await assert.rejects(
        adapter.saveReview({
          ...input,
          workingRevision: opened.workingRevision,
          working: draft(),
        }),
        (error) => isReviewError(error, 'review_unsafe_path'),
      );
      assert.deepEqual(fs.readdirSync(root), ['sentinel.txt']);
      assert.equal(
        fs.existsSync(path.join(moved, ...feature.directory.split('/'), 'reviews', input.submissionId, 'working.json')),
        true,
        'the original working evidence remains in the original root',
      );
    } finally {
      adapter.dispose();
      fs.rmSync(parent, { recursive: true, force: true });
    }
  });
});

test('missing capture capability keeps valid working markup and creates no report-only submission', { timeout: 10_000 }, async () => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-no-browser-'));
  const feature = createFeature(root, '503', 'no-browser');
  const request = requestFor(feature);
  const adapter = createReview({ root });
  const input = adapterInput(root, request);
  const originalAccessSync = fs.accessSync;
  fs.accessSync = () => {
    throw Object.assign(new Error('injected unavailable executable'), { code: 'EACCES' });
  };
  try {
    const opened = await adapter.openReview(input);
    assert.equal(opened.capture.available, false);
    assert.equal(opened.capture.reason, 'review_browser_missing');
    assert.equal(Object.hasOwn(opened.capture, 'detail'), false,
      'a missing executable is not fabricated as a child exit');
    const state = draft();
    const saved = await adapter.saveReview({
      ...input,
      workingRevision: opened.workingRevision,
      working: state,
    });

    // Act + Assert
    await assert.rejects(
      adapter.sealReview({
        ...input,
        workingRevision: saved.workingRevision,
        revisionText: 'Keep markup for an explicit retry.',
      }),
      (error) => isReviewError(error, 'review_browser_missing'),
    );
    assert.deepEqual(
      fs.readdirSync(path.join(root, ...feature.directory.split('/'), 'reviews', input.submissionId)),
      ['working.json'],
    );
    const persisted = JSON.parse(read(
      root,
      `${feature.directory}/reviews/${input.submissionId}/working.json`,
    ).toString('utf8'));
    assert.deepEqual(persisted.state, state);
  } finally {
    fs.accessSync = originalAccessSync;
    adapter.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a cached negative capture descriptor retains child_exit detail and does not retry on later allocations', {
  skip: process.platform === 'win32'
    ? 'The test-owned executable uses the POSIX executable contract.'
    : false,
  timeout: 15_000,
  concurrency: false,
}, async () => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-negative-cache-'));
  const feature = createFeature(root, '504', 'negative-cache');
  const bin = path.join(root, 'owned-browser-bin');
  const receipt = path.join(root, 'owned-browser-receipt.json');
  fs.mkdirSync(bin);
  const executable = path.join(bin, 'microsoft-edge');
  fs.writeFileSync(executable, [
    `#!${process.execPath}`,
    "const fs = require('node:fs');",
    `const receipt = ${JSON.stringify(receipt)};`,
    'let count = 0;',
    'try { count = JSON.parse(fs.readFileSync(receipt, "utf8")).count; } catch {}',
    "const profile = process.argv.find((value) => value.startsWith('--user-data-dir='))?.slice(16) ?? null;",
    'let wire = Buffer.alloc(0);',
    'const bytes = Buffer.alloc(4096);',
    'const read = () => fs.read(3, bytes, 0, bytes.length, null, (error, size) => {',
    '  if (error) throw error;',
    '  if (size === 0) throw new Error("startup command pipe closed before its NUL terminator");',
    '  wire = Buffer.concat([wire, bytes.subarray(0, size)]);',
    '  const split = wire.indexOf(0);',
    '  if (split === -1) { read(); return; }',
    '  const command = JSON.parse(wire.subarray(0, split).toString("utf8"));',
    '  fs.writeFileSync(receipt, JSON.stringify({ count: count + 1, pid: process.pid, profile, command }));',
    '  process.exit(23);',
    '});',
    'read();',
    '',
  ].join('\n'), { mode: 0o755 });
  const originalPath = process.env.PATH;
  process.env.PATH = `${bin}${path.delimiter}${originalPath ?? ''}`;
  const adapter = createReview({ root });
  const firstInput = adapterInput(root, requestFor(feature));
  const secondInput = adapterInput(root, requestFor(feature));
  try {
    // Act
    const first = await adapter.openReview(firstInput);
    const second = await adapter.openReview(secondInput);

    // Assert
    const expected = {
      available: false,
      reason: 'review_capture_failed',
      detail: { stage: 'child_exit', exitCode: 23 },
    };
    assert.deepEqual(first.capture, expected);
    assert.deepEqual(second.capture, expected);
    const probe = JSON.parse(fs.readFileSync(receipt, 'utf8'));
    assert.equal(probe.count, 1, 'the provider lifetime caches its first negative preflight');
    assert.deepEqual(
      probe.command,
      { id: 1, method: 'Browser.getVersion', params: {} },
      'the owned child exits only after receiving the complete startup command',
    );
    assert.equal(fs.existsSync(probe.profile), false, 'the one failed probe removed its owned profile');
    assert.equal(
      fs.existsSync(path.join(
        root,
        ...feature.directory.split('/'),
        'reviews',
        firstInput.submissionId,
        'working.json',
      )),
      true,
    );
    assert.equal(
      fs.existsSync(path.join(
        root,
        ...feature.directory.split('/'),
        'reviews',
        secondInput.submissionId,
        'working.json',
      )),
      true,
    );
  } finally {
    adapter.dispose();
    if (originalPath === undefined) delete process.env.PATH;
    else process.env.PATH = originalPath;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('T011 selected-owner sealed history is read-only, source-revision tolerant, and carries no restored live authority', async () => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-history-'));
  const feature = createFeature(root, '601', 'history');
  const sealed = sealedHistory(root, feature);
  const adapter = createReview({ root });
  const request = requestFor(feature, {
    requestRef: sealed.working.requestRef,
    revision: sealed.working.requestRevision,
  });
  const liveInput = adapterInput(root, request, {
    submissionId: sealed.submissionId,
    allocate: false,
  });
  try {
    await assert.rejects(
      adapter.readSealedSubmission(liveInput),
      (error) => isReviewError(error, 'review_historical'),
    );
    fs.appendFileSync(path.join(root, ...feature.artifactPath.split('/')), '<!-- newer canonical revision -->\n');

    // Act
    const list = adapter.readHistory({
      scope: feature.scope,
      signal: new AbortController().signal,
    });
    const selected = adapter.readHistory({
      scope: feature.scope,
      submissionId: sealed.submissionId,
      signal: new AbortController().signal,
    });

    // Assert
    assert.deepEqual(Object.keys(list).sort(), ['coverage', 'items', 'scope']);
    assert.deepEqual(list.scope, feature.scope);
    assert.deepEqual(list.coverage, { state: 'current', reason: null });
    assert.equal(list.items.length, 1);
    assert.deepEqual(Object.keys(list.items[0]).sort(), [
      'preview', 'reportRevision', 'requestRef', 'requestRevision', 'snapshots', 'submissionId',
    ]);
    assert.equal(list.items[0].submissionId, sealed.submissionId);
    assert.equal(list.items[0].preview.artifact.revision, sealed.working.preview.artifact.revision,
      'an older legitimate source remains historical instead of being rewritten to today');
    assert.deepEqual(Object.keys(selected).sort(), [
      'editable', 'preview', 'provenance', 'provenanceRevision', 'report',
      'scope', 'snapshots', 'status', 'submissionId',
    ]);
    assert.equal(selected.status, 'historical');
    assert.equal(selected.editable, false);
    assert.equal(selected.report, sealed.report);
    assert.deepEqual(selected.snapshots, list.items[0].snapshots);
    assert.deepEqual(
      { width: selected.snapshots[0].width, height: selected.snapshots[0].height },
      { width: 320, height: 240 },
    );
    const serialized = JSON.stringify({ list, selected });
    assert.doesNotMatch(serialized, /requestHandle|toolCallId|sessionId|providerGeneration|framePath|captureReceipt/);
    assert.doesNotMatch(serialized, /reviewedAt|mtime|priority|liveFrame|credentials/i);
    assert.equal(fs.existsSync(path.join(root, ...sealed.directory.split('/'), 'provenance.json')), true);
  } finally {
    adapter.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('versioned seals keep v2 renderer evidence local and v1 history byte-exact', async (t) => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-versioned-seals-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const feature = createFeature(root, '603', 'versioned-seals');
  const nestedScrolls = [{ selector: '#review-port', scrollLeft: 0, scrollTop: 40 }];
  const target = {
    selector: '#historical-target',
    selectorMatches: 1,
    tag: 'button',
    text: 'Historical target',
    rect: { x: 48, y: 52, width: 180, height: 44 },
    styles: {
      'font-family': '"system-ui"',
      border: 'rgb(118, 118, 118)',
      overflow: 'clip',
    },
  };
  const state = savedState({
    annotations: [annotation({
      id: '11111111-1111-4111-8111-111111111111',
      tool: 'comment',
      x1: 80,
      y1: 88,
      x2: 80,
      y2: 88,
      comment: 'Retain these exact historical bytes.',
      element: target,
      scrollBasis: nestedScrolls,
    })],
    tool: 'comment',
    view: {
      ...view({ width: 320, height: 240, deviceScale: 2 }),
      scrolls: nestedScrolls,
    },
  });
  const v1 = sealedHistory(root, feature, {
    version: 1,
    submissionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    requestRef: 'historical-version-1',
    requestRevision: 'historical-revision-1',
    revisionText: 'Apply the historical annotation exactly.',
    state,
  });
  const v2 = sealedHistory(root, feature, {
    version: 2,
    submissionId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    requestRef: 'portable-version-2',
    requestRevision: 'portable-revision-2',
    revisionText: null,
    state,
  });
  const adapter = createReview({ root });
  let selectedV1;
  let selectedV2;
  try {
    selectedV1 = adapter.readHistory({
      scope: feature.scope,
      submissionId: v1.submissionId,
      signal: new AbortController().signal,
    });
    selectedV2 = adapter.readHistory({
      scope: feature.scope,
      submissionId: v2.submissionId,
      signal: new AbortController().signal,
    });
  } finally {
    adapter.dispose();
  }
  const projected = projectElement(target, nestedScrolls, nestedScrolls);
  const fullRevision = hash(JSON.stringify(projected));
  const portableRevision = hash(JSON.stringify(portableElement(projected)));
  const mutations = [
    {
      name: 'version 1 renderer signature no longer equals the historical host signature',
      sealed: v1,
      mutate({ provenance }) {
        provenance.capture.beforeSignature = hash('other historical renderer');
        provenance.capture.afterSignature = provenance.capture.beforeSignature;
      },
    },
    {
      name: 'version 1 selector revision is downgraded to the portable subset',
      sealed: v1,
      mutate({ provenance }) {
        provenance.capture.selectors[0].elementRevision = portableRevision;
      },
    },
    {
      name: 'version 1 report bytes are relabeled with version 2 wording',
      sealed: v1,
      mutate({ root: copy, provenance, reportPath }) {
        const relabeled = buildReport(v1.working, provenance.capture, provenance.revisionText, 2);
        fs.writeFileSync(path.join(copy, ...reportPath.split('/')), relabeled);
        provenance.reportRevision = hash(relabeled);
      },
    },
    {
      name: 'version 2 Chromium signature changes during capture',
      sealed: v2,
      mutate({ root: copy, provenance, reportPath }) {
        provenance.capture.afterSignature = hash('unstable Chromium after signature');
        const report = buildReport(v2.working, provenance.capture, provenance.revisionText, 2);
        fs.writeFileSync(path.join(copy, ...reportPath.split('/')), report);
        provenance.reportRevision = hash(report);
      },
    },
    {
      name: 'version 2 capture viewport changes',
      sealed: v2,
      mutate({ provenance }) {
        provenance.capture.viewport = {
          ...provenance.capture.viewport,
          width: provenance.capture.viewport.width + 1,
        };
      },
    },
    {
      name: 'version 2 capture DPR changes',
      sealed: v2,
      mutate({ provenance }) {
        provenance.capture.viewport = {
          ...provenance.capture.viewport,
          deviceScale: 1,
        };
      },
    },
    {
      name: 'version 2 nested-scroll readback changes',
      sealed: v2,
      mutate({ provenance }) {
        provenance.capture.scrolls = [{
          ...provenance.capture.scrolls[0],
          scrollTop: provenance.capture.scrolls[0].scrollTop + 1,
        }];
      },
    },
    {
      name: 'version 2 selector identity is forged',
      sealed: v2,
      mutate({ provenance }) {
        provenance.capture.selectors[0].selector = '#forged-target';
      },
    },
    {
      name: 'version 2 selector match count is forged',
      sealed: v2,
      mutate({ provenance }) {
        provenance.capture.selectors[0].matches = 2;
      },
    },
    {
      name: 'version 2 selector revision restores the style-inclusive hash',
      sealed: v2,
      mutate({ provenance }) {
        provenance.capture.selectors[0].elementRevision = fullRevision;
      },
    },
  ];

  // Act
  const mutationResults = [];
  for (const fixture of mutations) {
    await t.test(fixture.name, () => {
      const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-versioned-copy-'));
      fs.cpSync(root, copy, { recursive: true });
      const provenancePath = `${fixture.sealed.directory}/provenance.json`;
      const reportPath = `${fixture.sealed.directory}/report.md`;
      const provenance = JSON.parse(fs.readFileSync(
        path.join(copy, ...provenancePath.split('/')),
        'utf8',
      ));
      fixture.mutate({ root: copy, provenance, reportPath });
      fs.writeFileSync(
        path.join(copy, ...provenancePath.split('/')),
        jsonBytes(provenance),
      );
      const copiedAdapter = createReview({ root: copy });
      try {
        assert.throws(
          () => copiedAdapter.readHistory({
            scope: feature.scope,
            submissionId: fixture.sealed.submissionId,
            signal: new AbortController().signal,
          }),
          (error) => isReviewError(error, 'review_evidence_invalid'),
        );
        mutationResults.push(fixture.name);
      } finally {
        copiedAdapter.dispose();
        fs.rmSync(copy, { recursive: true, force: true });
      }
    });
  }

  // Assert
  assert.equal(selectedV1.report, v1.report,
    'the history reader reconstructs and byte-compares the original version-1 report');
  assert.equal(
    hash(v1.report),
    'sha256:308500adae32a5a3c835903647ab7b1661bc2be8a51cb18c6e17c3c223e5e5dd',
    'the anchored synthetic old-format report is a fixed byte fixture',
  );
  for (const [selected, sealed] of [[selectedV1, v1], [selectedV2, v2]]) {
    assert.deepEqual(selected.snapshots, [{
      id: 'S1', label: null, filename: 'annotated.png', marks: 1, imageRevision: hash(sealed.image), width: 640, height: 480,
      traceSummary: null, traceRevision: null,
    }], 'one screen, with nothing invented for what these versions never recorded');
    for (const [name, bytes] of [['working.json', sealed.workingBytes], ['report.md', Buffer.from(sealed.report)],
      ['annotated.png', sealed.image], ['provenance.json', jsonBytes(sealed.provenance)]]) {
      assert.deepEqual(read(root, `${sealed.directory}/${name}`), bytes, `${name} is never rewritten`);
    }
  }
  assert.equal(selectedV1.provenance.capture.beforeSignature, state.view.signature);
  assert.equal(v1.provenance.capture.selectors[0].elementRevision, fullRevision,
    'version 1 binds the complete descriptor, including host-observed styles');
  assert.notEqual(fullRevision, portableRevision,
    'the historical full-descriptor assertion cannot pass if styles are accidentally omitted');
  assert.equal(selectedV2.report, v2.report);
  assert.equal(
    hash(v2.report),
    'sha256:757c3377901ee6e07cd472ff0da58db9f2473c30c1e4c7a292e198876c9fb2aa',
    'the version-2 report keeps the bytes it had before version 3 existed',
  );
  assert.equal(v2.provenance.capture.beforeSignature, v2.provenance.capture.afterSignature);
  assert.notEqual(v2.provenance.capture.beforeSignature, state.view.signature,
    'version 2 requires only renderer-local before/after equality');
  assert.equal(v2.provenance.capture.selectors[0].elementRevision, portableRevision,
    'version 2 binds the portable descriptor subset');
  assert.notEqual(v2.provenance.capture.selectors[0].elementRevision, fullRevision);
  assert.deepEqual(mutationResults, mutations.map(({ name }) => name),
    'every forged, mismatched, or renderer-unstable seal is rejected');
});

test('T011 history enforces exact owner and UUID scope while qualifying malformed, unsafe, and bounded neighbors', {
  timeout: 30_000,
}, async () => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-history-scope-'));
  const alpha = createFeature(root, '611', 'alpha-history');
  const beta = createFeature(root, '612', 'beta-history');
  const alphaSeal = sealedHistory(root, alpha);
  const betaSeal = sealedHistory(root, beta);
  const adapter = createReview({ root });
  try {
    // Act + Assert: one owner cannot see another owner's history.
    const alphaList = adapter.readHistory({ scope: alpha.scope, signal: new AbortController().signal });
    const betaList = adapter.readHistory({ scope: beta.scope, signal: new AbortController().signal });
    assert.deepEqual(alphaList.items.map(({ submissionId }) => submissionId), [alphaSeal.submissionId]);
    assert.deepEqual(betaList.items.map(({ submissionId }) => submissionId), [betaSeal.submissionId]);
    assert.equal(JSON.stringify(alphaList).includes(betaSeal.submissionId), false);
    assert.equal(JSON.stringify(betaList).includes(alphaSeal.submissionId), false);

    assert.throws(
      () => adapter.readHistory({
        scope: alpha.scope,
        submissionId: '../not-a-uuid',
        signal: new AbortController().signal,
      }),
      (error) => isReviewError(error, 'review_invalid_input'),
    );
    assert.throws(
      () => adapter.readHistory({
        scope: { ...alpha.scope, ideaPath: beta.ideaPath },
        signal: new AbortController().signal,
      }),
      (error) => isReviewError(error, 'review_source_changed'),
    );

    const parent = `${alpha.directory}/reviews`;
    write(root, `${parent}/not-a-uuid/provenance.json`, '{}');
    const incomplete = randomUUID();
    write(root, `${parent}/${incomplete}/report.md`, 'partial report\n');
    const nonregular = randomUUID();
    fs.mkdirSync(path.join(root, ...`${parent}/${nonregular}/working.json`.split('/')), { recursive: true });
    const symlink = randomUUID();
    if (process.platform !== 'win32') {
      fs.symlinkSync(
        path.join(root, ...alphaSeal.directory.split('/')),
        path.join(root, ...parent.split('/'), symlink),
        'dir',
      );
      assert.throws(
        () => adapter.readHistory({
          scope: alpha.scope,
          submissionId: symlink,
          signal: new AbortController().signal,
        }),
        (error) => isReviewError(error, 'review_unsafe_path'),
      );
    }
    assert.throws(
      () => adapter.readHistory({
        scope: alpha.scope,
        submissionId: nonregular,
        signal: new AbortController().signal,
      }),
      (error) => isReviewError(error, 'review_unsafe_path'),
    );
    for (let index = 0; index < 70; index += 1) {
      fs.mkdirSync(path.join(root, ...parent.split('/'), randomUUID()), { recursive: true });
    }

    // Act
    const partial = adapter.readHistory({
      scope: alpha.scope,
      signal: new AbortController().signal,
    });

    // Assert
    assert.equal(partial.coverage.state, 'partial');
    assert.match(partial.coverage.reason, /unreadable, incomplete, or outside the bounded history read/);
    assert.ok(partial.items.length <= 1, 'bounded collection cannot fabricate records from malformed neighbors');

    write(root, '.dude/ideas/999-ambiguous-history.md', [
      '---',
      'title: ambiguous history',
      'slug: ambiguous-history',
      'status: defined',
      `spec_path: ${alpha.specPath}`,
      '---',
      '',
      '## Idea',
      '',
      'Duplicate owner fixture.',
      '',
    ].join('\n'));
    assert.throws(
      () => adapter.readHistory({ scope: alpha.scope, signal: new AbortController().signal }),
      (error) => isReviewError(error, 'review_source_changed'),
      'selected owner ambiguity invalidates the history scope',
    );
  } finally {
    adapter.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('T011 history refuses report, image, provenance, and working tamper or oversize without changing original bytes', async (t) => {
  // Arrange
  const original = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-history-tamper-'));
  const feature = createFeature(original, '621', 'tamper-history');
  const sealed = sealedHistory(original, feature);
  const cases = [
    {
      name: 'report bytes',
      code: 'review_evidence_invalid',
      tamper(root) { fs.appendFileSync(path.join(root, ...`${sealed.directory}/report.md`.split('/')), 'tampered'); },
    },
    {
      name: 'PNG bytes',
      code: 'review_evidence_invalid',
      tamper(root) { write(root, `${sealed.directory}/annotated.png`, png(16, 16)); },
    },
    {
      name: 'provenance seal',
      code: 'review_evidence_invalid',
      tamper(root) {
        const file = path.join(root, ...`${sealed.directory}/provenance.json`.split('/'));
        const value = JSON.parse(fs.readFileSync(file, 'utf8'));
        value.reportRevision = hash('other report');
        fs.writeFileSync(file, jsonBytes(value));
      },
    },
    {
      name: 'working state',
      code: 'review_evidence_invalid',
      tamper(root) {
        const file = path.join(root, ...`${sealed.directory}/working.json`.split('/'));
        const value = JSON.parse(fs.readFileSync(file, 'utf8'));
        value.state.notes = 'different working bytes';
        fs.writeFileSync(file, jsonBytes(value));
      },
    },
    {
      name: 'oversized selected report',
      code: 'review_unsafe_path',
      tamper(root) {
        fs.truncateSync(
          path.join(root, ...`${sealed.directory}/report.md`.split('/')),
          REVIEW_LIMITS.reportBytes + 1,
        );
      },
    },
    {
      name: 'oversized selected image',
      code: 'review_unsafe_path',
      tamper(root) {
        fs.truncateSync(
          path.join(root, ...`${sealed.directory}/annotated.png`.split('/')),
          REVIEW_LIMITS.pngBytes + 1,
        );
      },
    },
  ];
  try {
    for (const fixture of cases) {
      await t.test(fixture.name, () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-history-copy-'));
        fs.cpSync(original, root, { recursive: true });
        const copiedFeature = {
          ...feature,
          root,
        };
        fixture.tamper(root);
        const before = snapshot(root);
        const adapter = createReview({ root });
        try {
          // Act + Assert
          assert.throws(
            () => adapter.readHistory({
              scope: copiedFeature.scope,
              submissionId: sealed.submissionId,
              signal: new AbortController().signal,
            }),
            (error) => isReviewError(error, fixture.code),
          );
          assert.deepEqual(snapshot(root), before, 'read refusal leaves every original byte and path untouched');
        } finally {
          adapter.dispose();
          fs.rmSync(root, { recursive: true, force: true });
        }
      });
    }
  } finally {
    fs.rmSync(original, { recursive: true, force: true });
  }
});

test('review limits reject out-of-view, malformed caret, duplicate IDs, oversized text, and invalid viewport scaling', () => {
  // Arrange
  const duplicate = randomUUID();
  const valid = savedState();
  const styleNames = Array.from({ length: 33 }, (_, index) => (
    `x-${String.fromCharCode(97 + Math.floor(index / 26))}${String.fromCharCode(97 + (index % 26))}`
  ));
  const target = {
    selector: '#style-cap',
    selectorMatches: 1,
    tag: 'rect',
    text: '',
    rect: { x: 20, y: 20, width: 80, height: 40 },
    styles: Object.fromEntries(styleNames.slice(0, 32).map((name) => [name, 'currentColor'])),
  };
  const atStyleCapInput = {
    ...valid,
    annotations: [annotation({
      tool: 'comment',
      x1: 40,
      y1: 40,
      x2: 40,
      y2: 40,
      element: target,
    })],
  };

  // Act
  const atStyleCap = workingState(atStyleCapInput);

  // Assert
  assert.deepEqual(
    Object.keys(atStyleCap.view).sort(),
    ['signature', 'viewport'],
    'private inspection evidence does not extend the persisted view contract',
  );
  assert.equal(Object.keys(atStyleCap.annotations[0].element.styles).length, 32);
  assert.throws(
    () => workingState({
      ...atStyleCapInput,
      annotations: [{
        ...atStyleCapInput.annotations[0],
        element: {
          ...target,
          styles: { ...target.styles, [styleNames[32]]: 'currentColor' },
        },
      }],
    }),
    (error) => isReviewError(error, 'review_invalid_input'),
  );
  assert.throws(
    () => workingState({
      ...valid,
      annotations: [annotation({ id: duplicate }), annotation({ id: duplicate, x1: 300, x2: 420 })],
    }),
    (error) => isReviewError(error, 'review_invalid_input'),
  );
  assert.throws(
    () => workingState({
      ...valid,
      selectedId: valid.annotations[0].id,
      caret: { id: valid.annotations[0].id, field: 'comment', start: 4, end: 2, direction: 'none' },
    }),
    (error) => isReviewError(error, 'review_invalid_input'),
  );
  assert.throws(
    () => workingState({ ...valid, notes: 'x'.repeat(32769) }),
    (error) => isReviewError(error, 'review_invalid_input'),
  );
  assert.throws(
    () => workingState({
      ...valid,
      view: view({ width: REVIEW_LIMITS.dimension, height: REVIEW_LIMITS.dimension, deviceScale: 4 }),
    }),
    (error) => isReviewError(error, 'review_invalid_input'),
  );
  const outside = workingState({
    ...valid,
    view: view({ width: 200, height: 160 }),
    annotations: [annotation({ x1: 190, y1: 140, x2: 260, y2: 220 })],
  });
  assert.throws(
    () => assertVisibleAnnotations(outside),
    (error) => isReviewError(error, 'review_outside_viewport'),
  );
});

/*
 * 085 App theme: while Canvas follows the GitHub app theme, Review saves the
 * palette its engine resolved as explicit sRGB and the browser's own font
 * list. Each case owns a project-relative workspace, removed afterward.
 */
const APP_THEME_FIXTURE_PREFIX = fileURLToPath(new URL('../../../.dude-canvas-test-085-', import.meta.url));
/** What the engine saved over the observed dark app theme and over Fluent light, as the 085 browser cases recorded. */
const APP_THEME_PALETTES = Object.freeze({
  dark: Object.freeze({
    stroke: 'rgb(227, 125, 128)', background: 'rgb(45, 43, 85)', foreground: 'rgb(255, 255, 255)',
    highlightFill: 'rgba(129, 116, 0, 0.5)', highlightStroke: 'rgb(253, 234, 61)', selection: 'rgb(163, 151, 230)',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji"',
  }),
  light: Object.freeze({
    stroke: 'rgb(209, 52, 56)', background: 'rgb(255, 255, 255)', foreground: 'rgb(36, 36, 36)',
    highlightFill: 'rgb(254, 247, 178)', highlightStroke: 'rgb(253, 227, 0)', selection: 'rgb(15, 108, 189)',
    fontFamily: '"Segoe UI", "Segoe UI Web (West European)", -apple-system, BlinkMacSystemFont, Roboto, "Helvetica Neue", sans-serif',
  }),
});

test('085 App theme: markup saved with an explicit sRGB palette and the app font list restores live and as history, and seals, in both tones', { timeout: 30_000 }, async (t) => {
  const root = fs.mkdtempSync(APP_THEME_FIXTURE_PREFIX);
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }));
  const feature = createFeature(root, '850', 'app-theme');
  for (const tone of /** @type {const} */ (['dark', 'light'])) {
    const request = requestFor(feature);
    const state = savedState({ view: view({ theme: tone }), palette: { ...APP_THEME_PALETTES[tone] } });
    const working = draft({ snapshots: [screen({ view: { ...screen().view, viewport: state.view.viewport } })], palette: state.palette });
    const adapter = createReview({ root });
    const input = adapterInput(root, request);
    let revision;
    try {
      const opened = await adapter.openReview(input);
      const saved = await adapter.saveReview({ ...input, workingRevision: opened.workingRevision, working });
      revision = saved.workingRevision;
      const live = await adapter.openReview({ ...input, allocate: false });
      assert.deepEqual([live.status, live.editable, live.working], ['editing', true, working], `${tone}: the live reopen restores it exactly`);
    } finally {
      adapter.dispose();
    }
    const restored = createReview({ root });
    try {
      const reopened = await restored.openReview(adapterInput(root, request, {
        submissionId: input.submissionId, allocate: false,
        binding: { sessionId: 'fresh-session', providerGeneration: 'fresh-generation', toolCallId: 'fresh-tool', requestHandle: 'fresh-handle' },
      }));
      assert.deepEqual([reopened.status, reopened.workingRevision, reopened.working], ['historical', revision, working],
        `${tone}: a later Canvas restores the same bytes as read-only evidence`);
    } finally {
      restored.dispose();
    }
    const sealed = sealedHistory(root, feature, { version: 2, state, revisionText: null });
    const reader = createReview({ root });
    try {
      const selected = reader.readHistory({ scope: feature.scope, submissionId: sealed.submissionId, signal: new AbortController().signal });
      assert.deepEqual([selected.status, selected.report], ['historical', sealed.report], `${tone}: the sealed evidence verifies`);
      assert.equal(historyImage(reader, feature.scope, { submissionId: sealed.submissionId, snapshotId: 'S1',
        provenanceRevision: selected.provenanceRevision }).equals(sealed.image), true);
      assert.deepEqual(JSON.parse(read(root, `${sealed.directory}/working.json`).toString('utf8')).state.palette, APP_THEME_PALETTES[tone]);
    } finally {
      reader.dispose();
    }
  }
});

test('085 App theme: the closed saved palette still refuses unresolved CSS color forms and unsafe font lists', () => {
  const base = savedState({ view: view({ theme: 'dark' }), palette: { ...APP_THEME_PALETTES.dark } });
  assert.deepEqual(workingState(base).palette, APP_THEME_PALETTES.dark, 'explicit sRGB rgb() and rgba() are accepted as saved');
  assert.deepEqual(workingState(savedState()).palette, palette(), 'hex palettes saved before 085 stay valid');
  for (const [key, value] of [
    ['background', 'color-mix(in srgb, #2d2b55, #ffffff 6%)'],
    ['stroke', 'color(srgb 0.89 0.49 0.5)'],
    ['selection', 'oklch(0.7 0.1 290)'],
    ['foreground', 'var(--text-color-default, #ffffff)'],
    ['highlightFill', 'rgb(129 116 0 / 50%)'],
    ['highlightFill', 'rgba(129, 116, 0, 1.5)'],
    ['fontFamily', 'Segoe UI; color: red'],
    ['fontFamily', '<style>'],
    ['fontFamily', 'a'.repeat(257)],
  ]) {
    assert.throws(() => workingState({ ...base, palette: { ...base.palette, [key]: value } }),
      (error) => isReviewError(error, 'review_invalid_input'), `${key}: ${value}`);
  }
});

test('100 the first script of a served mock comes before all of its own, and after its doctype', { timeout: 30_000 }, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-first-script-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const adapter = createReview({ root });
  t.after(() => adapter.dispose());
  const rest = '<html lang="en"><script>const own = "<!doctype html>";</script><p>Text</p></html>';
  for (const [index, start] of ['', '<!doctype html>', '<?xml version="1.0"?>\n<!-- A > B -->\n<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN" "x">', '<!-- <!doctype html> -->'].entries()) {
    const input = adapterInput(root, requestFor(createFeature(root, `87${index}`, `first-script-${index}`, { html: start + rest })));
    const opened = await adapter.openReview(input), served = adapter.readResource({ ...input, resourcePath: opened.framePath }).bytes.toString('utf8');
    const own = /doctype [^>]*>$/i.test(start) ? start : '';
    assert.ok(served.startsWith(`${own}<script>`), `after ${JSON.stringify(own)} in ${JSON.stringify(start)}`);
    assert.ok(served.includes(`</script>${start.slice(own.length)}${rest}`), 'the mock itself stays whole');
  }
});

test('readResource permits only the injected bridge modules in offline mock meta Content-Security-Policy tags', { timeout: 30_000 }, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-meta-csp-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }));
  const origin = 'http://127.0.0.1:43123';
  const bridgeUrls = `${origin}/review/bridge.mjs ${origin}/review/inspector.mjs`;
  const cases = [
    {
      name: 'standard offline mock meta CSP',
      number: '861',
      slug: 'meta-csp-standard',
      html: [
        '<!doctype html><html><head><meta charset="utf-8">',
        '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; connect-src \'none\'; form-action \'none\'; base-uri \'none\'">',
        '</head><body><main>Offline mock</main></body></html>',
      ].join('\n'),
      check: (served) => {
        assert.match(served, new RegExp(`script-src 'unsafe-inline' ${bridgeUrls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')};`));
        assert.match(served, /connect-src 'none'; form-action 'none'; base-uri 'none'/);
      },
    },
    {
      name: 'default-src none without script-src adds script-src-elem only for bridge',
      number: '862',
      slug: 'meta-csp-default-none',
      html: '<!doctype html><head><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"></head><body>Pure CSS mock</body>',
      check: (served) => {
        assert.match(served, new RegExp(`default-src 'none'; style-src 'unsafe-inline'; script-src-elem ${bridgeUrls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`));
        assert.doesNotMatch(served, /script-src-elem[^"]*unsafe-inline/);
      },
    },
    {
      name: 'explicit script-src none replaces none with bridge URLs',
      number: '863',
      slug: 'meta-csp-script-none',
      html: '<!doctype html><head><META CONTENT="default-src \'none\'; script-src \'none\'; img-src data:" HTTP-EQUIV=\'content-security-policy\'></head><body>Static mock</body>',
      check: (served) => {
        assert.match(served, new RegExp(`script-src ${bridgeUrls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}; img-src data:`));
        assert.doesNotMatch(served, /script-src 'none'/);
      },
    },
    {
      name: 'script-src-elem takes precedence and comments/script literals stay untouched',
      number: '864',
      slug: 'meta-csp-script-elem',
      html: [
        '<!doctype html><head>',
        '<!-- <meta http-equiv="Content-Security-Policy" content="default-src \'none\'"> -->',
        '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; script-src-elem \'unsafe-inline\'">',
        '</head><body><script>const literal = \'<meta http-equiv="Content-Security-Policy" content="default-src \\\'none\\\'">\';</script></body>',
      ].join('\n'),
      check: (served) => {
        assert.match(served, new RegExp(`script-src 'unsafe-inline'; script-src-elem 'unsafe-inline' ${bridgeUrls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`));
        assert.ok(served.includes('<!-- <meta http-equiv="Content-Security-Policy" content="default-src \'none\'"> -->'));
        assert.ok(served.includes("const literal = '<meta http-equiv=\"Content-Security-Policy\" content=\"default-src \\'none\\'\">';"));
      },
    },
  ];
  const adapter = createReview({ root });
  try {
    for (const fixture of cases) {
      const feature = createFeature(root, fixture.number, fixture.slug, { html: fixture.html });
      const request = requestFor(feature);
      const input = adapterInput(root, request, { origin });
      const opened = await adapter.openReview(input);
      const frame = adapter.readResource({ ...input, resourcePath: opened.framePath });
      const served = frame.bytes.toString('utf8');
      fixture.check(served);
      assert.match(served, /data-dude-review-bridge/);
      assert.equal(read(root, feature.artifactPath).toString('utf8'), fixture.html, `${fixture.name}: source bytes on disk stay untouched`);
    }
  } finally {
    adapter.dispose();
  }
});

/*
 * Feature 100: version 2 drafts hold up to eight locked screens, and version 3
 * seals hold one image per marked screen. Real captures are exercised by
 * scripts/dude-canvas-ui/browser.test.mjs.
 */
test('100 drafts hold every stated limit and refuse one more without shortening anything', () => {
  // Arrange
  const typed = (value, target = {}) => ({ kind: 'change', target: { ...TARGET, ...target }, value });
  const traced = (...trace) => draft({ snapshots: [screen({ trace })] });
  const marks = (count, overrides = {}) => Array.from({ length: count }, () => annotation(overrides));
  // Comments fill most of the file; notes then place it exactly on the byte.
  const sized = (bytes) => {
    const full = (notes) => draft({ notes, snapshots: [screen({ annotations: marks(60, { comment: 'x'.repeat(8192) }) })] });
    const base = full('');
    return { ...base, notes: 'n'.repeat(bytes - jsonBytes(base).length) };
  };
  /** @type {Array<[string, number, number, (size:number)=>any]>} */
  const limits = [
    ['screens', 8, 9, (size) => draft({ snapshots: Array.from({ length: size }, () => screen()) })],
    ['steps', 100, 101, (size) => traced(...Array.from({ length: size }, () => ({ kind: 'click', target: TARGET, x: 0, y: 1 })))],
    ['drag distance', 1000000, 1000001, (size) => traced({ kind: 'drag', target: TARGET, x: 0, y: 1, dx: -size, dy: 0.5 })],
    ['scroll position around a press', 1000000, 1000001, (size) => traced({ kind: 'click', target: TARGET, x: 0, y: 1, scrolled: [[2, -size, 0.5]] },
      { kind: 'drag', target: TARGET, x: 0, y: 1, scrolled: [], dx: 5, dy: 0 })],
    ['scrolled areas around a press', 100, 101, (size) => traced({ kind: 'click', target: TARGET, x: 0, y: 1, scrolled: Array.from({ length: size }, (_, level) => [level, 0, 40]) })],
    ['marks across every screen', 300, 301, (size) => draft({ snapshots: [screen({ annotations: marks(150) }), screen({ annotations: marks(size - 150) })] })],
    ['label bytes in UTF-8, not characters', 80, 81, (size) => draft({ snapshots: [screen({ label: `${'界'.repeat(26)}${'a'.repeat(size - 78)}` })] })],
    ['selector bytes', 1024, 1025, (size) => traced(typed('', { selector: `#${'é'.repeat(511)}${'a'.repeat(size - 1023)}` }))],
    ['tag bytes', 40, 41, (size) => traced(typed('', { tag: 'x'.repeat(size) }))],
    ['type bytes', 40, 41, (size) => traced(typed('', { type: 'x'.repeat(size) }))],
    ['control name bytes', 256, 257, (size) => traced(typed('', { name: 'x'.repeat(size) }))],
    ['typed text bytes', 8192, 8193, (size) => traced(typed('x'.repeat(size)))],
    ['comment bytes', 8192, 8193, (size) => draft({ snapshots: [screen({ annotations: marks(1, { comment: 'x'.repeat(size) }) })] })],
    ['shared note bytes', 32768, 32769, (size) => draft({ notes: 'x'.repeat(size) })],
    ['draft file bytes', REVIEW_LIMITS.workingBytes, REVIEW_LIMITS.workingBytes + 1, sized],
    ...['width', 'height'].map((side) => /** @type {[string, number, number, (size:number)=>any]} */ ([`image pixels in ${side}, scaled`, 4096, 4098,
      (size) => draft({ snapshots: [screen({ view: { ...screen().view, viewport: view({ deviceScale: 2, [side]: size / 2 }).viewport } })] })])),
  ];

  // Act + Assert
  for (const [name, limit, over, build] of limits) {
    const allowed = build(limit);
    assert.deepEqual(draftState(allowed), allowed, `${limit} ${name} are kept exactly`);
    assert.throws(() => draftState(build(over)), (error) => isReviewError(error, 'review_invalid_input'), `${over} ${name} are refused`);
  }
});

test('100 screen labels refuse whatever could split a line before trimming can hide it', () => {
  // Arrange
  const labelled = (label) => draftState(draft({ snapshots: [screen({ label })] })).snapshots[0].label;

  // Act + Assert: outer whitespace goes; everything inside is the reviewer's.
  assert.equal(labelled('  Billing \u00a0 step 2  '), 'Billing \u00a0 step 2');
  assert.equal(labelled('\u00a0第一 😀 ## `x`\u00a0'), '第一 😀 ## `x`');
  for (const [name, label] of [
    ['trailing CR', 'Billing\r'], ['leading LF', '\nBilling'], ['trailing tab', 'Billing\t'], ['inner CRLF', 'Bill\r\ning'],
    ['NUL', 'Bill\u0000ing'], ['DEL', 'Billing\u007f'], ['next line', 'Billing\u0085'],
    ['line separator', 'Billing\u2028'], ['paragraph separator', '\u2029Billing'],
    ['lone surrogate', 'Billing \ud83d'], ['blank', ''], ['whitespace only', ' \u00a0 '], ['number', 7],
  ]) {
    assert.throws(() => labelled(label), (error) => isReviewError(error, 'review_invalid_input'), name);
  }
  assert.equal(draftState(draft({ snapshots: [screen(), screen()] })).snapshots.length, 2, 'two screens may share a name');
});

test('100 drafts refuse foreign shapes, shared identities, secrets, and marks without their screen', () => {
  // Arrange
  const click = { kind: 'click', target: TARGET, x: 0.5, y: 0.5 };
  const withStep = (step) => (state) => { state.snapshots[0].trace = [step]; };
  const invalid = [
    ['version 1 state', (state) => { for (const key of Object.keys(state)) delete state[key]; Object.assign(state, savedState()); }],
    ['unknown draft key', (state) => { state.live = true; }],
    ['unknown screen key', (state) => { state.snapshots[0].thumbnail = 'data:'; }],
    ['screen without a view', (state) => { state.snapshots[0].view = null; }],
    ['view without its nested scrolls', (state) => { delete state.snapshots[0].view.scrolls; }],
    ['screen without a reached state', (state) => { state.snapshots[0].stateRevision = null; }],
    ['screens without a palette', (state) => { state.palette = null; }],
    ['screen identity that is not a UUID', (state) => { state.snapshots[0].id = 'S1'; }],
    ['two screens with one identity', (state) => { state.snapshots.push(screen({ id: state.snapshots[0].id })); }],
    ['one mark on two screens', (state) => { state.snapshots.push(screen({ annotations: structuredClone(state.snapshots[0].annotations) })); }],
    ['selection of a removed mark', (state) => { state.selectedId = randomUUID(); }],
    ['caret past its text', (state) => { state.caret = { id: state.snapshots[0].annotations[0].id, field: 'comment', start: 0, end: 1, direction: 'none' }; }],
    ['unknown action', withStep({ kind: 'scroll', target: TARGET, x: 0, y: 0 })],
    ['action with an extra key', withStep({ ...click, at: 12 })],
    ['target with an extra key', withStep({ ...click, target: { ...TARGET, text: 'Save' } })],
    ['press outside its target', withStep({ ...click, x: 1.01 })],
    ['press at no position', withStep({ ...click, y: Number.NaN })],
    ['scroll position without its level', withStep({ ...click, scrolled: [[0, 40]] })],
    ['scroll position at no level', withStep({ ...click, scrolled: [[-1, 0, 40]] })],
    ['scroll position around a key', withStep({ kind: 'key', target: TARGET, key: 'Enter', shift: false, scrolled: [] })],
    ['drag without its distance', withStep({ ...click, kind: 'drag' })],
    ['drag to no position', withStep({ ...click, kind: 'drag', dx: 0, dy: null })],
    ['click with a distance', withStep({ ...click, dx: 0, dy: 0 })],
    ['printable key', withStep({ kind: 'key', target: TARGET, key: 'a', shift: false })],
    ['key without its Shift state', withStep({ kind: 'key', target: TARGET, key: 'Enter', shift: null })],
    ['numeric edit', withStep({ kind: 'input', target: TARGET, value: 1 })],
    ['password text', withStep({ kind: 'input', target: { ...TARGET, type: 'password' }, value: 'hunter2' })],
    ['chosen file', withStep({ kind: 'change', target: { ...TARGET, type: 'file' }, value: 'C:\\fakepath\\plan.pdf' })],
  ];
  const element = { selector: '#field', selectorMatches: 1, tag: 'input', text: '', rect: { x: 60, y: 60, width: 90, height: 30 }, styles: {} };
  const unanchored = [
    ['pin without a target', annotation({ tool: 'comment', x1: 80, y1: 80, x2: 80, y2: 80 })],
    ['target inside a scroll area this view never recorded', annotation({ element, scrollBasis: [{ selector: '#list', scrollLeft: 0, scrollTop: 0 }] })],
  ];

  // Act + Assert
  assert.doesNotThrow(() => draftState(draft()), 'the unmutated draft is valid');
  for (const [name, mutate] of invalid) {
    const state = draft();
    mutate(state);
    assert.throws(() => draftState(state), (error) => isReviewError(error, 'review_invalid_input'), name);
  }
  for (const [name, mark] of unanchored) {
    assert.throws(() => draftState(draft({ snapshots: [screen({ annotations: [mark] })] })),
      (error) => isReviewError(error, 'review_anchor_invalid'), name);
  }
});

test('100 a new review starts empty, and a refused save leaves the last draft byte-identical', { timeout: 30_000 }, async (t) => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-draft-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const feature = createFeature(root, '701', 'draft');
  const adapter = createReview({ root });
  t.after(() => adapter.dispose());
  const input = adapterInput(root, requestFor(feature));
  const opened = await adapter.openReview(input);
  const file = `${feature.directory}/reviews/${input.submissionId}/working.json`;
  assert.deepEqual(opened.working, { snapshots: [], notes: '', palette: null, tool: 'select', selectedId: null, caret: null });
  assert.equal(JSON.parse(read(root, file).toString('utf8')).version, 2);
  const marked = draft({ snapshots: [screen({ trace: [{ kind: 'key', target: TARGET, key: 'Tab', shift: true }] }), screen({ annotations: [] })] });
  const saved = await adapter.saveReview({ ...input, workingRevision: opened.workingRevision, working: marked });
  const before = read(root, file);

  // Act + Assert
  const oversized = draft({ snapshots: [screen({ annotations: Array.from({ length: 60 }, () => annotation({ comment: 'x'.repeat(8192) })) })] });
  oversized.notes = 'n'.repeat(REVIEW_LIMITS.workingBytes - jsonBytes(oversized).length);
  for (const [name, working, workingRevision, code] of [
    ['a version 1 draft', savedState(), saved.workingRevision, 'review_invalid_input'],
    ['a draft that only its file envelope makes too large', oversized, saved.workingRevision, 'review_invalid_input'],
    ['an older revision', draft(), opened.workingRevision, 'review_conflict'],
  ]) {
    await assert.rejects(adapter.saveReview({ ...input, workingRevision, working }), (error) => isReviewError(error, code), name);
    assert.deepEqual(read(root, file), before, `${name} changes nothing`);
  }
  const reopened = await adapter.openReview({ ...input, allocate: false });
  assert.deepEqual([reopened.working, reopened.workingRevision, reopened.editable], [marked, saved.workingRevision, true]);
  await assert.rejects(adapter.sealReview({ ...input, workingRevision: opened.workingRevision }), (error) => isReviewError(error, 'review_conflict'));
  const unmarked = await adapter.saveReview({ ...input, workingRevision: saved.workingRevision, working: draft({ notes: 'Notes alone.', snapshots: [screen({ annotations: [] })] }) });
  await assert.rejects(adapter.sealReview({ ...input, workingRevision: unmarked.workingRevision }), (error) => isReviewError(error, 'review_invalid_input'),
    'notes and unmarked screens are not annotations to send');
});

test('100 a saved mark never moves to another screen or outlives the view it was drawn on', { timeout: 30_000 }, async (t) => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-marks-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const adapter = createReview({ root });
  t.after(() => adapter.dispose());
  const input = adapterInput(root, requestFor(createFeature(root, '704', 'marks')));
  let { workingRevision } = await adapter.openReview(input);
  const save = async (working) => { ({ workingRevision } = await adapter.saveReview({ ...input, workingRevision, working })); };
  const click = { kind: 'click', target: TARGET, x: 0.5, y: 0.5 };
  // The same place captured twice, so only its identity tells the second apart.
  const first = screen({ trace: [click] }), second = { ...first, id: randomUUID(), label: 'Screen B', annotations: [] };
  await save(draft({ snapshots: [first, second] }));

  // Act + Assert
  for (const [name, snapshots] of [
    ['moved to another screen', [{ ...first, annotations: [] }, { ...second, annotations: first.annotations }]],
    ['kept after other actions reached the screen', [{ ...first, trace: [click, click] }, second]],
    ['kept on another scroll position', [{ ...first, view: { ...first.view, viewport: { ...first.view.viewport, scrollY: 40 } } }, second]],
    ['kept on another reached state', [{ ...first, stateRevision: hash('retaken') }, second]],
  ]) {
    await assert.rejects(save(draft({ snapshots })), (error) => isReviewError(error, 'review_invalid_input'), name);
  }
  await save(draft({ snapshots: [second, { ...first, label: 'Renamed', annotations: [{ ...first.annotations[0], comment: 'Edited', x2: 300 }] }] }));
  await save(draft({ snapshots: [{ ...first, trace: [click, click], stateRevision: hash('retaken'), annotations: [annotation()] }, second] }));
  await save(draft({ snapshots: [second] }));
});

test('100 any flat output blocks changes as incomplete until a seal outranks it', { timeout: 30_000 }, async (t) => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-partial-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const feature = createFeature(root, '702', 'partial');
  const adapter = createReview({ root });
  t.after(() => adapter.dispose());
  const input = adapterInput(root, requestFor(feature));
  const opened = await adapter.openReview(input);
  const saved = await adapter.saveReview({ ...input, workingRevision: opened.workingRevision, working: draft() });
  const directory = `${feature.directory}/reviews/${input.submissionId}`;
  const attempts = (code, name) => Promise.all([
    assert.rejects(adapter.saveReview({ ...input, workingRevision: saved.workingRevision, working: draft() }), (error) => isReviewError(error, code), `${name}: save`),
    assert.rejects(adapter.sealReview({ ...input, workingRevision: saved.workingRevision }), (error) => isReviewError(error, code), `${name}: seal`),
  ]);

  // Act + Assert
  assert.deepEqual(history(adapter, feature.scope), { scope: feature.scope, items: [], coverage: { state: 'current', reason: null } },
    'a draft alone is not a submission');
  for (const name of ['report.md', 'annotated.png', 'snapshot-01.png', 'snapshot-08.png']) {
    write(root, `${directory}/${name}`, 'interrupted');
    const partial = await adapter.openReview({ ...input, allocate: false });
    assert.deepEqual([partial.status, partial.editable], ['incomplete', false], name);
    await attempts('review_incomplete', name);
    assert.deepEqual([history(adapter, feature.scope).items, history(adapter, feature.scope).coverage.state], [[], 'partial'], name);
    assert.equal(read(root, `${directory}/${name}`).toString(), 'interrupted', `${name} is not repaired or overwritten`);
    fs.rmSync(path.join(root, ...`${directory}/${name}`.split('/')));
  }
  write(root, `${directory}/snapshot-02.png`, 'interrupted');
  write(root, `${directory}/provenance.json`, '{}');
  await attempts('review_sealed', 'sealed');
});

test('100 one report orders shared text before each screen and keeps authored text from becoming structure', () => {
  // Arrange
  const hostile = '  keep\n    ```\n    ## Overall notes\n    ```\n### S2-1. forged\n`````\nend  ';
  const element = { selector: '#field', selectorMatches: 1, tag: 'input', text: '', rect: { x: 60, y: 160, width: 90, height: 30 }, styles: { color: 'rgb(0, 0, 0)' } };
  const basis = [{ selector: '#list', scrollLeft: 0, scrollTop: 0 }];
  const secret = 'typed-4111-1111';
  const state = draft({
    notes: hostile,
    snapshots: [
      screen({ label: '## Overall notes', trace: [
        { kind: 'click', target: TARGET, x: 0.5, y: 0.5 }, { kind: 'input', target: TARGET, value: secret },
        { kind: 'change', target: TARGET, value: 'on' }, { kind: 'key', target: TARGET, key: 'Enter', shift: false },
        { kind: 'drag', target: TARGET, x: 0.5, y: 0.5, dx: -40, dy: 12.5 },
      ], annotations: [annotation({ comment: hostile }), annotation({ tool: 'arrow', x1: 60, y1: 60, x2: 160, y2: 160 })] }),
      screen({ label: 'Unmarked', annotations: [] }),
      screen({ label: '第二 "B"', view: { ...screen().view, scrolls: [{ selector: '#list', scrollLeft: 0, scrollTop: 40 }] },
        annotations: [annotation({ tool: 'comment', x1: 80, y1: 180, x2: 80, y2: 180, replacement: 'Shorter', element, scrollBasis: basis })] }),
    ],
  });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-report-'));
  let sealed;
  try {
    sealed = sealedSnapshots(root, createFeature(root, '703', 'report'), { state, revisionText: hostile });
    // Act: the same reader that history uses rebuilds and byte-compares it.
    const adapter = createReview({ root });
    assert.equal(history(adapter, sealed.working.scope, { submissionId: sealed.submissionId }).report, sealed.report);
    adapter.dispose();
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
  const { report, provenance: { snapshots } } = sealed;
  // Read it as Markdown does: a fence closes only on one at least as long.
  let fence = null;
  const structure = report.split('\n').filter((line) => {
    const run = /^(`{3,})/.exec(line)?.[1].length ?? 0;
    if (fence !== null) { if (run >= fence && /^`+$/.test(line)) fence = null; return false; }
    if (run) { fence = run; return false; }
    return true;
  });

  // Assert
  assert.equal(fence, null, 'every fence closes');
  assert.deepEqual(structure.filter((line) => /^#{1,6} /.test(line)), [
    '# HTML mock revision feedback',
    '## Snapshot index', '## Requested revision', '## Overall notes', '## What was checked, and what was not',
    '## Snapshot S1: ## Overall notes', '### S1-1. box', '### S1-2. arrow',
    '## Snapshot S2: 第二 "B"', '### S2-1. comment',
  ]);
  assert.deepEqual(structure.filter((line) => line.startsWith('- ')), [
    `- S1: "## Overall notes"; snapshot-01.png; ${snapshots[0].imageRevision}`,
    `- S2: "第二 \\"B\\""; snapshot-02.png; ${snapshots[1].imageRevision}`,
  ]);
  assert.equal(report.split(hostile).length - 1, 3, 'requested text, notes, and the comment each appear once, untrimmed');
  assert.match(report, /This feedback is not approval/);
  assert.ok(report.includes('Recorded actions: 5 (clicks 2, edits 2, keys 1).'), 'a drag counts as a click');
  assert.ok(report.includes(`Action trace revision: ${hash(JSON.stringify(state.snapshots[0].trace))}.`));
  assert.equal(report.includes(secret), false, 'an action value is never printed');
  const second = report.slice(report.indexOf('## Snapshot S2:'));
  assert.match(second, /Geometry: at \(80, 140\)\.[\s\S]*Original annotation geometry: at \(80, 180\)\./, 'nested scrolling projects the mark');
  assert.match(second, /Suggested replacement text:\n```text\nShorter\n```/);
  assert.doesNotMatch(second, /Unanchored drawing/);
  assert.equal(report.slice(0, report.indexOf('## Snapshot S2:')).match(/Unanchored drawing: only viewport\/revision binding/g)?.length, 2,
    'marks without a target say so');
});

test('100 history normalizes one, two, and eight screens and serves each image only by verified position', async (t) => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-snapshots-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const adapter = createReview({ root });
  t.after(() => adapter.dispose());
  const small = (width) => ({ ...screen().view, viewport: view({ width, height: 160 }).viewport });
  for (const [number, count] of [['711', 1], ['712', 2], ['718', 8]]) {
    const feature = createFeature(root, String(number), `snapshots-${count}`);
    const state = draft({ snapshots: Array.from({ length: Number(count) }, (_, index) => screen({
      label: 'Same name', view: small(240 + index),
      trace: Array.from({ length: index }, () => ({ kind: 'click', target: TARGET, x: 0, y: 0 })),
      annotations: Array.from({ length: index + 1 }, () => annotation({ x1: 40, y1: 40, x2: 90, y2: 90 })),
    })) });
    const sealed = sealedSnapshots(root, feature, { state });
    const before = snapshot(root);

    // Act
    const list = history(adapter, feature.scope);
    const detail = history(adapter, feature.scope, { submissionId: sealed.submissionId });

    // Assert
    const expected = sealed.provenance.snapshots.map(({ id, label, filename, imageRevision, width, height, traceSummary, traceRevision }, index) => (
      { id, label, filename, marks: index + 1, imageRevision, width, height, traceSummary, traceRevision }));
    assert.equal(expected.length, count);
    assert.deepEqual(detail.snapshots, expected);
    assert.deepEqual([detail.report, detail.provenance, detail.provenanceRevision], [sealed.report, sealed.provenance, sealed.provenanceRevision]);
    // However many screens there are, the report explains its checks once, and every screen says where.
    const times = (text) => detail.report.split(text).length - 1;
    assert.deepEqual([times('\n## What was checked, and what was not\n'), times('\nNot compared: '), times('\nVerified alignment, as explained under "What was checked, and what was not":\n')], [1, 1, count]);
    assert.deepEqual([list.items.length, list.items[0].snapshots, list.coverage.state], [1, expected, 'current']);
    assert.doesNotMatch(JSON.stringify({ list, detail }), /base64|requestHandle|toolCallId|sessionId/);
    for (const [index, image] of sealed.images.entries()) {
      assert.deepEqual(historyImage(adapter, feature.scope, { submissionId: sealed.submissionId, snapshotId: `S${index + 1}`,
        provenanceRevision: sealed.provenanceRevision }), image, `S${index + 1} returns its own bytes`);
    }
    assert.throws(() => historyImage(adapter, feature.scope, { submissionId: sealed.submissionId, snapshotId: `S${Number(count) + 1}`,
      provenanceRevision: sealed.provenanceRevision }), (error) => isReviewError(error, 'review_invalid_input'), 'a position this seal never had');
    assert.deepEqual(snapshot(root), before, 'reading history writes nothing');
  }
});

test('100 history images stay bound to one owner, one unchanged seal, and regular files', async (t) => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-image-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const feature = createFeature(root, '721', 'image'), other = createFeature(root, '722', 'other-image');
  const sealed = sealedSnapshots(root, feature), legacy = sealedHistory(root, feature, { version: 2, revisionText: null });
  const adapter = createReview({ root });
  t.after(() => adapter.dispose());
  const second = { submissionId: sealed.submissionId, snapshotId: 'S2', provenanceRevision: sealed.provenanceRevision };
  const file = path.join(root, ...`${sealed.directory}/snapshot-02.png`.split('/'));
  assert.deepEqual(historyImage(adapter, feature.scope, second), sealed.images[1]);
  assert.deepEqual(historyImage(adapter, feature.scope, { submissionId: legacy.submissionId, snapshotId: 'S1',
    provenanceRevision: hash(jsonBytes(legacy.provenance)) }), legacy.image, 'an earlier review serves its one image as S1');

  // Act + Assert
  for (const [name, scope, selected, code] of [
    ['another owner', other.scope, second, 'review_unsafe_path'],
    ['a mismatched owner pair', { ...feature.scope, ideaPath: other.ideaPath }, second, 'review_source_changed'],
    ['a seal the caller did not see', feature.scope, { ...second, provenanceRevision: hash('older seal') }, 'review_evidence_invalid'],
    ['a submission path', feature.scope, { ...second, submissionId: `../${sealed.submissionId}` }, 'review_invalid_input'],
  ]) {
    assert.throws(() => historyImage(adapter, scope, selected), (error) => isReviewError(error, code), name);
  }
  fs.renameSync(file, `${file}.moved`);
  if (process.platform !== 'win32') {
    fs.symlinkSync(`${file}.moved`, file);
    assert.throws(() => historyImage(adapter, feature.scope, second), (error) => isReviewError(error, 'review_unsafe_path'), 'a link to the right bytes');
    fs.rmSync(file);
    fs.linkSync(`${file}.moved`, file);
    assert.throws(() => historyImage(adapter, feature.scope, second), (error) => isReviewError(error, 'review_unsafe_path'), 'a second name for the right bytes');
    fs.rmSync(file);
  }
  assert.throws(() => historyImage(adapter, feature.scope, second), (error) => isReviewError(error, 'review_unsafe_path'), 'a missing image');
  assert.deepEqual(historyImage(adapter, feature.scope, { ...second, snapshotId: 'S1' }), sealed.images[0], 'its neighbor still verifies on its own');
});

test('100 history refuses a version 3 bundle when any one member, even the last image, no longer matches', async (t) => {
  // Arrange
  const original = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-v3-tamper-'));
  t.after(() => fs.rmSync(original, { recursive: true, force: true }));
  const feature = createFeature(original, '731', 'v3-tamper');
  const small = (width) => ({ ...screen().view, viewport: view({ width, height: 160 }).viewport });
  const element = { selector: '#field', selectorMatches: 1, tag: 'input', text: '', rect: { x: 30, y: 30, width: 90, height: 30 }, styles: {} };
  const sealed = sealedSnapshots(original, feature, { state: draft({ notes: 'Shared.', snapshots: Array.from({ length: 8 }, (_, index) => (
    screen({ label: `Screen ${index}`, view: { ...small(240), scrolls: [{ selector: '#list', scrollLeft: 0, scrollTop: 40 }] }, annotations: [annotation({ x1: 40, y1: 40, x2: 90, y2: 90, element })] }))) }) });
  const at = (root, name) => path.join(root, ...`${sealed.directory}/${name}`.split('/'));
  const edit = (name, change) => (root) => {
    const value = JSON.parse(fs.readFileSync(at(root, name), 'utf8'));
    change(value);
    fs.writeFileSync(at(root, name), jsonBytes(value));
  };
  const respell = (change) => (root) => {
    const text = fs.readFileSync(at(root, 'provenance.json'), 'utf8'), changed = change(text);
    assert.deepEqual([changed === text, JSON.parse(changed)], [false, JSON.parse(text)], 'the seal is spelled another way and says the same');
    fs.writeFileSync(at(root, 'provenance.json'), changed);
  };
  const swap = (entries) => { [entries[0], entries[1]] = [entries[1], entries[0]]; };
  /** @type {Array<[string, (root:string)=>void, string?]>} */
  const cases = [
    ['one byte of the last image', (root) => { const bytes = Buffer.from(sealed.images[7]); bytes[bytes.length >> 1] ^= 1; fs.writeFileSync(at(root, 'snapshot-08.png'), bytes); }],
    ['another valid image of the same size', (root) => fs.writeFileSync(at(root, 'snapshot-08.png'), png(240, 160, 99))],
    ['two images exchanged', (root) => { fs.writeFileSync(at(root, 'snapshot-01.png'), sealed.images[1]); fs.writeFileSync(at(root, 'snapshot-02.png'), sealed.images[0]); }],
    ['the last image missing', (root) => fs.rmSync(at(root, 'snapshot-08.png')), 'review_unsafe_path'],
    ['an image over its byte limit', (root) => fs.truncateSync(at(root, 'snapshot-08.png'), REVIEW_LIMITS.pngBytes + 1), 'review_unsafe_path'],
    ['report text', (root) => fs.appendFileSync(at(root, 'report.md'), '\nApproved.\n')],
    ['a saved label', edit('working.json', (value) => { value.state.snapshots[7].label = 'Renamed'; })],
    ['a sealed label', edit('provenance.json', (value) => { value.snapshots[7].label = 'Renamed'; })],
    ['a trace summary', edit('provenance.json', (value) => { value.snapshots[7].traceSummary.steps = 1; })],
    ['a trace digest', edit('provenance.json', (value) => { value.snapshots[7].traceRevision = hash('other trace'); })],
    ['the reached state', edit('provenance.json', (value) => { value.snapshots[7].capture.stateRevision = hash('other state'); })],
    ['a sealed scroll position', edit('provenance.json', (value) => { value.snapshots[7].scrolls[0].scrollTop += 1; })],
    ['a saved scroll position', edit('working.json', (value) => { value.state.snapshots[7].view.scrolls[0].scrollTop += 1; })],
    ['a second scroll list', edit('provenance.json', (value) => { value.snapshots[7].capture.scrolls = value.snapshots[7].scrolls; })],
    ['other words for the general limit', edit('provenance.json', (value) => { value.snapshots[7].capture.warnings = ['Everything matched.']; })],
    ['the measured page', edit('provenance.json', (value) => { value.snapshots[7].capture.viewport.documentHeight += 1; })],
    ['the captured window', edit('provenance.json', (value) => { value.snapshots[7].capture.viewport.width += 1; })],
    ['the measured box of a target', edit('provenance.json', (value) => { value.snapshots[7].capture.selectors[0].rect.x += 1; })],
    ['a missing box', edit('provenance.json', (value) => { delete value.snapshots[7].capture.selectors[0].rect; })],
    ['the revision of a target', edit('provenance.json', (value) => { value.snapshots[7].capture.selectors[0].elementRevision = hash('other target'); })],
    ['a filename that leaves the bundle', edit('provenance.json', (value) => { value.snapshots[7].filename = '../snapshot-08.png'; })],
    ['a dropped screen', edit('provenance.json', (value) => { value.snapshots.pop(); })],
    ['a repeated screen', edit('provenance.json', (value) => { value.snapshots.push(value.snapshots[7]); })],
    ['two screens reordered', edit('provenance.json', (value) => { swap(value.snapshots); })],
    ['an unknown seal field', edit('provenance.json', (value) => { value.approved = true; })],
    ['an unknown capture field', edit('provenance.json', (value) => { value.snapshots[7].capture.native = true; })],
    ['a version from the future', edit('provenance.json', (value) => { value.version = 4; })],
    ['a changed space in the seal', respell((text) => text.replace('\n  "scope"', '\n\t "scope"'))],
    ['a seal without its final newline', respell((text) => text.slice(0, -1))],
    ['a repeated key in the seal', respell((text) => text.replace('"version": 3,', '"version": 2,\n  "version": 3,'))],
    ['a new seal over an old working file', (root) => fs.writeFileSync(at(root, 'working.json'), jsonBytes({ ...sealed.working, version: 1, state: savedState() }))],
  ];
  for (const [name, tamper, code = 'review_evidence_invalid'] of cases) {
    await t.test(name, () => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-v3-copy-'));
      fs.cpSync(original, root, { recursive: true });
      const adapter = createReview({ root });
      try {
        assert.equal(history(adapter, feature.scope, { submissionId: sealed.submissionId }).snapshots.length, 8, 'the copy starts valid');
        tamper(root);
        const before = snapshot(root);

        // Act + Assert
        assert.throws(() => history(adapter, feature.scope, { submissionId: sealed.submissionId }), (error) => isReviewError(error, code));
        const list = history(adapter, feature.scope);
        assert.deepEqual([list.items, list.coverage.state], [[], 'partial'], 'the list names no partial record');
        assert.deepEqual(snapshot(root), before, 'nothing is repaired');
      } finally {
        adapter.dispose();
        fs.rmSync(root, { recursive: true, force: true });
      }
    });
  }
});

test('100 a version 3 seal records what its capture measured, within the same limits at every read', (t) => {
  // Arrange: everything agrees with everything else, so only a limit can refuse.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-measured-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const feature = createFeature(root, '747', 'measured'), adapter = createReview({ root });
  t.after(() => adapter.dispose());
  const state = draft({ snapshots: [screen({ view: { ...screen().view, viewport: view({ width: 240, height: 200 }).viewport, scrolls: [{ selector: '#list', scrollLeft: 0, scrollTop: 40 }] },
    annotations: [annotation({ x1: 60, y1: 100, x2: 90, y2: 120, scrollBasis: [{ selector: '#list', scrollLeft: 0, scrollTop: 0 }],
      element: { selector: '#due', selectorMatches: 1, tag: 'p', text: 'Read Dec 6 at 9:09 PM', rect: { x: 50, y: 90, width: 100, height: 3 }, styles: {} } })] })] });
  const reads = (measured) => {
    const { submissionId } = sealedSnapshots(root, feature, { state, measured: () => ({ text: 'Read Dec 6, 9:09 PM', ...measured }) });
    try { return history(adapter, feature.scope, { submissionId }).snapshots.length === 1; }
    catch (error) { assert.ok(isReviewError(error, 'review_evidence_invalid'), String(error)); return false; }
  };

  // Act + Assert: scrolling has moved the target from 90 to 50 px, and a seal binds one spelling of a date.
  assert.deepEqual([{}, { text: 'Read Dec 6 at 9:09 PM' }, { text: 'Read Dec 6, 9:10 PM' }].map(reads), [true, false, false], 'text');
  for (const [name, inside, outside] of /** @type {Array<[string, Record<string,number>, Record<string,number>]>} */ ([
    ['left', { x: 60 }, { x: 60.01 }], ['top', { y: 40 }, { y: 39.99 }], ['height', { height: 13 }, { height: 13.01 }],
    ['width', { width: 115 }, { width: 115.01 }], ['some height', { height: 0.01 }, { height: 0 }],
  ])) assert.deepEqual([reads({ box: inside }), reads({ box: outside })], [true, false], name);
  for (const key of ['documentWidth', 'documentHeight']) {
    assert.deepEqual([1, 1_000_000, 0, 1_000_001, 1.5].map((size) => reads({ page: { [key]: size } })), [true, true, false, false, false], key);
  }
  for (const key of ['width', 'height', 'deviceScale', 'scrollX', 'scrollY']) assert.equal(reads({ page: { [key]: 1.5 } }), false, `another ${key} is another view`);
  for (const version of /** @type {Array<1|2>} */ ([1, 2])) {
    const { submissionId } = sealedHistory(root, feature, { version, capture: { viewport: { ...view({ width: 320, height: 240 }).viewport, documentHeight: 1230 } } });
    assert.throws(() => history(adapter, feature.scope, { submissionId }), (error) => isReviewError(error, 'review_evidence_invalid'), `version ${version} was sealed with one page size`);
  }
});

test('100 the history list checks a version 3 image by its digest and header, and opening one decodes it', (t) => {
  // Arrange: a PNG whose header is right and whose pixels are not there.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-listed-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const adapter = createReview({ root });
  t.after(() => adapter.dispose());
  const broken = (width, height) => Buffer.concat([png(width, height).subarray(0, 33), pngChunk('IDAT', Buffer.from('not compressed')), pngChunk('IEND', Buffer.alloc(0))]);
  const listed = (feature) => { const { items, coverage } = history(adapter, feature.scope); return [items.length, coverage.state]; };
  const invalid = (error) => isReviewError(error, 'review_evidence_invalid');

  // Act + Assert
  const feature = createFeature(root, '748', 'listed');
  const sealed = sealedSnapshots(root, feature, { image: (index, width, height) => (index ? broken(width, height) : png(width, height)) });
  const image = (snapshotId) => historyImage(adapter, feature.scope, { submissionId: sealed.submissionId, snapshotId, provenanceRevision: sealed.provenanceRevision });
  assert.deepEqual(listed(feature), [1, 'current'], 'the file is still the sealed one, whatever it holds');
  assert.throws(() => history(adapter, feature.scope, { submissionId: sealed.submissionId }), invalid, 'opening the review');
  assert.throws(() => image('S2'), invalid, 'opening that image');
  assert.deepEqual(image('S1'), sealed.images[0]);
  const other = createFeature(root, '749', 'other-size');
  sealedSnapshots(root, other, { image: (_index, width, height) => broken(width + 1, height) });
  assert.deepEqual(listed(other), [0, 'partial'], 'a header of another size');
  for (const version of /** @type {Array<1|2>} */ ([1, 2])) {
    const earlier = createFeature(root, `75${version}`, `listed-${version}`), legacy = sealedHistory(root, earlier, { version }), bytes = broken(320, 240);
    assert.deepEqual(listed(earlier), [1, 'current']);
    write(root, `${legacy.directory}/annotated.png`, bytes);
    write(root, `${legacy.directory}/provenance.json`, jsonBytes({ ...legacy.provenance, imageRevision: hash(bytes) }));
    assert.deepEqual(listed(earlier), [0, 'partial'], `version ${version} is still decoded in the list`);
  }
});

test('100 the version 2 reviews sealed in this repository still read byte for byte', (t) => {
  // Arrange: copies under the same owners, so nothing here can touch the evidence itself.
  const repository = fileURLToPath(new URL('../../../', import.meta.url)), root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-real-seals-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const adapter = createReview({ root });
  t.after(() => adapter.dispose());
  for (const [number, slug, submissionId] of [
    ['057', 'dude-canvas-needs-you', 'a27ee19b-8f9f-44f4-92fd-4cfd60ef6042'], ['062', 'dude-canvas-workspace-integration', 'bf29c0fa-0420-4fdf-9e8f-8fd459ffa03e'],
  ]) {
    const feature = createFeature(root, number, slug), bundle = `${feature.directory}/reviews/${submissionId}`;
    fs.cpSync(path.join(repository, ...bundle.split('/')), path.join(root, ...bundle.split('/')), { recursive: true });
    const before = snapshot(root), seal = read(root, `${bundle}/provenance.json`);

    // Act
    const list = history(adapter, feature.scope), detail = history(adapter, feature.scope, { submissionId });

    // Assert
    assert.deepEqual([list.items.length, list.coverage.state, detail.provenance.version], [1, 'current', 2], slug);
    assert.deepEqual([detail.report, detail.provenance], [read(root, `${bundle}/report.md`).toString('utf8'), JSON.parse(seal.toString('utf8'))], slug);
    assert.deepEqual(historyImage(adapter, feature.scope, { submissionId, snapshotId: 'S1', provenanceRevision: hash(seal) }), read(root, `${bundle}/annotated.png`), slug);
    assert.deepEqual(snapshot(root), before, `${slug}: reading writes nothing`);
  }
});

test('100 the history scan counts every image first: one maximum bundle fits, and the next is reported as partial', async (t) => {
  // Arrange: incompressible pixels make each image just under its 2 MiB share.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-budget-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const feature = createFeature(root, '741', 'budget');
  const adapter = createReview({ root });
  t.after(() => adapter.dispose());
  const noise = (width, height) => {
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4);
    header[8] = 8; header[9] = 6;
    const rows = Buffer.alloc(height * (width * 4 + 1));
    for (let y = 0; y < height; y += 1) randomFillSync(rows, y * (width * 4 + 1) + 1, width * 4);
    return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), pngChunk('IHDR', header), pngChunk('IDAT', deflateSync(rows, { level: 1 })), pngChunk('IEND', Buffer.alloc(0))]);
  };
  const state = () => draft({ snapshots: Array.from({ length: 8 }, () => screen({ view: { ...screen().view, viewport: view({ width: 723, height: 724 }).viewport } })) });
  const largest = sealedSnapshots(root, feature, { state: state(), image: (_index, width, height) => noise(width, height), submissionId: '11111111-1111-4111-8111-111111111111' });
  const total = largest.images.reduce((sum, image) => sum + image.length, 0);
  assert.ok(total <= REVIEW_LIMITS.pngTotalBytes && total > REVIEW_LIMITS.pngTotalBytes - 64 * 1024, `a near-maximum submission: ${total} bytes`);

  // Act + Assert
  const one = history(adapter, feature.scope);
  assert.deepEqual([one.items.length, one.coverage.state], [1, 'current']);
  const second = sealedSnapshots(root, feature, { state: state(), image: (_index, width, height) => noise(width, height), submissionId: '22222222-2222-4222-8222-222222222222' });
  const { result: two, opened } = imagesOpened(() => history(adapter, feature.scope));
  assert.deepEqual([two.items.map(({ submissionId }) => submissionId), two.coverage.state], [[largest.submissionId], 'partial']);
  assert.deepEqual(opened, Array.from({ length: 8 }, (_, index) => `${largest.submissionId}/snapshot-0${index + 1}.png`), 'no image of the second bundle is opened');
  assert.equal(history(adapter, feature.scope, { submissionId: second.submissionId }).snapshots.length, 8, 'the skipped record still opens on its own');
});

test('100 a version 3 record may hold 16 MiB of images, and one byte more is refused before any of them is opened', (t) => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-total-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const feature = createFeature(root, '742', 'total'), adapter = createReview({ root }), MiB = 1024 * 1024;
  t.after(() => adapter.dispose());
  const sealed = (...sizes) => sealedSnapshots(root, feature, { state: draft({ snapshots: sizes.map(() => screen({
    view: { ...screen().view, viewport: view({ width: 240, height: 200 }).viewport } })) }), image: (index, width, height) => paddedPng(width, height, sizes[index]) });
  const full = sealed(8 * MiB, 8 * MiB), over = sealed(8 * MiB, 4 * MiB, 4 * MiB + 1);

  // Act + Assert
  assert.deepEqual(history(adapter, feature.scope, { submissionId: full.submissionId }).snapshots.map(({ id }) => id), ['S1', 'S2']);
  for (const [name, read] of /** @type {Array<[string, ()=>unknown]>} */ ([
    ['the record', () => history(adapter, feature.scope, { submissionId: over.submissionId })],
    ['one of its images', () => historyImage(adapter, feature.scope, { submissionId: over.submissionId, snapshotId: 'S3', provenanceRevision: over.provenanceRevision })],
  ])) {
    const { opened } = imagesOpened(() => assert.throws(read, (error) => isReviewError(error, 'review_evidence_invalid'), name));
    assert.deepEqual(opened, [], `${name}: no image is opened`);
  }
});

test('100 only a version 3 seal has to keep its exact spelling', (t) => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-spelling-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const feature = createFeature(root, '743', 'spelling'), adapter = createReview({ root });
  t.after(() => adapter.dispose());

  // Act + Assert
  for (const version of /** @type {Array<1|2>} */ ([1, 2])) {
    const legacy = sealedHistory(root, feature, { version });
    write(root, `${legacy.directory}/provenance.json`, JSON.stringify(legacy.provenance));
    assert.deepEqual(history(adapter, feature.scope, { submissionId: legacy.submissionId }).provenance, legacy.provenance, `version ${version} keeps its own rules`);
  }
});

test('100 a hurried replay is disclosed in the limits of its own screen, in one exact sentence', (t) => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-hurried-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const feature = createFeature(root, '744', 'hurried'), adapter = createReview({ root });
  t.after(() => adapter.dispose());
  const usual = CAPTURE_WARNING;
  const hurried = 'Part of this long recording was repeated with animations and transitions 20 times faster than normal, so a script that measured the page during one of them may have left an unmarked element at another size or position.';
  const read = (/** @type {string[]} */ ...second) => {
    const sealed = sealedSnapshots(root, feature, { warnings: (index) => (index ? second : [usual]) });
    return history(adapter, feature.scope, { submissionId: sealed.submissionId });
  };

  // Act
  const { report, provenance } = read(usual, hurried);

  // Assert
  const [first, second] = report.split('## Snapshot S2:');
  assert.equal(first.includes(hurried), false, 'the other screen was not hurried');
  assert.deepEqual([second.includes(`\n${hurried}\n`), report.split(usual).length - 1], [true, 1], 'and the general limit is explained once, for both');
  assert.deepEqual(provenance.snapshots.map(({ capture }) => capture.warnings), [[usual], [usual, hurried]]);
  for (const [name, warnings] of Object.entries({ 'another second sentence': [usual, 'Everything matched.'], 'a third sentence': [usual, hurried, hurried], 'no sentence': [] })) {
    assert.throws(() => read(...warnings), (error) => isReviewError(error, 'review_evidence_invalid'), name);
  }
  const legacy = sealedHistory(root, feature, { version: 2, capture: { warnings: [usual, hurried] } });
  assert.throws(() => history(adapter, feature.scope, { submissionId: legacy.submissionId }), (error) => isReviewError(error, 'review_evidence_invalid'), 'version 2 never recorded it');
});

test('100 the version 3 report keeps its exact bytes, shows both measurements, and says what was compared and what was not', () => {
  // Arrange: every value is fixed, and no compressed image enters it, because compressors differ.
  const id = (digit) => `${digit.repeat(8)}-${digit.repeat(4)}-4${digit.repeat(3)}-8${digit.repeat(3)}-${digit.repeat(12)}`;
  const element = { selector: '#field', selectorMatches: 1, tag: 'input', text: '', rect: { x: 60, y: 160, width: 90, height: 30 }, styles: { color: 'rgb(0, 0, 0)' } };
  const state = draft({ notes: 'Shared.', snapshots: [
    screen({ id: id('1'), trace: [{ kind: 'click', target: TARGET, x: 0.5, y: 0.5 }, { kind: 'change', target: TARGET, value: 'typed' }, { kind: 'key', target: TARGET, key: 'Tab', shift: false }],
      view: { ...screen().view, scrolls: [{ selector: '#list', scrollLeft: 0, scrollTop: 40 }, { selector: '#menu', scrollLeft: 0, scrollTop: 0 }, { selector: '#table', scrollLeft: 12, scrollTop: 0 }] }, annotations: [
        annotation({ id: id('2'), tool: 'comment', x1: 80, y1: 180, x2: 80, y2: 180, comment: 'Shorter', replacement: 'Name', styleNote: 'Bold', element, scrollBasis: [{ selector: '#list', scrollLeft: 0, scrollTop: 0 }] }),
        annotation({ id: id('3'), tool: 'arrow' })] }),
    screen({ id: id('4'), label: '第二', view: { ...screen().view, scrolls: ['#list', '#menu'].map((selector) => ({ selector, scrollLeft: 0, scrollTop: 0 })) },
      annotations: [annotation({ id: id('5') }), annotation({ id: id('7'), comment: 'Fine', element })] }),
  ] });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-pinned-'));
  let report;
  try {
    // Act
    ({ report } = sealedSnapshots(root, createFeature(root, '745', 'pinned'), { state, submissionId: id('6'), image: (index) => Buffer.from(`image ${index}`),
      measured: (index) => (index ? {} : { page: { documentHeight: 1230 }, box: { x: 58, width: 100 } }) }));
  } finally { fs.rmSync(root, { recursive: true, force: true }); }

  // Assert
  const [shared, first, second] = report.split('## Snapshot S');
  for (const part of ['disabled), picture sources, and SVG shapes', 'eight significant digits, and as zero when closer to zero than 0.000000001', 'at most 10 CSS pixels or 15% of the reviewed width', 'For a mark with a target, its exact point (the pin, the arrowhead, or the center of any other shape) hits the target',
    'glyph shapes, colors and other styling, dash patterns in drawings, the full page size', 'canvas drawings', "an option's label", '`<input type="image">`', 'inside web components', 'styles add',
    'only after "#" in a picture\'s address', 'inside an invisible wrapper', 'another word in the same text element', "a container's own text within 4 CSS pixels", 'ignores the pointer', 'another part of the same drawing']) {
    assert.deepEqual([shared, first, second].map((text) => text.split(part).length - 1), [1, 0, 0], `stated once, before the first screen: ${part}`);
  }
  // Only the containers that somebody scrolled are printed. The others are counted, however many there are.
  assert.deepEqual([first, second].map((text) => text.split('Recorded actions:')[0].split('\n').filter((line) => /nested scroll containers|"selector"/i.test(line))), [
    ['Viewed nested scroll containers:', '    "selector": "#list",', '    "selector": "#table",', 'Nested scroll containers at their start (0, 0), listed in provenance.json: 1.'],
    ['Nested scroll containers at their start (0, 0), listed in provenance.json: 2.']]);
  // Scrolling moved this target from 160 to 120 px. A second measurement is printed only where it differs.
  assert.ok(first.includes('\nFull page in the app: 800 x 1200 CSS pixels; in the capture: 800 x 1230.\n'));
  assert.ok(first.includes('\nTarget bounds in the app: 90 x 30 at (60, 120); in the capture: 100 x 30 at (58, 120).\n'));
  assert.deepEqual([second.includes('\nTarget bounds: 90 x 30 at (60, 160).\n'), second.includes('in the capture:')], [true, false]);
  const styles = 'Host-review computed styles (observations, not cross-renderer proof):\n```text\n{\n  "color": "rgb(0, 0, 0)"\n}\n```\n';
  assert.deepEqual([first.split(styles).length - 1, second.includes('"color"')], [1, false], 'only the mark that suggests another style shows today\'s');
  assert.equal(hash(report), 'sha256:b3e6d26701f1a509ceeb54ac756d7d9f5932c58e4f8cdc4b350b63d2518d866b', 'a changed report byte changes every version 3 record that history can still verify');
});

test('100 only a version 3 report leaves out the scroll containers at their start, and its seal lists them once', (t) => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-containers-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const feature = createFeature(root, '753', 'containers'), adapter = createReview({ root });
  t.after(() => adapter.dispose());
  const scrolls = [{ selector: '#list', scrollLeft: 0, scrollTop: 40 }, { selector: '#menu', scrollLeft: 0, scrollTop: 0 }];
  const small = view({ width: 320, height: 240 }), marks = [annotation({ x1: 40, y1: 40, x2: 120, y2: 90 })];
  const whole = `Viewed nested scroll containers:\n\`\`\`text\n${JSON.stringify(scrolls, null, 2)}\n\`\`\`\n`;
  const opened = ({ submissionId }) => history(adapter, feature.scope, { submissionId });

  // Act + Assert
  for (const version of /** @type {Array<1|2>} */ ([1, 2])) {
    const { report, provenance } = opened(sealedHistory(root, feature, { version, state: savedState({ view: { ...small, scrolls }, annotations: marks }) }));
    assert.deepEqual([report.includes(whole), provenance.capture.scrolls], [true, scrolls], `version ${version} stays as it was sealed`);
  }
  const { report, provenance: { snapshots: [sealed] } } = opened(sealedSnapshots(root, feature, { state: draft({ snapshots: [screen({ view: { ...screen().view, viewport: small.viewport, scrolls }, annotations: marks })] }) }));
  assert.deepEqual([report.includes(whole), sealed.scrolls, Object.hasOwn(sealed.capture, 'scrolls')], [false, scrolls, false]);
});

test('100 one image may have 8 MiB in 4,096 chunks, and one more byte or chunk is refused', () => {
  // Arrange: a browser that writes 4 KiB chunks needs more than 1,024 of them for an image over 4 MiB.
  const MiB = 1024 * 1024, image = png(8, 8), end = image.length - 12;
  const chunked = (/** @type {number} */ count) => Buffer.concat([image.subarray(0, end), ...Array.from({ length: count - 3 }, () => pngChunk('IDAT', Buffer.alloc(0))), image.subarray(end)]);

  // Act + Assert
  assert.doesNotThrow(() => assertImageSize(paddedPng(8, 8, 8 * MiB)));
  assert.throws(() => assertImageSize(paddedPng(8, 8, 8 * MiB + 1)), (error) => {
    assert.ok(isReviewError(error, 'review_document_too_large'));
    assert.equal(/** @type {Error} */ (error).message, 'Its image would exceed the limit of 8 MiB. Retake the screen in a smaller window, or remove it.');
    return true;
  });
  assert.deepEqual(decodePng(chunked(4096)).pixels, decodePng(image).pixels);
  assert.throws(() => decodePng(chunked(4097)), (error) => isReviewError(error, 'review_evidence_invalid'));
});

test('100 a report over 64 KiB or a mark outside its window is refused before any capture, naming what to change', { timeout: 30_000 }, async (t) => {
  // Arrange: without a browser, only a report that fits gets as far as asking for one.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-review-report-limit-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const { accessSync } = fs;
  fs.accessSync = () => { throw Object.assign(new Error('no browser here'), { code: 'EACCES' }); };
  t.after(() => { fs.accessSync = accessSync; });
  const feature = createFeature(root, '746', 'report-limit'), adapter = createReview({ root });
  t.after(() => adapter.dispose());
  const input = adapterInput(root, requestFor(feature)), file = `${feature.directory}/reviews/${input.submissionId}/working.json`;
  let { workingRevision } = await adapter.openReview(input);
  const revisionText = 'Make it fit.', first = screen({ annotations: Array.from({ length: 9 }, () => annotation({ comment: 'c' })) }), second = screen();
  const sized = (extra) => draft({ snapshots: [{ ...first, annotations: first.annotations.map((mark, index) => (
    { ...mark, comment: 'c'.repeat(1 + Math.min(8191, Math.max(0, extra - index * 8191))) })) }, second] });
  const spare = REVIEW_LIMITS.reportBytes - Buffer.byteLength(buildSnapshotReport({ ...JSON.parse(read(root, file).toString('utf8')), state: sized(0) }, pendingSnapshots(sized(0), ''), revisionText));

  const outside = [annotation({ x1: 700, x2: 799 }), annotation({ x1: 700, x2: 799 })], late = draft({ snapshots: [screen({ annotations: [] }), first, screen({ label: 'Late', annotations: [annotation(), ...outside] })] });

  // Some mocks have this many scroll containers, and nobody scrolled one. They take no room in the report.
  const containers = Array.from({ length: 150 }, (_, index) => ({ selector: `#container-${index}`, scrollLeft: 0, scrollTop: 0 }));
  const crowded = draft({ snapshots: Array.from({ length: 8 }, () => screen({ view: { ...screen().view, scrolls: containers } })) });

  // Act + Assert: a limit of the whole review or a missing browser belongs to no screen. Of two marks outside, the first one is named.
  for (const [working, code, message, detail] of /** @type {Array<[any, string, RegExp, any]>} */ ([
    [sized(spare + 1), 'review_document_too_large', /^The report would exceed the limit of 64 KiB\. Shorten comments or remove marks\.$/, undefined],
    [sized(spare), 'review_browser_missing', /^No supported Chromium-family executable/, undefined],
    [crowded, 'review_browser_missing', /^No supported Chromium-family executable/, undefined],
    [late, 'review_outside_viewport', /^Screen 3 \(Late\): Keep all annotations inside/, { annotationId: outside[0].id, snapshotId: late.snapshots[2].id }],
  ])) {
    ({ workingRevision } = await adapter.saveReview({ ...input, workingRevision, working }));
    const before = read(root, file);
    await assert.rejects(adapter.sealReview({ ...input, workingRevision, revisionText }), (error) => {
      assert.ok(isReviewError(error, code), String(error));
      assert.match(/** @type {Error} */ (error).message, message);
      assert.deepEqual(/** @type {ReviewError} */ (error).detail, detail);
      return true;
    });
    assert.deepEqual([read(root, file), fs.readdirSync(path.join(root, ...path.posix.dirname(file).split('/')))], [before, ['working.json']], 'the draft is all there is, unchanged');
  }
});
