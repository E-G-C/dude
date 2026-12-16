// @ts-check
/**
 * Pure Node unit tests for the standalone raster attachment annotation engine
 * (`src/extensions/dude/ui/review/image-editor.mjs`).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { BOX_TOOLS, TOOLS } from './ui/review/geometry.mjs';
import * as panelModule from './ui/review/panel.mjs';
import {
  EXPORT_FORMATS,
  HISTORY_LIMIT,
  IMAGE_SHORTCUTS,
  IMAGE_TOOLS,
  LEGEND_STYLE,
  MAX_ANNOTATIONS,
  MAX_COMMENT_BYTES,
  MAX_EXPORT_BYTES,
  REDACT_FILL,
  centerGeometryForTool,
  classifyImageTarget,
  createImageEditorStore,
  encodeWithFallback,
  hitTestImageAnnotation,
  imageClip,
  isBoxTool,
  isDrawingTool,
  layoutCommentLegend,
  mountImageEditor,
  numberedAnnotations,
  paintOrderAnnotations,
  redactPixelBounds,
  rememberCaret,
  resolveEscapeStep,
  restoreCaret,
} from './ui/review/image-editor.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const IMAGE_EDITOR_SOURCE = fs.readFileSync(
  path.join(HERE, 'ui', 'review', 'image-editor.mjs'),
  'utf8',
);

/** Deterministic sequential ID factory for store tests. */
function makeIds() {
  let n = 0;
  return () => `ann-${++n}`;
}

test('IMAGE_TOOLS, shortcuts, constants, and panel caret re-exports match contracts/api.md', () => {
  assert.deepEqual(IMAGE_TOOLS, [
    'select',
    'redact',
    'comment',
    'box',
    'circle',
    'arrow',
    'line',
    'highlight',
  ]);
  assert.equal(Object.isFrozen(IMAGE_TOOLS), true);
  assert.deepEqual(IMAGE_SHORTCUTS, {
    KeyV: 'select',
    KeyR: 'redact',
    KeyC: 'comment',
    KeyB: 'box',
    KeyO: 'circle',
    KeyA: 'arrow',
    KeyL: 'line',
    KeyH: 'highlight',
  });
  assert.equal(REDACT_FILL, '#14161a');
  assert.equal(MAX_EXPORT_BYTES, 4_194_304);
  assert.equal(HISTORY_LIMIT, 60);
  assert.equal(LEGEND_STYLE.background, '#ffffff');
  assert.equal(LEGEND_STYLE.border, '#d1d1d1');
  assert.equal(LEGEND_STYLE.foreground, '#14161a');
  assert.deepEqual(EXPORT_FORMATS, [
    { mime: 'image/png', quality: undefined },
    { mime: 'image/webp', quality: 0.92 },
    { mime: 'image/jpeg', quality: 0.92 },
  ]);
  assert.equal(rememberCaret, panelModule.rememberCaret);
  assert.equal(restoreCaret, panelModule.restoreCaret);
  assert.equal(typeof mountImageEditor, 'function');
});

test('image-editor.mjs stays pure browser ESM isolated from canonical Review and Node APIs', () => {
  assert.doesNotMatch(IMAGE_EDITOR_SOURCE, /\bfrom\s+['"]node:/);
  assert.doesNotMatch(IMAGE_EDITOR_SOURCE, /\brequire\s*\(/);
  assert.doesNotMatch(IMAGE_EDITOR_SOURCE, /['"]\.\/(?:engine|bridge|inspector|capture)\.mjs['"]/);
  assert.doesNotMatch(IMAGE_EDITOR_SOURCE, /<iframe|createElement\(\s*['"]iframe['"]\s*\)/i);
  assert.doesNotMatch(IMAGE_EDITOR_SOURCE, /\/review-source\/|\/api\/needs-you\/review\//);
  assert.doesNotMatch(IMAGE_EDITOR_SOURCE, /\.innerHTML\s*=/);
  // Canonical geometry.mjs exports remain completely untouched.
  assert.equal(TOOLS.includes('redact'), false);
  assert.equal(BOX_TOOLS.has('redact'), false);
  assert.equal(isBoxTool('redact'), true);
  assert.equal(isBoxTool('box'), true);
  assert.equal(isBoxTool('circle'), true);
  assert.equal(isBoxTool('highlight'), true);
  assert.equal(isBoxTool('arrow'), false);
  assert.equal(isDrawingTool('redact'), true);
  assert.equal(isDrawingTool('arrow'), true);
  assert.equal(isDrawingTool('line'), true);
  assert.equal(isDrawingTool('comment'), false);
  assert.equal(isDrawingTool('select'), false);
});

test('redact marks are unnumbered, top-layer ordered, integer-aligned, and badge-free in hit testing', () => {
  /** @type {any[]} */
  const annotations = [
    { id: 'r1', tool: 'redact', x1: 10, y1: 10, x2: 100, y2: 50, comment: '' },
    { id: 'b1', tool: 'box', x1: 20, y1: 20, x2: 120, y2: 80, comment: 'First mark' },
    { id: 'r2', tool: 'redact', x1: 140, y1: 15, x2: 200, y2: 45, comment: '' },
    { id: 'c1', tool: 'comment', x1: 220, y1: 60, x2: 220, y2: 60, comment: 'Second mark' },
    { id: 'a1', tool: 'arrow', x1: 30, y1: 150, x2: 90, y2: 120, comment: '' },
  ];

  // Numbering skips redact marks so visible marks stay contiguous: 1, 2, 3.
  const numbered = numberedAnnotations(annotations);
  assert.deepEqual(
    numbered.map((entry) => [entry.annotation.id, entry.visibleIndex, entry.number]),
    [
      ['r1', -1, 0],
      ['b1', 0, 1],
      ['r2', -1, 0],
      ['c1', 1, 2],
      ['a1', 2, 3],
    ],
  );

  // Paint order renders non-redact marks first, then all redactions on top.
  assert.deepEqual(
    paintOrderAnnotations(annotations).map((a) => a.id),
    ['b1', 'c1', 'a1', 'r1', 'r2'],
  );

  // Integer-aligned pixel bounds expand fractional edges outward via floor/ceil and clamp to image bounds.
  assert.deepEqual(
    redactPixelBounds({ x1: 10.7, y1: 20.2, x2: 50.1, y2: 60.9 }, 400, 300),
    { x: 10, y: 20, width: 41, height: 41 },
  );
  assert.deepEqual(
    redactPixelBounds({ x1: 80.3, y1: 90.8, x2: 12.9, y2: 5.1 }, 400, 300),
    { x: 12, y: 5, width: 69, height: 86 },
  );
  assert.deepEqual(
    redactPixelBounds({ x1: -5.4, y1: 290.2, x2: 405.9, y2: 312.6 }, 400, 300),
    { x: 0, y: 290, width: 400, height: 10 },
  );

  // Hit testing: redact matches its full interior face, never an external numbered badge.
  const clip = imageClip(400, 300);
  const redact = { id: 'r', tool: /** @type {'redact'} */ ('redact'), x1: 50, y1: 50, x2: 150, y2: 100, comment: '' };
  const box = { id: 'b', tool: /** @type {'box'} */ ('box'), x1: 50, y1: 50, x2: 150, y2: 100, comment: '' };
  assert.equal(hitTestImageAnnotation(redact, { x: 100, y: 75 }, clip), true);
  assert.equal(hitTestImageAnnotation(redact, { x: 34, y: 34 }, clip), false, 'redact has no badge outside top-left');
  assert.equal(hitTestImageAnnotation(box, { x: 34, y: 34 }, clip), true, 'box still hits its top-left badge');
});

test('createImageEditorStore supports all 8 tools, comment-free redact no-op, validation, and bounds clamping', () => {
  const store = createImageEditorStore({ width: 800, height: 600, idFactory: makeIds() });

  const initial = store.getState();
  assert.equal(initial.tool, 'select');
  assert.equal(initial.dirty, false);
  assert.equal(initial.canUndo, false);
  assert.equal(initial.canRedo, false);
  assert.equal(initial.naturalWidth, 800);
  assert.equal(initial.naturalHeight, 600);

  // addAtCenter refuses select tool without an explicit creatable tool.
  assert.throws(() => store.command({ type: 'addAtCenter' }), { code: 'image_invalid_input' });

  // Exercise all 7 reused Review tools plus redact.
  const creatable = IMAGE_TOOLS.filter((tool) => tool !== 'select');
  for (const tool of creatable) {
    store.command({ type: 'tool', tool });
    const after = store.command({ type: 'addAtCenter' });
    const added = after.annotations.at(-1);
    assert.ok(added, `added annotation for ${tool}`);
    assert.equal(added.tool, tool);
    assert.equal(after.selectedId, added.id);
    assert.equal(after.dirty, true);
    assert.ok(added.x1 >= 0 && added.x1 <= 800 && added.x2 >= 0 && added.x2 <= 800);
    assert.ok(added.y1 >= 0 && added.y1 <= 600 && added.y2 >= 0 && added.y2 <= 600);
    if (tool === 'comment') {
      assert.equal(added.x1, added.x2);
      assert.equal(added.y1, added.y2);
    }
  }
  assert.equal(store.getState().annotations.length, 7);

  // Editing comment on a redact annotation is a safe no-op (keeps comment empty and adds no history entry).
  const redactId = store.getState().annotations.find((a) => a.tool === 'redact')?.id;
  assert.ok(redactId);
  const undoCountBefore = (() => {
    let steps = 0;
    const probe = createImageEditorStore({ width: 200, height: 200, idFactory: makeIds() });
    probe.command({ type: 'tool', tool: 'redact' });
    const rId = probe.command({ type: 'addAtCenter' }).selectedId;
    probe.command({ type: 'edit', id: rId, changes: { comment: 'secret token' } });
    assert.equal(probe.getState().annotations[0].comment, '');
    probe.command({ type: 'undo' });
    steps = probe.getState().annotations.length;
    return steps;
  })();
  assert.equal(undoCountBefore, 0, 'comment-only edit on redact does not push a bogus history step');

  // Mixed coordinate + comment edit on redact applies coordinates and strips comment.
  const editedRedact = store.command({
    type: 'edit',
    id: redactId,
    changes: { x1: -20, y1: 15, x2: 120, y2: 75, comment: 'do not leak' },
  }).annotations.find((a) => a.id === redactId);
  assert.deepEqual(editedRedact, {
    id: redactId,
    tool: 'redact',
    x1: 0,
    y1: 15,
    x2: 120,
    y2: 75,
    comment: '',
  });
  // Caret on a redact clears cleanly.
  assert.equal(
    store.command({ type: 'caret', caret: { id: redactId, field: 'comment', start: 0, end: 0, direction: 'none' } }).caret,
    null,
  );

  // Editing comment and coordinates on a non-redact box works and clamps caret.
  const boxId = store.getState().annotations.find((a) => a.tool === 'box')?.id;
  assert.ok(boxId);
  store.command({ type: 'edit', id: boxId, changes: { comment: 'Mismatch in header spacing' } });
  const withCaret = store.command({
    type: 'caret',
    caret: { id: boxId, field: 'comment', start: 5, end: 99, direction: 'forward' },
  });
  assert.deepEqual(withCaret.caret, {
    id: boxId,
    field: 'comment',
    start: 5,
    end: 'Mismatch in header spacing'.length,
    direction: 'forward',
  });

  // Degenerate box resize, invalid coordinates, oversized comment, and unknown keys fail closed.
  assert.throws(
    () => store.command({ type: 'edit', id: boxId, changes: { x1: 50, x2: 52 } }),
    { code: 'image_invalid_input' },
  );
  assert.throws(
    () => store.command({ type: 'edit', id: boxId, changes: { x1: Number.NaN } }),
    { code: 'image_invalid_input' },
  );
  assert.throws(
    () => store.command({ type: 'edit', id: boxId, changes: { comment: 'x'.repeat(MAX_COMMENT_BYTES + 1) } }),
    { code: 'image_invalid_input' },
  );
  assert.throws(
    () => store.command({ type: 'edit', id: boxId, changes: { replacement: 'disallowed' } }),
    { code: 'image_invalid_input' },
  );
  assert.throws(
    () => store.command({ type: 'unknown' }),
    { code: 'image_invalid_input' },
  );

  // Tiny images still generate valid centered geometry above minimum shape size.
  for (const tool of creatable) {
    const geom = centerGeometryForTool(/** @type {any} */ (tool), 120, 80);
    assert.ok(geom.x1 >= 0 && geom.x2 <= 120 && geom.y1 >= 0 && geom.y2 <= 80);
  }
});

test('classifyImageTarget preserves 059 direct manipulation for handles, borders, pins, and top-layer redacts', () => {
  /** @type {any[]} */
  const annotations = [
    { id: 'r1', tool: 'redact', x1: 40, y1: 40, x2: 140, y2: 120, comment: '' },
    { id: 'b1', tool: 'box', x1: 60, y1: 50, x2: 180, y2: 150, comment: '' },
    { id: 'a1', tool: 'arrow', x1: 220, y1: 100, x2: 320, y2: 100, comment: '' },
    { id: 'c1', tool: 'comment', x1: 260, y1: 200, x2: 260, y2: 200, comment: '' },
  ];

  // With a drawing tool armed (box), the selected redact's corner handle resizes and its border moves.
  assert.deepEqual(
    classifyImageTarget({ annotations, selectedId: 'r1', tool: 'box', point: { x: 40, y: 40 }, width: 400, height: 300 }),
    { kind: 'resize', id: 'r1', handle: 'nw', cursor: 'nwse-resize' },
  );
  assert.deepEqual(
    classifyImageTarget({ annotations, selectedId: 'r1', tool: 'box', point: { x: 90, y: 41 }, width: 400, height: 300 }),
    { kind: 'move', id: 'r1', handle: null, cursor: 'move' },
  );
  // Pressing inside the selected redact interior while a drawing tool is armed starts a new shape.
  assert.deepEqual(
    classifyImageTarget({ annotations, selectedId: 'r1', tool: 'box', point: { x: 90, y: 80 }, width: 400, height: 300 }),
    { kind: 'create', id: null, handle: null, cursor: null },
  );

  // With redact armed and arrow selected, arrow endpoint handle resizes with directional cursor and stroke moves.
  assert.deepEqual(
    classifyImageTarget({ annotations, selectedId: 'a1', tool: 'redact', point: { x: 320, y: 100 }, width: 400, height: 300 }),
    { kind: 'resize', id: 'a1', handle: 'p2', cursor: 'ew-resize' },
  );
  assert.deepEqual(
    classifyImageTarget({ annotations, selectedId: 'a1', tool: 'redact', point: { x: 270, y: 101 }, width: 400, height: 300 }),
    { kind: 'move', id: 'a1', handle: null, cursor: 'move' },
  );

  // With Comment armed, pressing an existing pin selects/moves it; pressing on a box or blank area places a new pin.
  assert.deepEqual(
    classifyImageTarget({ annotations, selectedId: 'b1', tool: 'comment', point: { x: 262, y: 202 }, width: 400, height: 300 }),
    { kind: 'move', id: 'c1', handle: null, cursor: 'move' },
  );
  assert.deepEqual(
    classifyImageTarget({ annotations, selectedId: 'b1', tool: 'comment', point: { x: 160, y: 140 }, width: 400, height: 300 }),
    { kind: 'place', id: null, handle: null, cursor: null },
  );

  // With Select armed, an earlier-inserted redact that overlaps a later-inserted box still wins because redacts paint on top.
  assert.deepEqual(
    classifyImageTarget({ annotations, selectedId: null, tool: 'select', point: { x: 100, y: 80 }, width: 400, height: 300 }),
    { kind: 'move', id: 'r1', handle: null, cursor: 'move' },
  );
  // Pressing only the box (outside redact) selects the box.
  assert.deepEqual(
    classifyImageTarget({ annotations, selectedId: null, tool: 'select', point: { x: 165, y: 135 }, width: 400, height: 300 }),
    { kind: 'move', id: 'b1', handle: null, cursor: 'move' },
  );
  // Pressing empty background returns none.
  assert.deepEqual(
    classifyImageTarget({ annotations, selectedId: 'b1', tool: 'select', point: { x: 5, y: 290 }, width: 400, height: 300 }),
    { kind: 'none', id: null, handle: null, cursor: null },
  );
});

test('undo/redo enforces the 60-step cap, clears redo on new edits, and repairs selection/dirty state', () => {
  const store = createImageEditorStore({ width: 500, height: 500, idFactory: makeIds() });

  // Add 65 boxes -> past stack caps at HISTORY_LIMIT (60).
  for (let i = 0; i < 65; i += 1) {
    store.addAnnotation({ tool: 'box', x1: 10 + i, y1: 10, x2: 40 + i, y2: 40, comment: '' });
  }
  assert.equal(store.getState().annotations.length, 65);
  assert.equal(store.getState().canUndo, true);
  assert.equal(store.getState().canRedo, false);

  let undoSteps = 0;
  while (store.getState().canUndo) {
    store.command({ type: 'undo' });
    undoSteps += 1;
  }
  assert.equal(undoSteps, HISTORY_LIMIT);
  assert.equal(store.getState().annotations.length, 5);
  assert.equal(store.getState().canRedo, true);

  // Redo 3 steps, then make a new edit: redo stack clears cleanly.
  store.command({ type: 'redo' });
  store.command({ type: 'redo' });
  store.command({ type: 'redo' });
  assert.equal(store.getState().annotations.length, 8);
  store.addAnnotation({ tool: 'redact', x1: 10, y1: 100, x2: 80, y2: 150, comment: '' });
  assert.equal(store.getState().canRedo, false);
  assert.equal(store.getState().annotations.length, 9);

  // Undoing back to initial empty state clears dirty, selectedId, and caret.
  const fresh = createImageEditorStore({ width: 300, height: 200, idFactory: makeIds() });
  const created = fresh.addAnnotation({ tool: 'comment', x1: 50, y1: 50, x2: 50, y2: 50, comment: 'Note' });
  fresh.command({ type: 'caret', caret: { id: created.id, field: 'comment', start: 0, end: 4, direction: 'forward' } });
  assert.equal(fresh.getState().dirty, true);
  assert.equal(fresh.getState().selectedId, created.id);
  fresh.command({ type: 'undo' });
  assert.equal(fresh.getState().annotations.length, 0);
  assert.equal(fresh.getState().dirty, false);
  assert.equal(fresh.getState().selectedId, null);
  assert.equal(fresh.getState().caret, null);

  // Deleting the only annotation leaves dirty === false, undo restores it.
  const second = fresh.addAnnotation({ tool: 'box', x1: 10, y1: 10, x2: 60, y2: 60, comment: '' });
  fresh.command({ type: 'delete', id: second.id });
  assert.equal(fresh.getState().dirty, false);
  assert.equal(fresh.getState().canUndo, true);
  fresh.command({ type: 'undo' });
  assert.equal(fresh.getState().dirty, true);
  assert.equal(fresh.getState().annotations.length, 1);

  // Enforces MAX_ANNOTATIONS cap cleanly.
  const full = createImageEditorStore({ width: 500, height: 500, idFactory: makeIds() });
  for (let i = 0; i < MAX_ANNOTATIONS; i += 1) {
    full.addAnnotation({ tool: 'comment', x1: 20, y1: 20, x2: 20, y2: 20, comment: '' });
  }
  assert.throws(
    () => full.addAnnotation({ tool: 'comment', x1: 30, y1: 30, x2: 30, y2: 30, comment: '' }),
    { code: 'image_invalid_input' },
  );
});

test('layoutCommentLegend returns zero height without comments and wraps numbered non-redact rows cleanly', () => {
  const fixedMeasure = (/** @type {string} */ text) => text.length * 8;

  // Empty or uncommented or redact-only lists produce zero legend height.
  assert.deepEqual(layoutCommentLegend([], 600, fixedMeasure), { height: 0, lines: [] });
  assert.deepEqual(
    layoutCommentLegend([
      { id: 'r1', tool: 'redact', x1: 0, y1: 0, x2: 40, y2: 40, comment: 'must never appear' },
      { id: 'b1', tool: 'box', x1: 10, y1: 10, x2: 50, y2: 50, comment: '   \n\t  ' },
    ], 600, fixedMeasure),
    { height: 0, lines: [] },
  );

  // Mixed list numbers only non-redact marks and skips redactions + uncommented marks.
  const mixed = layoutCommentLegend([
    { id: 'r1', tool: 'redact', x1: 0, y1: 0, x2: 40, y2: 40, comment: 'ignored secret' },
    { id: 'b1', tool: 'box', x1: 10, y1: 10, x2: 100, y2: 60, comment: 'Header button clips at narrow widths and wraps onto the next row' },
    { id: 'c1', tool: 'comment', x1: 120, y1: 40, x2: 120, y2: 40, comment: '' },
    { id: 'r2', tool: 'redact', x1: 20, y1: 80, x2: 120, y2: 120, comment: '' },
    { id: 'a1', tool: 'arrow', x1: 10, y1: 100, x2: 90, y2: 100, comment: 'Check https://example.invalid/very/long/unbroken/token/segment' },
  ], 240, fixedMeasure);

  assert.ok(mixed.lines.length >= 4, 'wraps across multiple lines on narrow 240px width');
  assert.equal(mixed.lines[0].number, 1);
  assert.match(mixed.lines[0].text, /^1\. Header/);
  assert.equal(mixed.lines[0].x, LEGEND_STYLE.paddingX);
  assert.ok(mixed.lines[1].x > LEGEND_STYLE.paddingX, 'wrapped continuation lines use hanging indent');
  assert.ok(mixed.lines.some((line) => line.number === 3 && line.text.startsWith('3. Check')));
  assert.equal(mixed.lines.some((line) => line.text.includes('ignored secret')), false);
  assert.equal(
    mixed.height,
    LEGEND_STYLE.borderHeight + LEGEND_STYLE.paddingY + mixed.lines.length * LEGEND_STYLE.lineHeight + LEGEND_STYLE.paddingY,
  );
  // Every rendered line fits inside the available legend width (240 - 32 = 208px).
  for (const line of mixed.lines) {
    assert.ok(
      (line.x - LEGEND_STYLE.paddingX) + fixedMeasure(line.text) <= 240 - LEGEND_STYLE.paddingX * 2,
      `line fits width: "${line.text}" at x=${line.x}`,
    );
  }
});

test('encodeWithFallback follows PNG -> WebP 0.92 -> JPEG 0.92 <= 4 MiB and fails closed on oversize', async () => {
  // 1. PNG fits -> stops immediately without trying lossy fallbacks.
  /** @type {Array<[string, number | undefined]>} */
  const callsPng = [];
  const pngResult = await encodeWithFallback(async (mime, quality) => {
    callsPng.push([mime, quality]);
    return { size: 120_000, type: mime };
  });
  assert.equal(pngResult.mime, 'image/png');
  assert.deepEqual(callsPng, [['image/png', undefined]]);

  // 2. PNG too large -> falls back to WebP at 0.92.
  /** @type {Array<[string, number | undefined]>} */
  const callsWebp = [];
  const webpResult = await encodeWithFallback(async (mime, quality) => {
    callsWebp.push([mime, quality]);
    if (mime === 'image/png') return { size: MAX_EXPORT_BYTES + 1, type: 'image/png' };
    return { size: 900_000, type: 'image/webp' };
  });
  assert.equal(webpResult.mime, 'image/webp');
  assert.deepEqual(callsWebp, [['image/png', undefined], ['image/webp', 0.92]]);

  // 3. PNG and WebP too large (including Safari silent-PNG quirk) -> falls back to JPEG at 0.92.
  /** @type {Array<[string, number | undefined]>} */
  const callsJpeg = [];
  const jpegResult = await encodeWithFallback(async (mime, quality) => {
    callsJpeg.push([mime, quality]);
    if (mime === 'image/png') return { size: MAX_EXPORT_BYTES + 50, type: 'image/png' };
    if (mime === 'image/webp') return { size: MAX_EXPORT_BYTES + 50, type: 'image/png' };
    return { size: 650_000, type: 'image/jpeg; charset=binary' };
  });
  assert.equal(jpegResult.mime, 'image/jpeg');
  assert.deepEqual(callsJpeg, [
    ['image/png', undefined],
    ['image/webp', 0.92],
    ['image/jpeg', 0.92],
  ]);

  // 4. All three exceed maxBytes -> rejects with { code: 'file_too_large' } and preserves working annotations.
  const store = createImageEditorStore({ width: 400, height: 300, idFactory: makeIds() });
  store.addAnnotation({ tool: 'redact', x1: 10, y1: 10, x2: 80, y2: 50, comment: '' });
  await assert.rejects(
    () => encodeWithFallback(async (mime) => ({ size: MAX_EXPORT_BYTES + 100, type: mime })),
    { code: 'file_too_large' },
  );
  assert.equal(store.getState().annotations.length, 1, 'working annotations stay intact after refusal');

  // 5. All encoders returning null -> rejects with { code: 'export_failed' }.
  await assert.rejects(
    () => encodeWithFallback(async () => null),
    { code: 'export_failed' },
  );
});

test('resolveEscapeStep implements stepped Escape: cancel drag -> switch to Select -> request close', () => {
  assert.equal(resolveEscapeStep({ hasDrag: true, tool: 'redact' }), 'cancel_drag');
  assert.equal(resolveEscapeStep({ hasDrag: true, tool: 'select' }), 'cancel_drag');
  assert.equal(resolveEscapeStep({ hasDrag: false, tool: 'redact' }), 'select_tool');
  assert.equal(resolveEscapeStep({ hasDrag: false, tool: 'arrow' }), 'select_tool');
  assert.equal(resolveEscapeStep({ hasDrag: false, tool: 'comment' }), 'select_tool');
  assert.equal(resolveEscapeStep({ hasDrag: false, tool: 'select' }), 'request_close');
});
