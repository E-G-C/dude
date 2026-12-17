// @ts-check
/**
 * Standalone raster attachment annotation & redaction engine for Canvas `New work`.
 *
 * Served statically at `/review/image-editor.mjs` outside the `app.js` bundle
 * and dynamically imported at runtime. Reuses untouched sibling canonical
 * Review helpers (`./geometry.mjs`, `./shapes.mjs`, `./panel.mjs`) and
 * `/review/styles.css` directly over a raster `<img>` without framed mockup
 * hosting or canonical Review API coupling.
 */
import {
  BOX_TOOLS,
  SEGMENT_TOOLS,
  bounds,
  constrainBox,
  constrainSegment,
  contains,
  cursorForHandle,
  handlesFor,
  hitBoundary,
  hitTest,
  insideClip,
  moveBy,
  paintClip,
  resizeBy,
  withinClip,
} from './geometry.mjs';
import { SVG_NS, el, renderAnnotation, renderSelection } from './shapes.mjs';
export { rememberCaret, restoreCaret } from './panel.mjs';

/**
 * @typedef {'select' | 'redact' | 'comment' | 'box' | 'circle' | 'arrow' | 'line' | 'highlight'} ImageTool
 * @typedef {'redact' | 'comment' | 'box' | 'circle' | 'arrow' | 'line' | 'highlight'} AnnotationTool
 * @typedef {{ id: string, tool: AnnotationTool, x1: number, y1: number, x2: number, y2: number, comment: string }} ImageAnnotation
 * @typedef {{ id: string, field: 'comment', start: number, end: number, direction: 'forward' | 'backward' | 'none' }} ImageCaret
 * @typedef {{
 *   ready: boolean,
 *   error: { code: string | null, message: string } | null,
 *   tool: ImageTool,
 *   annotations: ImageAnnotation[],
 *   selectedId: string | null,
 *   caret: ImageCaret | null,
 *   dirty: boolean,
 *   canUndo: boolean,
 *   canRedo: boolean,
 *   naturalWidth: number,
 *   naturalHeight: number,
 * }} ImageEditorState
 * @typedef {{
 *   stroke: string,
 *   background: string,
 *   foreground: string,
 *   highlightFill: string,
 *   highlightStroke: string,
 *   selection: string,
 *   fontFamily: string,
 * }} EditorPalette
 */

export const IMAGE_TOOLS = Object.freeze(/** @type {const} */ ([
  'select',
  'redact',
  'comment',
  'box',
  'circle',
  'arrow',
  'line',
  'highlight',
]));

export const IMAGE_SHORTCUTS = Object.freeze(/** @type {Record<string, ImageTool>} */ ({
  KeyV: 'select',
  KeyR: 'redact',
  KeyC: 'comment',
  KeyB: 'box',
  KeyO: 'circle',
  KeyA: 'arrow',
  KeyL: 'line',
  KeyH: 'highlight',
}));

export const REDACT_FILL = '#14161a';
export const MAX_EXPORT_BYTES = 4 * 1024 * 1024;
export const HISTORY_LIMIT = 60;
export const MAX_ANNOTATIONS = 300;
export const MAX_COMMENT_BYTES = 8192;
export const MIN_SHAPE_SIZE = 4;

export const LEGEND_STYLE = Object.freeze({
  background: '#ffffff',
  border: '#d1d1d1',
  foreground: '#14161a',
  fontSize: 14,
  lineHeight: 20,
  paddingX: 16,
  paddingY: 12,
  borderHeight: 1,
  baselineOffset: 15,
});

export const EXPORT_FORMATS = Object.freeze([
  Object.freeze({ mime: /** @type {'image/png'} */ ('image/png'), quality: undefined }),
  Object.freeze({ mime: /** @type {'image/webp'} */ ('image/webp'), quality: 0.92 }),
  Object.freeze({ mime: /** @type {'image/jpeg'} */ ('image/jpeg'), quality: 0.92 }),
]);

const ALLOWED_EXPORT_MIMES = new Set(['image/png', 'image/webp', 'image/jpeg']);

const DEFAULT_PALETTE = Object.freeze({
  stroke: 'rgb(164, 38, 44)',
  background: 'rgb(255, 255, 255)',
  foreground: 'rgb(32, 31, 30)',
  highlightFill: 'rgb(255, 244, 206)',
  highlightStroke: 'rgb(122, 88, 0)',
  selection: 'rgb(0, 103, 184)',
  fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
});

const MESSAGES = Object.freeze({
  image_load_failed: 'The staged image could not be loaded.',
  image_not_ready: 'The staged image is still loading.',
  image_invalid_input: 'That annotation change is invalid.',
  image_drawing_outside: 'Annotation not added. Draw inside the image area.',
  file_too_large: 'The annotated image exceeds the 4 MiB per-image limit.',
  export_failed: 'This browser could not encode the annotated image.',
});

const utf8Encoder = new TextEncoder();

/** @param {string} code @returns {never} */
function fail(code) {
  throw Object.assign(new Error(MESSAGES[/** @type {keyof typeof MESSAGES} */ (code)] ?? code), { code });
}

/** @param {unknown} condition */
function requireValue(condition) {
  if (!condition) fail('image_invalid_input');
}

/** @template T @param {T} value @returns {T} */
function clone(value) {
  return structuredClone(value);
}

/** @param {number} value @param {number} min @param {number} max */
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/** @param {string} tool */
export function isBoxTool(tool) {
  return tool === 'redact' || BOX_TOOLS.has(tool);
}

/** @param {string} tool */
export function isDrawingTool(tool) {
  return isBoxTool(tool) || SEGMENT_TOOLS.has(tool);
}

/** @param {string} tool @returns {tool is AnnotationTool} */
function isCreatableTool(tool) {
  return tool !== 'select' && IMAGE_TOOLS.includes(/** @type {ImageTool} */ (tool));
}

/** @param {number} width @param {number} height */
export function imageClip(width, height) {
  return paintClip({ scrollX: 0, scrollY: 0, width, height });
}

/**
 * Normalize stored geometry to integer-clean bounds inside `[0, width] x [0, height]`.
 * Boxes and redaction masks keep `x1 <= x2` and `y1 <= y2`; comments pin `x2=x1, y2=y1`.
 * @param {ImageAnnotation} annotation
 * @param {number} width
 * @param {number} height
 * @returns {ImageAnnotation}
 */
function normalizeAnnotation(annotation, width, height) {
  const next = {
    id: annotation.id,
    tool: annotation.tool,
    x1: clamp(annotation.x1, 0, width),
    y1: clamp(annotation.y1, 0, height),
    x2: clamp(annotation.x2, 0, width),
    y2: clamp(annotation.y2, 0, height),
    comment: annotation.tool === 'redact' ? '' : annotation.comment,
  };
  if (next.tool === 'comment') {
    next.x2 = next.x1;
    next.y2 = next.y1;
  } else if (isBoxTool(next.tool)) {
    const b = bounds(next);
    next.x1 = b.x;
    next.y1 = b.y;
    next.x2 = b.x + b.width;
    next.y2 = b.y + b.height;
  }
  return next;
}

/**
 * Whether an annotation meets minimum non-degenerate size rules.
 * @param {ImageAnnotation} annotation
 */
function meetsMinimumSize(annotation) {
  if (annotation.tool === 'comment') return true;
  if (isBoxTool(annotation.tool)) {
    const b = bounds(annotation);
    return b.width >= MIN_SHAPE_SIZE && b.height >= MIN_SHAPE_SIZE;
  }
  return Math.hypot(annotation.x2 - annotation.x1, annotation.y2 - annotation.y1) >= MIN_SHAPE_SIZE;
}

/**
 * Layer order shared across live SVG rendering, hit testing, and raster export:
 * all non-redact marks render first, and opaque `redact` boxes always paint on top.
 * @param {readonly ImageAnnotation[]} annotations
 * @returns {ImageAnnotation[]}
 */
export function paintOrderAnnotations(annotations) {
  return [
    ...annotations.filter((a) => a.tool !== 'redact'),
    ...annotations.filter((a) => a.tool === 'redact'),
  ];
}

/**
 * Sequential numbering for visible non-redact marks (`1, 2, ...` with no gaps).
 * `redact` marks remain unnumbered (`visibleIndex: -1`, `number: 0`).
 * @param {readonly ImageAnnotation[]} annotations
 * @returns {Array<{ annotation: ImageAnnotation, visibleIndex: number, number: number }>}
 */
export function numberedAnnotations(annotations) {
  let visibleIndex = 0;
  return annotations.map((annotation) => {
    if (annotation.tool === 'redact') {
      return { annotation, visibleIndex: -1, number: 0 };
    }
    const index = visibleIndex;
    visibleIndex += 1;
    return { annotation, visibleIndex: index, number: visibleIndex };
  });
}

/**
 * Integer-aligned opaque pixel bounds for `<canvas>` redaction painting so
 * anti-aliasing can never expose edge pixels of redacted content.
 * @param {Pick<ImageAnnotation, 'x1' | 'y1' | 'x2' | 'y2'>} annotation
 * @param {number} width
 * @param {number} height
 * @returns {{ x: number, y: number, width: number, height: number }}
 */
export function redactPixelBounds(annotation, width, height) {
  const b = bounds(annotation);
  const x0 = clamp(Math.floor(b.x), 0, width);
  const y0 = clamp(Math.floor(b.y), 0, height);
  const x1 = clamp(Math.ceil(b.x + b.width), x0, width);
  const y1 = clamp(Math.ceil(b.y + b.height), y0, height);
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/**
 * Whole-face no-badge hit test for `redact`; delegates all 7 Review tools to
 * untouched `hitTest` from `./geometry.mjs`.
 * @param {ImageAnnotation} annotation
 * @param {{ x: number, y: number }} point
 * @param {{ left: number, top: number, right: number, bottom: number } | null} [clip]
 * @param {number} [tolerance]
 * @returns {boolean}
 */
export function hitTestImageAnnotation(annotation, point, clip = null, tolerance = 8) {
  if (annotation.tool === 'redact') return contains(bounds(annotation), point, tolerance);
  return hitTest(annotation, point, clip, tolerance);
}

/**
 * Direct-manipulation target classification matching Review's `059` gesture model:
 * - Visible handles of the selected annotation resize while Select or a drawing tool is armed.
 * - While Select is armed, topmost marker (respecting top-layer redacts) moves.
 * - While Comment is armed, existing Comment pins select/move; elsewhere places a new pin.
 * - While a drawing tool (including Redact) is armed, the selected annotation's border moves it;
 *   everywhere else creates a new annotation.
 * @param {{
 *   annotations: readonly ImageAnnotation[],
 *   selectedId: string | null,
 *   tool: ImageTool,
 *   point: { x: number, y: number },
 *   width: number,
 *   height: number,
 *   tolerance?: number,
 *   handleTolerance?: number,
 * }} input
 * @returns {{
 *   kind: 'resize' | 'move' | 'place' | 'create' | 'none',
 *   id: string | null,
 *   handle: string | null,
 *   cursor: string | null,
 * }}
 */
export function classifyImageTarget({
  annotations,
  selectedId,
  tool,
  point,
  width,
  height,
  tolerance = 8,
  handleTolerance = 9,
}) {
  const clip = imageClip(width, height);
  const selected = annotations.find((a) => a.id === selectedId) ?? null;
  const drawing = isDrawingTool(tool);
  const reachable = Boolean(selected) && (tool === 'select' || (drawing && withinClip(point, clip)));
  const handle = reachable && selected
    ? handlesFor(selected).find((h) => Math.hypot(h.x - point.x, h.y - point.y) <= handleTolerance) ?? null
    : null;
  if (handle && selected) {
    return {
      kind: 'resize',
      id: selected.id,
      handle: handle.name,
      cursor: cursorForHandle(selected, handle.name),
    };
  }
  const topDown = paintOrderAnnotations(annotations).reverse();
  if (tool === 'select') {
    const hit = topDown.find((a) => hitTestImageAnnotation(a, point, clip, tolerance)) ?? null;
    return hit
      ? { kind: 'move', id: hit.id, handle: null, cursor: 'move' }
      : { kind: 'none', id: null, handle: null, cursor: null };
  }
  if (tool === 'comment') {
    const pin = topDown.find((a) => a.tool === 'comment' && hitTestImageAnnotation(a, point, clip, tolerance)) ?? null;
    return pin
      ? { kind: 'move', id: pin.id, handle: null, cursor: 'move' }
      : { kind: 'place', id: null, handle: null, cursor: null };
  }
  if (reachable && selected && hitBoundary(selected, point, tolerance)) {
    return { kind: 'move', id: selected.id, handle: null, cursor: 'move' };
  }
  return { kind: 'create', id: null, handle: null, cursor: null };
}

/**
 * Split a single overlong token at character boundaries so it fits within `maxWidth`.
 * @param {string} token
 * @param {number} maxWidth
 * @param {(text: string) => number} measureText
 * @returns {string[]}
 */
function splitLongToken(token, maxWidth, measureText) {
  if (measureText(token) <= maxWidth || token.length <= 1) return [token];
  /** @type {string[]} */
  const parts = [];
  let current = '';
  for (const ch of token) {
    const candidate = current + ch;
    if (current && measureText(candidate) > maxWidth) {
      parts.push(current);
      current = ch;
    } else {
      current = candidate;
    }
  }
  if (current) parts.push(current);
  return parts;
}

/**
 * Compute the conditional numbered comment legend layout below the image.
 * Returns `{ height: 0, lines: [] }` when zero non-redact annotations carry
 * non-empty trimmed comment text so original pixel dimensions stay unchanged.
 * @param {readonly ImageAnnotation[]} annotations
 * @param {number} width
 * @param {(text: string) => number} [measureText]
 * @returns {{ height: number, lines: Array<{ text: string, x: number, number: number }> }}
 */
export function layoutCommentLegend(
  annotations,
  width,
  measureText = (text) => text.length * 8,
) {
  /** @type {Array<{ text: string, x: number, number: number }>} */
  const lines = [];
  const maxWidth = Math.max(40, width - LEGEND_STYLE.paddingX * 2);

  for (const { annotation, number } of numberedAnnotations(annotations)) {
    if (annotation.tool === 'redact') continue;
    const text = typeof annotation.comment === 'string'
      ? annotation.comment.trim().replace(/\s+/g, ' ')
      : '';
    if (!text) continue;

    const lead = `${number}. `;
    const rawIndent = measureText(lead);
    const indent = Math.min(rawIndent, Math.max(0, maxWidth - 24));
    const firstLimit = Math.max(20, maxWidth - rawIndent);
    const nextLimit = Math.max(20, maxWidth - indent);
    const tokens = text.split(' ').flatMap((word) => splitLongToken(word, Math.min(firstLimit, nextLimit), measureText));

    let current = '';
    let first = true;
    const pushLine = () => {
      lines.push({
        text: first ? `${lead}${current}` : current,
        x: first ? LEGEND_STYLE.paddingX : LEGEND_STYLE.paddingX + indent,
        number,
      });
      first = false;
    };

    for (const token of tokens) {
      const candidate = current ? `${current} ${token}` : token;
      const candidateWidth = first ? measureText(`${lead}${candidate}`) : measureText(candidate);
      const limit = first ? maxWidth : maxWidth - indent;
      if (!current || candidateWidth <= limit) {
        current = candidate;
      } else {
        pushLine();
        current = token;
      }
    }
    if (current) pushLine();
  }

  if (!lines.length) return { height: 0, lines: [] };
  const height = LEGEND_STYLE.borderHeight
    + LEGEND_STYLE.paddingY
    + lines.length * LEGEND_STYLE.lineHeight
    + LEGEND_STYLE.paddingY;
  return { height, lines };
}

/**
 * Format fallback selection: `image/png` -> `image/webp` (`0.92`) -> `image/jpeg` (`0.92`)
 * returning the first encoded blob with `size <= maxBytes`, or throwing a coded
 * `file_too_large` (or `export_failed`) error without mutating editor state.
 * @param {(mime: 'image/png' | 'image/webp' | 'image/jpeg', quality: number | undefined) => Promise<{ size: number, type?: string } | null>} encode
 * @param {number} [maxBytes]
 * @returns {Promise<{ blob: any, mime: 'image/png' | 'image/webp' | 'image/jpeg' }>}
 */
export async function encodeWithFallback(encode, maxBytes = MAX_EXPORT_BYTES) {
  requireValue(typeof encode === 'function' && Number.isFinite(maxBytes) && maxBytes > 0);
  let encodedAny = false;
  for (const { mime, quality } of EXPORT_FORMATS) {
    const blob = await encode(mime, quality);
    if (!blob || !(blob.size > 0)) continue;
    encodedAny = true;
    const rawType = typeof blob.type === 'string' ? blob.type.split(';', 1)[0].trim().toLowerCase() : '';
    const actualMime = rawType || mime;
    if (!ALLOWED_EXPORT_MIMES.has(actualMime)) continue;
    if (blob.size <= maxBytes) {
      return {
        blob,
        mime: /** @type {'image/png' | 'image/webp' | 'image/jpeg'} */ (actualMime),
      };
    }
  }
  fail(encodedAny ? 'file_too_large' : 'export_failed');
}

/**
 * Approved stepped `Escape` progression:
 * `cancel_drag` -> `select_tool` -> `request_close`.
 * @param {{ hasDrag: boolean, tool: ImageTool }} state
 * @returns {'cancel_drag' | 'select_tool' | 'request_close'}
 */
export function resolveEscapeStep({ hasDrag, tool }) {
  if (hasDrag) return 'cancel_drag';
  if (tool !== 'select') return 'select_tool';
  return 'request_close';
}

/**
 * Compute centered natural-pixel geometry for keyboard `addAtCenter`.
 * Keeps boxes/segments above `MIN_SHAPE_SIZE` and inside `[0, width] x [0, height]`.
 * @param {AnnotationTool} tool
 * @param {number} width
 * @param {number} height
 * @returns {{ x1: number, y1: number, x2: number, y2: number }}
 */
export function centerGeometryForTool(tool, width, height) {
  const cx = Math.round(width / 2);
  const cy = Math.round(height / 2);
  if (tool === 'comment') {
    const candidate = { tool, x1: cx, y1: cy, x2: cx, y2: cy };
    const clip = imageClip(width, height);
    if (insideClip(candidate, clip)) return { x1: cx, y1: cy, x2: cx, y2: cy };
    return { x1: clamp(cx, 0, width), y1: clamp(cy, 0, height), x2: clamp(cx, 0, width), y2: clamp(cy, 0, height) };
  }
  const halfW = Math.max(Math.ceil(MIN_SHAPE_SIZE / 2), Math.round(Math.min(width, height) * 0.18));
  if (SEGMENT_TOOLS.has(tool)) {
    const x1 = clamp(cx - halfW, 0, width);
    const x2 = clamp(cx + halfW, 0, width);
    return { x1, y1: clamp(cy, 0, height), x2: x2 - x1 >= MIN_SHAPE_SIZE ? x2 : Math.min(width, x1 + MIN_SHAPE_SIZE), y2: clamp(cy, 0, height) };
  }
  const halfH = Math.max(Math.ceil(MIN_SHAPE_SIZE / 2), Math.round(halfW / 2));
  const x1 = clamp(cx - halfW, 0, Math.max(0, width - MIN_SHAPE_SIZE));
  const y1 = clamp(cy - halfH, 0, Math.max(0, height - MIN_SHAPE_SIZE));
  const x2 = clamp(Math.max(x1 + MIN_SHAPE_SIZE, cx + halfW), 0, width);
  const y2 = clamp(Math.max(y1 + MIN_SHAPE_SIZE, cy + halfH), 0, height);
  return { x1, y1, x2, y2 };
}

/**
 * Pure state store + 60-step undo/redo history + closed `contracts/api.md`
 * command dispatcher. Shared by unit tests and `mountImageEditor`.
 * @param {{
 *   width: number,
 *   height: number,
 *   idFactory?: () => string,
 * }} options
 */
export function createImageEditorStore({ width, height, idFactory = () => crypto.randomUUID() }) {
  requireValue(Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0);
  /** @type {ImageTool} */
  let tool = 'select';
  /** @type {ImageAnnotation[]} */
  let annotations = [];
  /** @type {string | null} */
  let selectedId = null;
  /** @type {ImageCaret | null} */
  let caret = null;
  /** @type {ImageAnnotation[][]} */
  let past = [];
  /** @type {ImageAnnotation[][]} */
  let future = [];

  /** @param {ImageAnnotation[]} [before] */
  function pushHistory(before = clone(annotations)) {
    past.push(before);
    if (past.length > HISTORY_LIMIT) past.shift();
    future = [];
  }

  function repairSelection() {
    if (selectedId !== null && !annotations.some((a) => a.id === selectedId)) {
      selectedId = null;
    }
    if (caret && !annotations.some((a) => a.id === caret?.id)) {
      caret = null;
    }
    if (caret) {
      const target = annotations.find((a) => a.id === caret?.id);
      if (!target || target.tool === 'redact') {
        caret = null;
      } else {
        const len = target.comment.length;
        caret = {
          ...caret,
          start: clamp(caret.start, 0, len),
          end: clamp(caret.end, 0, len),
        };
      }
    }
  }

  /** @param {{ ready?: boolean, error?: { code: string | null, message: string } | null }} [meta] @returns {ImageEditorState} */
  function getState(meta = {}) {
    return {
      ready: meta.ready ?? true,
      error: meta.error ? { ...meta.error } : null,
      tool,
      annotations: clone(annotations),
      selectedId,
      caret: caret ? { ...caret } : null,
      dirty: annotations.length > 0,
      canUndo: past.length > 0,
      canRedo: future.length > 0,
      naturalWidth: width,
      naturalHeight: height,
    };
  }

  /**
   * Commit a newly created annotation (e.g. completed pointer drag).
   * @param {Omit<ImageAnnotation, 'id'> & { id?: string }} candidate
   * @returns {ImageAnnotation}
   */
  function addAnnotation(candidate) {
    requireValue(annotations.length < MAX_ANNOTATIONS);
    requireValue(isCreatableTool(candidate.tool));
    requireValue([candidate.x1, candidate.y1, candidate.x2, candidate.y2].every(Number.isFinite));
    const comment = candidate.tool === 'redact' ? '' : String(candidate.comment ?? '');
    requireValue(utf8Encoder.encode(comment).length <= MAX_COMMENT_BYTES);
    const created = normalizeAnnotation({
      id: candidate.id || idFactory(),
      tool: candidate.tool,
      x1: candidate.x1,
      y1: candidate.y1,
      x2: candidate.x2,
      y2: candidate.y2,
      comment,
    }, width, height);
    requireValue(meetsMinimumSize(created));
    pushHistory();
    annotations.push(created);
    selectedId = created.id;
    caret = null;
    return clone(created);
  }

  /**
   * Commit an updated geometry for an existing annotation after pointer move/resize.
   * @param {string} id
   * @param {{ x1: number, y1: number, x2: number, y2: number }} coords
   * @returns {boolean}
   */
  function commitGeometry(id, coords) {
    const index = annotations.findIndex((a) => a.id === id);
    requireValue(index >= 0);
    requireValue([coords.x1, coords.y1, coords.x2, coords.y2].every(Number.isFinite));
    const current = annotations[index];
    const next = normalizeAnnotation({ ...current, ...coords }, width, height);
    requireValue(meetsMinimumSize(next));
    if (next.x1 === current.x1 && next.y1 === current.y1
      && next.x2 === current.x2 && next.y2 === current.y2) {
      return false;
    }
    pushHistory();
    annotations[index] = next;
    repairSelection();
    return true;
  }

  /**
   * Closed command dispatcher per `contracts/api.md`.
   * @param {any} action
   * @returns {ImageEditorState}
   */
  function command(action) {
    requireValue(action && typeof action === 'object' && !Array.isArray(action));
    switch (action.type) {
      case 'tool': {
        requireValue(IMAGE_TOOLS.includes(action.tool));
        tool = action.tool;
        return getState();
      }
      case 'select': {
        requireValue(action.id === null || annotations.some((a) => a.id === action.id));
        selectedId = action.id;
        return getState();
      }
      case 'addAtCenter': {
        const chosen = action.tool !== undefined ? action.tool : tool;
        requireValue(isCreatableTool(chosen));
        const geom = centerGeometryForTool(chosen, width, height);
        addAnnotation({ tool: chosen, ...geom, comment: '' });
        return getState();
      }
      case 'edit': {
        const index = annotations.findIndex((a) => a.id === action.id);
        requireValue(index >= 0 && action.changes && typeof action.changes === 'object' && !Array.isArray(action.changes));
        const entries = Object.entries(action.changes);
        requireValue(entries.length > 0);
        for (const [key, value] of entries) {
          requireValue(['comment', 'x1', 'y1', 'x2', 'y2'].includes(key));
          if (key === 'comment') {
            requireValue(typeof value === 'string' && utf8Encoder.encode(value).length <= MAX_COMMENT_BYTES);
          } else {
            requireValue(typeof value === 'number' && Number.isFinite(value));
          }
        }
        const current = annotations[index];
        // Redact annotations are comment-free: comment-only edits are a safe no-op.
        if (current.tool === 'redact') {
          const coordKeys = entries.filter(([key]) => key !== 'comment');
          if (!coordKeys.length) return getState();
          const next = normalizeAnnotation({
            ...current,
            ...Object.fromEntries(coordKeys),
            comment: '',
          }, width, height);
          requireValue(meetsMinimumSize(next));
          if (next.x1 !== current.x1 || next.y1 !== current.y1
            || next.x2 !== current.x2 || next.y2 !== current.y2) {
            pushHistory();
            annotations[index] = next;
            repairSelection();
          }
          return getState();
        }
        const next = normalizeAnnotation({ ...current, ...action.changes }, width, height);
        requireValue(meetsMinimumSize(next));
        if (next.comment !== current.comment || next.x1 !== current.x1 || next.y1 !== current.y1
          || next.x2 !== current.x2 || next.y2 !== current.y2) {
          pushHistory();
          annotations[index] = next;
          repairSelection();
        }
        return getState();
      }
      case 'delete': {
        requireValue(annotations.some((a) => a.id === action.id));
        pushHistory();
        annotations = annotations.filter((a) => a.id !== action.id);
        repairSelection();
        return getState();
      }
      case 'undo': {
        if (past.length) {
          future.push(clone(annotations));
          annotations = /** @type {ImageAnnotation[]} */ (past.pop());
          repairSelection();
        }
        return getState();
      }
      case 'redo': {
        if (future.length) {
          past.push(clone(annotations));
          if (past.length > HISTORY_LIMIT) past.shift();
          annotations = /** @type {ImageAnnotation[]} */ (future.pop());
          repairSelection();
        }
        return getState();
      }
      case 'caret': {
        if (action.caret === null) {
          caret = null;
          return getState();
        }
        requireValue(action.caret && typeof action.caret === 'object' && !Array.isArray(action.caret));
        const target = annotations.find((a) => a.id === action.caret.id);
        requireValue(target && action.caret.field === 'comment');
        requireValue(Number.isInteger(action.caret.start) && action.caret.start >= 0
          && Number.isInteger(action.caret.end) && action.caret.end >= 0);
        const direction = action.caret.direction ?? 'none';
        requireValue(direction === 'forward' || direction === 'backward' || direction === 'none');
        if (target.tool === 'redact') {
          caret = null;
          return getState();
        }
        const len = target.comment.length;
        caret = {
          id: target.id,
          field: 'comment',
          start: clamp(action.caret.start, 0, len),
          end: clamp(action.caret.end, 0, len),
          direction,
        };
        return getState();
      }
      default:
        fail('image_invalid_input');
    }
  }

  return { getState, command, addAnnotation, commitGeometry };
}

/** @type {CanvasRenderingContext2D | null} */
let paintContext = null;

/**
 * Resolve any CSS color accepted by the browser to explicit sRGB `rgb(...)` or `rgba(...)`
 * so standalone SVG export blobs do not depend on host CSS custom properties.
 * @param {HTMLElement} probe
 * @param {string} value
 * @returns {string | null}
 */
function resolveSrgb(probe, value) {
  if (!value) return null;
  probe.style.color = '';
  probe.style.color = value;
  if (!probe.style.color) return null;
  const text = getComputedStyle(probe).color;
  /** @param {string | undefined} part */
  const parseAlpha = (part) => (part === undefined ? 1 : part.endsWith('%') ? parseFloat(part) / 100 : Number(part));
  /** @type {number[] | null} */
  let color = null;
  let match = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(text);
  if (match) color = [+match[1], +match[2], +match[3], parseAlpha(match[4])];
  if (!color) {
    match = /^color\(srgb\s+([-\d.e]+)\s+([-\d.e]+)\s+([-\d.e]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/.exec(text);
    if (match) color = [+match[1] * 255, +match[2] * 255, +match[3] * 255, parseAlpha(match[4])];
  }
  if (!color) {
    paintContext ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!paintContext) return null;
    paintContext.clearRect(0, 0, 1, 1);
    paintContext.fillStyle = '#000';
    paintContext.fillStyle = text;
    paintContext.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = paintContext.getImageData(0, 0, 1, 1).data;
    color = [r, g, b, a / 255];
  }
  const [r, g, b] = color.slice(0, 3).map((ch) => clamp(Math.round(ch), 0, 255));
  const a = clamp(Math.round(color[3] * 1000) / 1000, 0, 1);
  return a >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${a})`;
}

/**
 * Resolve a browser font family string bounded to safe SVG/Canvas characters.
 * @param {HTMLElement} probe
 * @param {string} value
 * @returns {string | null}
 */
function resolveFontFamily(probe, value) {
  if (!value) return null;
  probe.style.fontFamily = '';
  probe.style.fontFamily = value;
  if (!probe.style.fontFamily) return null;
  let list = getComputedStyle(probe).fontFamily.trim();
  while (list.length > 256 && list.includes(',')) {
    list = list.slice(0, list.lastIndexOf(',')).trim();
  }
  return list && list.length <= 256 && !/[<>{};\\]/.test(list) ? list : null;
}

/** @param {string} imageUrl @returns {string} */
function validateImageUrl(imageUrl) {
  requireValue(typeof imageUrl === 'string' && imageUrl.trim().length > 0);
  const trimmed = imageUrl.trim();
  if (trimmed.startsWith('data:image/')) return trimmed;
  if (typeof location === 'object' && location?.origin && location.origin !== 'null') {
    let parsed;
    try { parsed = new URL(trimmed, location.origin); }
    catch { fail('image_invalid_input'); }
    if (parsed.protocol === 'blob:') return parsed.href;
    if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.origin === location.origin) {
      return parsed.href;
    }
    fail('image_invalid_input');
  }
  if (trimmed.startsWith('/') || trimmed.startsWith('blob:')) return trimmed;
  fail('image_invalid_input');
}

/** @param {ImageAnnotation} annotation */
function renderRedactSvg(annotation) {
  const b = bounds(annotation);
  const group = el('g', { 'data-annotation': annotation.id });
  group.append(el('rect', {
    x: b.x,
    y: b.y,
    width: b.width,
    height: b.height,
    fill: REDACT_FILL,
    'fill-opacity': 1,
    stroke: 'none',
    'shape-rendering': 'crispEdges',
  }));
  return group;
}

/**
 * Build a standalone `<svg>` containing only non-redact annotations via untouched
 * `renderAnnotation` from `./shapes.mjs`, clipped to `[0, width] x [0, height]`.
 * @param {readonly ImageAnnotation[]} annotations
 * @param {number} width
 * @param {number} height
 * @param {EditorPalette} palette
 */
function buildNonRedactExportSvg(annotations, width, height, palette) {
  const svg = el('svg', {
    xmlns: SVG_NS,
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
  });
  const defs = el('defs');
  const clipId = 'dude-image-editor-export-clip';
  const clipPath = el('clipPath', { id: clipId });
  clipPath.append(el('rect', { x: 0, y: 0, width, height }));
  defs.append(clipPath);
  const layer = el('g', { 'clip-path': `url(#${clipId})` });
  const clip = imageClip(width, height);
  for (const { annotation, visibleIndex } of numberedAnnotations(annotations)) {
    if (annotation.tool === 'redact') continue;
    layer.append(renderAnnotation(annotation, visibleIndex, palette, clip));
  }
  svg.append(defs, layer);
  return svg;
}

/** @param {string} source @returns {Promise<HTMLImageElement>} */
function loadSvgImage(source) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(Object.assign(new Error(MESSAGES.export_failed), { code: 'export_failed' }));
    img.src = source;
  });
}

/**
 * Mount the standalone raster attachment annotation editor inside `container`.
 *
 * Implements the closed `contracts/api.md` boundary (`getState`, `command`,
 * `handleKeyDown`, `exportImage`, `dispose`) plus approved Phase 1 stepped
 * `Escape` (`cancel drag -> Select -> onRequestClose?.()`).
 *
 * @param {HTMLElement} container
 * @param {{
 *   imageUrl: string,
 *   imageName?: string,
 *   theme?: 'light' | 'dark',
 *   onChange?: (state: ImageEditorState) => void,
 *   onMessage?: (notice: { message: string, error: boolean, code: string | null }) => void,
 *   onRequestClose?: () => void,
 * }} options
 */
export function mountImageEditor(
  container,
  {
    imageUrl,
    imageName = 'image',
    theme = 'light',
    onChange = () => {},
    onMessage = () => {},
    onRequestClose = () => {},
  },
) {
  requireValue(typeof HTMLElement === 'function' && container instanceof HTMLElement);
  requireValue(theme === 'light' || theme === 'dark');
  requireValue(typeof imageName === 'string');
  const resolvedUrl = validateImageUrl(imageUrl);

  const lifetime = new AbortController();
  const events = { signal: lifetime.signal };

  let disposed = false;
  let ready = false;
  let naturalWidth = 0;
  let naturalHeight = 0;
  let displayScale = 1;
  /** @type {{ code: string | null, message: string } | null} */
  let lastError = null;
  /** @type {ReturnType<typeof createImageEditorStore> | null} */
  let store = null;
  /** @type {ImageTool} */
  let initialTool = 'select';

  /**
   * @type {{
   *   kind: 'create' | 'move' | 'resize' | 'place',
   *   pointerId: number,
   *   start: { x: number, y: number },
   *   id?: string,
   *   handle?: string,
   *   origin?: ImageAnnotation,
   *   preview?: ImageAnnotation,
   *   tail?: boolean,
   *   doubled?: boolean,
   *   manipulated?: boolean,
   * } | null}
   */
  let drag = null;
  /** @type {ImageAnnotation | null} */
  let draft = null;
  /** @type {PointerEvent | null} */
  let hovered = null;
  /** @type {{ id: string, at: number, x: number, y: number } | null} */
  let lastPress = null;

  const root = document.createElement('div');
  root.className = 'dude-review-engine';
  root.style.colorScheme = theme;
  root.tabIndex = 0;
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', `Image annotation stage for ${imageName || 'image'}`);

  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = '/review/styles.css';

  const frame = document.createElement('div');
  frame.className = 'dude-review-frame dude-review-frame-pinned';
  frame.style.margin = 'auto';

  const img = document.createElement('img');
  img.alt = imageName || 'Staged image';
  img.draggable = false;
  img.style.width = '100%';
  img.style.height = '100%';
  img.style.display = 'block';
  img.style.pointerEvents = 'none';
  img.style.userSelect = 'none';

  const overlay = el('svg', {
    tabindex: 0,
    role: 'group',
    'aria-label': `Annotated image ${imageName || 'image'}. Choose a drawing or redaction tool to mark up the image.`,
    preserveAspectRatio: 'none',
  });
  overlay.setAttribute(
    'aria-description',
    'With Select, double-click an annotation or its number to open Comments and geometry. '
      + 'With a drawing or redaction tool, the selected annotation keeps its handles for resizing and its border for moving. '
      + 'With Comment, press an existing pin to select it, drag it to move it, or press it twice to write its comment. '
      + 'Press Enter for the selected annotation, or Escape to step back.',
  );
  overlay.classList.add('dude-review-overlay');

  frame.append(img, overlay);
  root.append(css, frame);
  container.append(root);

  /** @returns {EditorPalette} */
  function resolvePalette() {
    const computed = getComputedStyle(container);
    const tokens = {
      stroke: 'colorPaletteRedBorder2',
      background: 'colorNeutralBackground1',
      foreground: 'colorNeutralForeground1',
      highlightFill: 'colorPaletteYellowBackground2',
      highlightStroke: 'colorPaletteYellowBorder2',
      selection: 'colorBrandStroke1',
      fontFamily: 'fontFamilyBase',
    };
    const probe = document.createElement('span');
    probe.hidden = true;
    root.append(probe);
    try {
      /** @type {Record<string, string>} */
      const resolved = {};
      for (const [key, token] of Object.entries(tokens)) {
        const raw = computed.getPropertyValue(`--${token}`).trim();
        const normalized = key === 'fontFamily'
          ? resolveFontFamily(probe, raw)
          : resolveSrgb(probe, raw);
        resolved[key] = normalized || DEFAULT_PALETTE[/** @type {keyof typeof DEFAULT_PALETTE} */ (key)];
      }
      return /** @type {EditorPalette} */ (resolved);
    } finally {
      probe.remove();
    }
  }

  function updateFrameSize() {
    if (!ready || !naturalWidth || !naturalHeight || disposed) return;
    const stageWidth = root.clientWidth;
    displayScale = stageWidth > 0 ? Math.min(1, stageWidth / naturalWidth) : 1;
    frame.style.width = `${Math.max(1, naturalWidth * displayScale)}px`;
    frame.style.height = `${Math.max(1, naturalHeight * displayScale)}px`;
  }

  /** @returns {ImageEditorState} */
  function getState() {
    if (!store) {
      return {
        ready: false,
        error: lastError ? { ...lastError } : null,
        tool: initialTool,
        annotations: [],
        selectedId: null,
        caret: null,
        dirty: false,
        canUndo: false,
        canRedo: false,
        naturalWidth,
        naturalHeight,
      };
    }
    return store.getState({ ready, error: lastError });
  }

  function emit() {
    if (!disposed) onChange(getState());
  }

  /** @param {string} text @param {boolean} [error] @param {string | null} [code] */
  function message(text, error = false, code = null) {
    if (disposed) return;
    if (error) lastError = { code, message: text };
    onMessage({ message: text, error, code });
    emit();
  }

  /** @param {any} error */
  function reportError(error) {
    if (disposed) return;
    const code = typeof error?.code === 'string' ? error.code : 'image_invalid_input';
    const text = error?.message || MESSAGES[/** @type {keyof typeof MESSAGES} */ (code)] || MESSAGES.image_invalid_input;
    message(text, true, code);
  }

  /** @returns {ImageAnnotation[]} */
  function liveAnnotations() {
    if (!store) return [];
    const committed = store.getState().annotations;
    if (!drag?.preview) return committed;
    return committed.map((a) => (a.id === drag?.preview?.id ? drag.preview : a));
  }

  /** @param {PointerEvent} event */
  function withinOverlay(event) {
    const r = overlay.getBoundingClientRect();
    return r.width > 0 && r.height > 0
      && event.clientX >= r.left && event.clientX <= r.right
      && event.clientY >= r.top && event.clientY <= r.bottom;
  }

  /** @param {PointerEvent} event */
  function pointFor(event) {
    const r = overlay.getBoundingClientRect();
    if (!r.width || !r.height) return { x: 0, y: 0 };
    return {
      x: clamp(Math.round(((event.clientX - r.left) * naturalWidth) / r.width), 0, naturalWidth),
      y: clamp(Math.round(((event.clientY - r.top) * naturalHeight) / r.height), 0, naturalHeight),
    };
  }

  function toleranceScale() {
    const r = overlay.getBoundingClientRect();
    const scale = r.width > 0 && naturalWidth > 0 ? r.width / naturalWidth : displayScale;
    return scale > 0 && scale < 1 ? 1 / scale : 1;
  }

  function refreshAction() {
    let action = null;
    if (drag && (drag.kind === 'move' || drag.kind === 'resize')) {
      const held = drag.preview ?? liveAnnotations().find((a) => a.id === drag?.id);
      action = drag.kind === 'move'
        ? 'move'
        : held && drag.handle ? cursorForHandle(held, drag.handle) : null;
    } else if (hovered && !drag && !draft && ready && !disposed && store && withinOverlay(hovered)) {
      const s = store.getState();
      const k = toleranceScale();
      action = classifyImageTarget({
        annotations: s.annotations,
        selectedId: s.selectedId,
        tool: s.tool,
        point: pointFor(hovered),
        width: naturalWidth,
        height: naturalHeight,
        tolerance: 8 * k,
        handleTolerance: 9 * k,
      }).cursor;
    }
    if (action) overlay.dataset.action = action;
    else delete overlay.dataset.action;
  }

  function render() {
    const current = getState();
    overlay.dataset.tool = current.tool;
    refreshAction();
    if (!ready || !naturalWidth || !naturalHeight || disposed) {
      overlay.replaceChildren();
      return;
    }
    const palette = resolvePalette();
    const clip = imageClip(naturalWidth, naturalHeight);
    overlay.setAttribute('viewBox', `0 0 ${naturalWidth} ${naturalHeight}`);

    const defs = el('defs');
    const clipId = 'dude-image-editor-live-clip';
    const clipPath = el('clipPath', { id: clipId });
    clipPath.append(el('rect', { x: 0, y: 0, width: naturalWidth, height: naturalHeight }));
    defs.append(clipPath);

    const marksLayer = el('g', { 'clip-path': `url(#${clipId})` });
    const list = numberedAnnotations(liveAnnotations());
    let nextVisibleIndex = 0;
    for (const entry of list) {
      if (entry.annotation.tool === 'redact') continue;
      marksLayer.append(renderAnnotation(entry.annotation, entry.visibleIndex, palette, clip));
      nextVisibleIndex = entry.visibleIndex + 1;
    }
    if (draft && draft.tool !== 'redact') {
      marksLayer.append(renderAnnotation(draft, nextVisibleIndex, palette, clip));
    }
    for (const entry of list) {
      if (entry.annotation.tool !== 'redact') continue;
      marksLayer.append(renderRedactSvg(entry.annotation));
    }
    if (draft && draft.tool === 'redact') {
      marksLayer.append(renderRedactSvg(draft));
    }

    const selectionLayer = el('g', { 'clip-path': `url(#${clipId})` });
    const selected = list.find((entry) => entry.annotation.id === current.selectedId)?.annotation ?? null;
    if (selected) {
      selectionLayer.append(renderSelection(selected, palette));
    }

    overlay.replaceChildren(defs, marksLayer, selectionLayer);
  }

  function cancelDrag() {
    if (!drag && !draft) return false;
    lastPress = null;
    const pointerId = drag?.pointerId;
    drag = null;
    draft = null;
    if (pointerId !== undefined && overlay.hasPointerCapture?.(pointerId)) {
      overlay.releasePointerCapture(pointerId);
    }
    render();
    emit();
    return true;
  }

  /** @param {string} id */
  function revealAnnotation(id) {
    if (!store) return;
    const list = numberedAnnotations(store.getState().annotations);
    const found = list.find((entry) => entry.annotation.id === id);
    if (!found) return;
    if (store.getState().selectedId !== id) {
      store.command({ type: 'select', id });
      render();
    }
    if (found.annotation.tool === 'redact') {
      message('Redaction opened in Comments and geometry.', false, 'image_geometry_open');
    } else {
      message(`Annotation ${found.number} opened in Comments.`, false, 'image_comment_open');
    }
  }

  /** @param {string | null} id @param {{ x: number, y: number }} p @param {PointerEvent} event */
  function doublePressed(id, p, event) {
    const previous = lastPress;
    lastPress = id ? { id, at: event.timeStamp, x: p.x, y: p.y } : null;
    const maxDistance = 4 * toleranceScale();
    return Boolean(
      id
      && previous
      && previous.id === id
      && event.timeStamp - previous.at <= 500
      && Math.hypot(p.x - previous.x, p.y - previous.y) <= maxDistance,
    );
  }

  /** @param {PointerEvent} event */
  function pointerDown(event) {
    if (disposed || !ready || !store || event.button !== 0 || !event.isPrimary) return;
    if (!withinOverlay(event)) {
      if (store.getState().tool !== 'select') {
        message(MESSAGES.image_drawing_outside, true, 'image_drawing_outside');
      }
      return;
    }
    overlay.focus({ preventScroll: true });
    const p = pointFor(event);
    hovered = event;
    const s = store.getState();
    const k = toleranceScale();
    const target = classifyImageTarget({
      annotations: s.annotations,
      selectedId: s.selectedId,
      tool: s.tool,
      point: p,
      width: naturalWidth,
      height: naturalHeight,
      tolerance: 8 * k,
      handleTolerance: 9 * k,
    });
    const doubled = doublePressed(target.kind === 'move' ? target.id : null, p, event);

    if (target.kind === 'none') {
      if (s.selectedId !== null) {
        store.command({ type: 'select', id: null });
        lastError = null;
        render();
        emit();
      }
      return;
    }

    if ((target.kind === 'move' || target.kind === 'resize') && target.id) {
      const origin = s.annotations.find((a) => a.id === target.id);
      if (!origin) return;
      const selectionChanged = s.selectedId !== target.id;
      if (selectionChanged) store.command({ type: 'select', id: target.id });
      drag = {
        kind: target.kind,
        pointerId: event.pointerId,
        start: p,
        id: target.id,
        handle: target.handle ?? undefined,
        origin: clone(origin),
        preview: clone(origin),
        doubled,
        manipulated: false,
      };
    } else if (target.kind === 'place') {
      draft = { id: 'draft', tool: 'comment', x1: p.x, y1: p.y, x2: p.x, y2: p.y, comment: '' };
      drag = {
        kind: 'place',
        pointerId: event.pointerId,
        start: p,
      };
    } else if (isCreatableTool(s.tool)) {
      // Preserve Review's ZoomIt order for arrows: head anchors at press (x2, y2), tail follows drag (x1, y1).
      draft = { id: 'draft', tool: s.tool, x1: p.x, y1: p.y, x2: p.x, y2: p.y, comment: '' };
      drag = {
        kind: 'create',
        pointerId: event.pointerId,
        start: p,
        tail: s.tool === 'arrow',
      };
    } else {
      return;
    }

    event.preventDefault();
    try { overlay.setPointerCapture?.(event.pointerId); }
    catch { /* pointer capture is optional for synthetic events */ }
    lastError = null;
    render();
    emit();
  }

  /** @param {PointerEvent} event */
  function pointerMove(event) {
    if (disposed || !ready || !store) return;
    hovered = event;
    if (!drag || drag.pointerId !== event.pointerId) {
      refreshAction();
      return;
    }
    let p = pointFor(event);
    if (drag.kind === 'create' && draft) {
      if (event.shiftKey) {
        const constrained = SEGMENT_TOOLS.has(draft.tool)
          ? constrainSegment(drag.start, p)
          : constrainBox(drag.start, p);
        p = {
          x: clamp(Math.round(constrained.x), 0, naturalWidth),
          y: clamp(Math.round(constrained.y), 0, naturalHeight),
        };
      }
      if (drag.tail) {
        draft.x1 = p.x;
        draft.y1 = p.y;
      } else {
        draft.x2 = p.x;
        draft.y2 = p.y;
      }
    } else if (drag.kind === 'place' && draft) {
      draft.x1 = p.x;
      draft.y1 = p.y;
      draft.x2 = p.x;
      draft.y2 = p.y;
    } else if ((drag.kind === 'move' || drag.kind === 'resize') && drag.origin) {
      const next = clone(drag.origin);
      if (drag.kind === 'move') {
        const b = bounds(drag.origin);
        const dx = clamp(p.x - drag.start.x, -b.x, naturalWidth - (b.x + b.width));
        const dy = clamp(p.y - drag.start.y, -b.y, naturalHeight - (b.y + b.height));
        moveBy(next, dx, dy);
      } else if (drag.handle) {
        resizeBy(next, drag.handle, p);
        next.x1 = clamp(next.x1, 0, naturalWidth);
        next.y1 = clamp(next.y1, 0, naturalHeight);
        next.x2 = clamp(next.x2, 0, naturalWidth);
        next.y2 = clamp(next.y2, 0, naturalHeight);
      }
      drag.preview = next;
      if (!drag.manipulated && (
        next.x1 !== drag.origin.x1 || next.y1 !== drag.origin.y1
        || next.x2 !== drag.origin.x2 || next.y2 !== drag.origin.y2
      )) {
        drag.manipulated = true;
      }
    }
    render();
  }

  /** @param {PointerEvent} event */
  function pointerUp(event) {
    if (!drag || drag.pointerId !== event.pointerId || !store) return;
    const current = drag;
    const pendingDraft = draft;
    drag = null;
    draft = null;
    if (current.manipulated) lastPress = null;
    if (overlay.hasPointerCapture?.(event.pointerId)) {
      overlay.releasePointerCapture(event.pointerId);
    }
    try {
      if (current.kind === 'create' && pendingDraft) {
        if (meetsMinimumSize(pendingDraft)) {
          const added = store.addAnnotation({
            tool: pendingDraft.tool,
            x1: pendingDraft.x1,
            y1: pendingDraft.y1,
            x2: pendingDraft.x2,
            y2: pendingDraft.y2,
            comment: '',
          });
          lastError = null;
          render();
          message(
            added.tool === 'redact'
              ? 'Redaction added. The tool stays selected.'
              : `${added.tool} added. The drawing tool stays selected.`,
          );
          return;
        }
      } else if (current.kind === 'place' && pendingDraft) {
        store.addAnnotation({
          tool: 'comment',
          x1: pendingDraft.x1,
          y1: pendingDraft.y1,
          x2: pendingDraft.x1,
          y2: pendingDraft.y1,
          comment: '',
        });
        lastError = null;
        render();
        message('Comment marker added.', false, 'image_comment_added');
        return;
      } else if ((current.kind === 'move' || current.kind === 'resize') && current.id && current.preview) {
        if (meetsMinimumSize(current.preview)) {
          const changed = store.commitGeometry(current.id, current.preview);
          if (!changed && current.doubled && !current.manipulated) {
            lastError = null;
            render();
            revealAnnotation(current.id);
            return;
          }
        }
      }
    } catch (error) {
      reportError(error);
    }
    render();
    emit();
  }

  /** @param {any} action @returns {ImageEditorState} */
  function command(action) {
    try {
      requireValue(!disposed);
      requireValue(action && typeof action === 'object' && !Array.isArray(action));
      if (!ready || !store) {
        if (action.type === 'tool') {
          requireValue(IMAGE_TOOLS.includes(action.tool));
          initialTool = action.tool;
          overlay.dataset.tool = initialTool;
          emit();
          return getState();
        }
        fail('image_not_ready');
      }
      if (['tool', 'addAtCenter', 'edit', 'delete', 'undo', 'redo'].includes(action.type)) {
        cancelDrag();
      }
      const next = store.command(action);
      lastError = null;
      render();
      emit();
      return next;
    } catch (error) {
      reportError(error);
      throw error;
    }
  }

  /** @param {KeyboardEvent} event */
  function handleKeyDown(event) {
    if (event.defaultPrevented || disposed) return;
    const targetEl = /** @type {HTMLElement | null} */ (event.target instanceof Element ? event.target : null);
    if (targetEl?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="combobox"]')) {
      return;
    }

    const code = /^Key[A-Z]$/.test(event.code)
      ? event.code
      : event.key?.length === 1 ? `Key${event.key.toUpperCase()}` : event.code || event.key;

    if ((event.ctrlKey || event.metaKey) && !event.altKey && code === 'KeyZ') {
      if (!ready) return;
      event.preventDefault();
      try { command({ type: event.shiftKey ? 'redo' : 'undo' }); } catch { /* reported via onMessage */ }
      return;
    }
    if ((event.ctrlKey || event.metaKey) && !event.altKey && code === 'KeyY') {
      if (!ready) return;
      event.preventDefault();
      try { command({ type: 'redo' }); } catch { /* reported via onMessage */ }
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      const step = resolveEscapeStep({ hasDrag: Boolean(drag || draft), tool: getState().tool });
      if (step === 'cancel_drag') cancelDrag();
      else if (step === 'select_tool') {
        try { command({ type: 'tool', tool: 'select' }); } catch { /* reported via onMessage */ }
      } else {
        onRequestClose();
      }
      return;
    }

    if (!ready || !store) return;

    if ((event.key === 'Delete' || event.key === 'Backspace') && store.getState().selectedId) {
      event.preventDefault();
      try { command({ type: 'delete', id: store.getState().selectedId }); } catch { /* reported via onMessage */ }
      return;
    }

    if (targetEl?.closest?.('button,[role="listbox"],[role="option"],[role="menuitem"]')) return;

    if (Object.hasOwn(IMAGE_SHORTCUTS, code)) {
      event.preventDefault();
      try { command({ type: 'tool', tool: IMAGE_SHORTCUTS[code] }); } catch { /* reported via onMessage */ }
      return;
    }

    if (event.key === 'Enter' && event.target === overlay && store.getState().selectedId) {
      event.preventDefault();
      revealAnnotation(store.getState().selectedId);
    }
  }

  /**
   * Composite full-resolution raster image on an offscreen `<canvas>`:
   * 1. Source raster pixels at `(0, 0, naturalWidth, naturalHeight)`.
   * 2. Non-redact SVG annotations rendered via untouched `./shapes.mjs`.
   * 3. Opaque `#14161a` `redact` rectangles painted directly onto the pixel
   *    buffer at integer-aligned `Math.floor`/`Math.ceil` bounds (zero alpha blending).
   * 4. Conditional numbered comment legend strip below the image only when at
   *    least one non-redact annotation has non-empty trimmed comment text.
   * 5. `image/png` -> `image/webp` (`0.92`) -> `image/jpeg` (`0.92`) `<= maxBytes`.
   *
   * @param {{ maxBytes?: number }} [options]
   * @returns {Promise<{ blob: Blob, mime: 'image/png' | 'image/webp' | 'image/jpeg' }>}
   */
  async function exportImage(options = {}) {
    requireValue(!disposed);
    if (!ready || !store || !naturalWidth || !naturalHeight) fail('image_not_ready');
    const maxBytes = options?.maxBytes ?? MAX_EXPORT_BYTES;
    requireValue(Number.isFinite(maxBytes) && maxBytes > 0);

    cancelDrag();
    const annotations = store.getState().annotations;
    const palette = resolvePalette();

    const measureCanvas = document.createElement('canvas');
    const measureCtx = measureCanvas.getContext('2d');
    if (!measureCtx) fail('export_failed');
    measureCtx.font = `${LEGEND_STYLE.fontSize}px ${palette.fontFamily}`;
    const legend = layoutCommentLegend(annotations, naturalWidth, (text) => measureCtx.measureText(text).width);

    const canvas = document.createElement('canvas');
    canvas.width = naturalWidth;
    canvas.height = naturalHeight + legend.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) fail('export_failed');

    // 1. Source image at natural resolution.
    ctx.drawImage(img, 0, 0, naturalWidth, naturalHeight);

    // 2. Non-redact annotations composited via untouched shapes.mjs.
    if (annotations.some((a) => a.tool !== 'redact')) {
      const svg = buildNonRedactExportSvg(annotations, naturalWidth, naturalHeight, palette);
      const serialized = new XMLSerializer().serializeToString(svg);
      const url = URL.createObjectURL(new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' }));
      try {
        const layer = await loadSvgImage(url);
        ctx.drawImage(layer, 0, 0, naturalWidth, naturalHeight);
      } finally {
        URL.revokeObjectURL(url);
      }
    }

    // 3. Opaque redactions painted last at integer-aligned bounds directly onto pixels.
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = REDACT_FILL;
    for (const a of annotations) {
      if (a.tool !== 'redact') continue;
      const rect = redactPixelBounds(a, naturalWidth, naturalHeight);
      if (rect.width > 0 && rect.height > 0) {
        ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
      }
    }
    ctx.restore();

    // 4. Conditional numbered comment legend strip below the image.
    if (legend.height > 0) {
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = LEGEND_STYLE.background;
      ctx.fillRect(0, naturalHeight, naturalWidth, legend.height);
      ctx.fillStyle = LEGEND_STYLE.border;
      ctx.fillRect(0, naturalHeight, naturalWidth, LEGEND_STYLE.borderHeight);
      ctx.fillStyle = LEGEND_STYLE.foreground;
      ctx.font = `${LEGEND_STYLE.fontSize}px ${palette.fontFamily}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      const firstBaseline = naturalHeight + LEGEND_STYLE.borderHeight + LEGEND_STYLE.paddingY + LEGEND_STYLE.baselineOffset;
      for (let i = 0; i < legend.lines.length; i += 1) {
        const line = legend.lines[i];
        ctx.fillText(line.text, line.x, firstBaseline + i * LEGEND_STYLE.lineHeight);
      }
      ctx.restore();
    }

    // 5. Encode PNG -> WebP (0.92) -> JPEG (0.92) within maxBytes.
    return encodeWithFallback(
      (mime, quality) => new Promise((resolve) => {
        canvas.toBlob((blob) => resolve(blob), mime, quality);
      }),
      maxBytes,
    );
  }

  function dispose() {
    if (disposed) return;
    cancelDrag();
    disposed = true;
    lifetime.abort();
    observer?.disconnect();
    img.src = '';
    root.remove();
  }

  window.addEventListener('blur', cancelDrag, events);
  container.addEventListener('keydown', handleKeyDown, events);
  overlay.addEventListener('blur', cancelDrag, events);
  overlay.addEventListener('pointerdown', pointerDown, events);
  overlay.addEventListener('pointermove', pointerMove, events);
  overlay.addEventListener('pointerleave', () => { hovered = null; refreshAction(); }, events);
  overlay.addEventListener('pointerup', pointerUp, events);
  overlay.addEventListener('pointercancel', cancelDrag, events);

  const observer = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => {
      if (!disposed && ready) {
        updateFrameSize();
        refreshAction();
      }
    })
    : null;
  observer?.observe(root);

  img.addEventListener('load', () => {
    if (disposed) return;
    if (!(img.naturalWidth > 0 && img.naturalHeight > 0)) {
      message(MESSAGES.image_load_failed, true, 'image_load_failed');
      return;
    }
    naturalWidth = img.naturalWidth;
    naturalHeight = img.naturalHeight;
    store = createImageEditorStore({ width: naturalWidth, height: naturalHeight });
    if (initialTool !== 'select') store.command({ type: 'tool', tool: initialTool });
    ready = true;
    lastError = null;
    updateFrameSize();
    render();
    emit();
  }, events);

  img.addEventListener('error', () => {
    if (disposed) return;
    ready = false;
    message(MESSAGES.image_load_failed, true, 'image_load_failed');
  }, events);

  overlay.dataset.tool = initialTool;
  img.src = resolvedUrl;
  emit();

  return { getState, command, handleKeyDown, exportImage, dispose };
}
