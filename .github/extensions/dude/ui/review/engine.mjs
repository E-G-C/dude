// Annotation/history/keyboard fragments adapted from Sharpie.
// Copyright (c) 2026 Enrique Gonzalez. MIT; see NOTICE.txt.
import {
  TOOLS, BOX_TOOLS, SEGMENT_TOOLS, bounds, handlesFor, hitTest, hitBoundary, cursorForHandle, withinClip, moveBy,
  resizeBy, constrainBox, constrainSegment, probePoint, anchorMatches, insideClip, clipHidesAnchor, paintClip,
} from './geometry.mjs';
import {
  PAUSE_REASONS, SKIPPED_ACTIONS, TRACE_STEPS, UNSUPPORTED_REASONS, validScrolls, validTrace,
} from './inspector.mjs';
import { el, markerSvg, renderAnnotation, renderSelection } from './shapes.mjs';
export { rememberCaret, restoreCaret } from './panel.mjs';

const clone = value => structuredClone(value);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const encoded = (value, indent) => new TextEncoder().encode(JSON.stringify(value, null, indent)).length;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
/** The same limits as `REVIEW_LIMITS` in lib/review/data.mjs, less what a saved file adds around the draft. */
const SCREENS = 8, MARKS = 300, IMAGE_SIDE = 4096, DRAFT_BYTES = 508 * 1024;
const SHORTCUTS = Object.freeze({ KeyV: 'select', KeyC: 'comment', KeyB: 'box',
  KeyO: 'circle', KeyA: 'arrow', KeyL: 'line', KeyH: 'highlight' });
const ARROWS = Object.freeze({ ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] });
const MESSAGES = Object.freeze({
  // Three different conditions refuse the same work, so each names its own
  // cause. The inspector's readiness refusal is the only one that is loading.
  review_not_ready: 'The mock has not settled. Wait for its fonts, images, animations, and layout.',
  review_frame_unresponsive: 'The mock did not answer in time. Keep it visible on screen, then try again.',
  review_view_unsettled: 'The mock kept changing while its view was read. Your markup is retained; try again.',
  review_unavailable: 'The review is unavailable. Your markup stays in this tab.',
  review_anchor_invalid: 'Choose one visible, unique element. Changed anchors are not retargeted.',
  review_element_too_large: 'Choose a smaller element to capture its text and styles.',
  review_document_too_large: 'This document exceeds the bounded review size.',
  review_transient_unsupported: 'This view contains something that a fresh capture cannot verify.',
  review_source_changed: 'The mock or its source changed. Your markup is retained, but cannot be sent. Ask for a new review.',
  review_capture_mismatch: 'Review could not recreate this screen from your steps, so nothing was locked. Timers, random content, or effects that need the pointer can cause this. You are still in Play.',
  review_screen_limit: 'Eight screens is the limit. Remove a screen, or use Retake to replace one with this view.',
  review_mark_limit: 'This review already has 300 marks, the limit. Delete a mark to add another.',
  review_label_invalid: 'That name cannot be used.',
  review_restarted: 'The mock reloaded, left its page, or stopped answering, so Play started again from the beginning. Your screens and notes are unchanged.',
  review_outside_viewport: 'Keep all annotations inside the reviewed viewport before sending.',
  review_drawing_outside: 'Annotation not added. Draw fully inside the visible review area, away from its edges.',
  review_invalid_input: 'That annotation change is invalid.',
  review_historical: 'This is saved evidence, not a live review or permission to send.',
  review_conflict: 'Working markup changed elsewhere. Reopen the review before saving again.',
  review_busy: 'Finish the current annotation or screen before sending.',
  already_consumed: 'This request is no longer waiting. A seal does not mean feedback was delivered.',
  provider_unavailable: 'The provider is unavailable. Nothing will be resent automatically.',
});
const TOO_MANY_STEPS = `This view took more than ${TRACE_STEPS} steps, so it cannot be recreated. Start again from fewer steps.`;

const refusal = (code, message = MESSAGES[code] ?? code, details = {}) => Object.assign(new Error(message), { code, ...details });
function fail(...args) { throw refusal(...args); }
function requireValue(value) { if (!value) fail('review_invalid_input'); }
/** Work that a newer action, Back, or a closed frame has overtaken. It ends without a word. */
const superseded = () => refusal('review_superseded', 'Review view superseded.');
/** The mock's own words never reach a message: a reason is one of the listed keys, and its text is fixed. */
function explained(code, reason) {
  if (!Object.hasOwn(MESSAGES, code) || reason !== undefined
    && !Object.hasOwn(UNSUPPORTED_REASONS, reason) && !Object.hasOwn(PAUSE_REASONS, reason)) return refusal('review_unavailable');
  if (reason === undefined) return refusal(code);
  return refusal(code, PAUSE_REASONS[reason] ?? `${MESSAGES[code]} ${UNSUPPORTED_REASONS[reason]}`, { reason });
}
/** Calls back after `ms` on screen. A hidden window gets no animation frames, and WebKit suspends the mock with it. */
function onScreen(ms, late) {
  let left = ms, last = performance.now(), request = requestAnimationFrame(function tick() {
    const now = performance.now();
    left -= Math.min(now - last, 100); last = now;
    if (left > 0) request = requestAnimationFrame(tick); else late();
  });
  return () => cancelAnimationFrame(request);
}
const shown = ms => new Promise(resolve => { onScreen(ms, resolve); });

let paintContext = null;
/**
 * Any CSS color the document accepts, resolved by the browser and written as
 * explicit sRGB: `rgb(r, g, b)`, or `rgba(r, g, b, a)` while it is translucent.
 * Null when the value is not a color.
 */
function srgb(probe, value) {
  probe.style.color = '';
  probe.style.color = value;
  if (!probe.style.color) return null;
  const text = getComputedStyle(probe).color;
  const alpha = part => (part === undefined ? 1 : part.endsWith('%') ? parseFloat(part) / 100 : Number(part));
  let color = null;
  let match = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(text);
  if (match) color = [+match[1], +match[2], +match[3], alpha(match[4])];
  match = !color && /^color\(srgb\s+([-\d.e]+)\s+([-\d.e]+)\s+([-\d.e]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/.exec(text);
  if (match) color = [match[1] * 255, match[2] * 255, match[3] * 255, alpha(match[4])];
  if (!color) {
    // Other color spaces are painted once and read back in sRGB.
    paintContext ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    paintContext.clearRect(0, 0, 1, 1);
    paintContext.fillStyle = '#000';
    paintContext.fillStyle = text;
    paintContext.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = paintContext.getImageData(0, 0, 1, 1).data;
    color = [r, g, b, a / 255];
  }
  const [r, g, b] = color.slice(0, 3).map(channel => Math.min(255, Math.max(0, Math.round(channel))));
  const a = Math.min(1, Math.max(0, Math.round(color[3] * 1000) / 1000));
  return a >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${a})`;
}
/**
 * A font list in the browser's own spelling. One longer than the saved
 * palette holds loses whole families from its end; the first ones still apply.
 */
function fontList(probe, value) {
  probe.style.fontFamily = '';
  probe.style.fontFamily = value;
  if (!probe.style.fontFamily) return null;
  let list = getComputedStyle(probe).fontFamily.trim();
  while (list.length > 256 && list.includes(',')) list = list.slice(0, list.lastIndexOf(',')).trim();
  return list && list.length <= 256 && !/[<>{};\\]/.test(list) ? list : null;
}
/** Why no image can be captured, as one or two sentences. */
function captureReason({ reason, detail }) {
  if (reason === 'review_browser_missing') return 'No supported browser was found for image capture.';
  const stages = {
    launch: 'A browser was found, but it could not be launched for capture.',
    pipe_read: 'The capture browser response pipe failed.',
    pipe_write: 'The capture browser command pipe failed.',
    protocol: 'The capture browser returned an invalid or failed protocol response.',
    child_exit: 'The capture browser exited before the operation completed.',
    command_timeout: 'The capture browser did not answer a command before its deadline.',
    cleanup: 'Cleanup of the capture browser or its temporary profile could not be confirmed.',
  };
  const text = Object.hasOwn(stages, detail?.stage) ? stages[detail.stage]
    : reason === 'review_capture_timeout' ? 'Image capture timed out; the failure stage is unknown.' : 'Image capture is unavailable; the failure stage is unknown.';
  return detail?.cleanupUncertain === true && detail.stage !== 'cleanup' ? `${text} ${stages.cleanup}` : text;
}
/** What can still come right by itself while a page settles. */
const PASSING = Object.freeze(['review_not_ready', 'review_frame_unresponsive', 'review_view_unsettled',
  'review_capture_mismatch', 'review_anchor_invalid']);
const isHash = value => typeof value === 'string' && /^sha256:[a-f0-9]{64}$/.test(value);
const offsets = ({ viewport, scrolls }) => [viewport.scrollX, viewport.scrollY, scrolls];
/** Everything that a return to a saved screen must find again. */
const saved = ({ view, stateRevision }) => ({ at: view, stateRevision, signature: view.signature });

/**
 * The workspace mounts this in its drawing container after POST review/open. Fluent owns
 * toolbar/picker/list/fields/status/return/send. No widgets or private authority
 * are placed in the mock. The caller retains requestHandle; files never do.
 *
 * In Play the reviewer uses the mock, and its bridge records what they do. In
 * Pause one locked screen is shown under the marks. A screen is only ever shown
 * in a fresh copy of the mock that repeated its steps and was proven equal; the
 * frame before it stays in place until then, so a refusal changes nothing.
 *
 * update({active,theme,requestHandle,revision,preview,unavailable}) invalidates,
 * never retargets. Inactive != disposed.
 * command is closed: play/pause/restart/tool/snapshot/rename/remove/retake, select/reveal/
 * element/addComment/addAtCenter/edit/delete/undo/redo/caret, notes/save/seal.
 * Coordinates are document CSS pixels.
 * seal returns a response for the EXISTING needs-you/respond route; it does not
 * send, approve, infer delivery, or clear markup. The shell owns that receipt.
 * handleKeyDown may also be attached to the surrounding Fluent review section.
 */
export function mountReview(container, { review, requestHandle, revision, theme, onChange = () => {}, onMessage = () => {} }) {
  requireValue(container instanceof HTMLElement && Array.isArray(review?.working?.snapshots) && typeof requestHandle === 'string'
    && typeof revision === 'string' && ['light', 'dark'].includes(theme)
    && review.framePath?.startsWith(`/review-source/${review.submissionId}/`));
  const identity = { requestHandle, revision, preview: clone(review.preview) };
  const lifetime = new AbortController();
  // It opens in Play, where nothing is selected.
  const state = { ...clone(review.working), selectedId: null, caret: null };
  let workingRevision = review.workingRevision, changeRevision = 0, savedRevision = 0;
  let active = true, disposed = false, status = review.status, editable = review.editable;
  /**
   * Stale work is kept, but not changed or sent. `broken` is for good: the source or its owner is another one.
   * `apart` lasts only while a locked screen has another theme, palette, or display scale than the app has now.
   */
  let broken = false, apart = false, stale = false, staleReason = null;
  let saving = null, saveTimer = null, saveError = null, savedDraft = clone(review.working);
  let sealing = false, lastError = null, blocker = null;
  /** The shown frame, and whether its bridge listens. */
  let frame = null, ready = false, opening = null;
  /** The locked screen that is shown, which is what Pause means, and the one that Play last left. */
  let activeId = null, leftId = null;
  /** The change of screen under way, with the fresh copy it prepares. */
  let task = null;
  /** How far this Play has come. A hint from the mock's bridge for the buttons; Pause asks for the facts. */
  let live = null;
  /** What the shown screen's marks point at, what its picker offers, and whether it has changed by itself. */
  let anchors = new Map(), targets = [], target = null, drifted = false;
  let drag = null, draft = null, moving = null, placing = 0, placements = Promise.resolve();
  let lastPress = null, hovered = null, lastFocus = null, checking = null, checkTimer = null, nudge = null, pressing = false;
  const histories = new Map();

  const root = document.createElement('div');
  root.className = 'dude-review-engine';
  root.tabIndex = 0;
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', 'Review viewport');
  root.setAttribute('aria-description', 'Use arrow keys to pan when the panel is smaller than the locked screen.');
  const css = document.createElement('link');
  css.rel = 'stylesheet'; css.href = '/review/styles.css';
  const stage = document.createElement('div');
  stage.className = 'dude-review-frame';
  const overlay = el('svg', { tabindex: 0, role: 'group' });
  overlay.setAttribute('aria-description', 'With the Select tool, double-click an annotation or its number to write its comment. With a drawing tool, the selected annotation keeps its handles for resizing and its border for moving, and two presses on that border write its comment. With the Comment tool, press a pin you already placed to select it, drag it to move it, and press it twice to write its comment, while a press anywhere else places another pin. Enter does the same for the selected annotation. Arrow keys move it, and with Shift they resize a box, circle, or highlight.');
  overlay.classList.add('dude-review-overlay');
  stage.append(overlay); root.append(css, stage); container.append(root);

  // ---- Screens and what the workspace sees of them ----

  const screenOf = id => state.snapshots.find(s => s.id === id) ?? null;
  const screen = () => screenOf(activeId);
  const viewport = () => screen().view.viewport;
  const markCount = () => state.snapshots.reduce((n, s) => n + s.annotations.length, 0);
  /** A screen in a sentence: its label, and its position when another one shares it. */
  function nameOf(id) {
    const index = state.snapshots.findIndex(s => s.id === id), { label } = state.snapshots[index];
    return state.snapshots.some((s, i) => i !== index && s.label === label) ? `${label} (screen ${index + 1})` : label;
  }
  const freeLabel = (except = null) => [...'ABCDEFGH'].map(letter => `Screen ${letter}`)
    .find(label => !state.snapshots.some(s => s.id !== except && s.label === label));
  const history = () => histories.get(activeId) ?? histories.set(activeId, { past: [], future: [] }).get(activeId);

  function colors() {
    const computed = getComputedStyle(container);
    const keys = { stroke: 'colorPaletteRedBorder2', background: 'colorNeutralBackground1',
      foreground: 'colorNeutralForeground1', highlightFill: 'colorPaletteYellowBackground2',
      highlightStroke: 'colorPaletteYellowBorder2', selection: 'colorBrandStroke1', fontFamily: 'fontFamilyBase' };
    const result = Object.fromEntries(Object.entries(keys).map(([k, token]) => [k, computed.getPropertyValue(`--${token}`).trim()]));
    requireValue(Object.values(result).every(Boolean));
    return normalPalette(result);
  }
  /**
   * Saved and captured palettes hold explicit sRGB rgb(a) colors and the
   * browser's own font-list spelling, whatever CSS the theme tokens use: a
   * followed app theme supplies var(), color-mix(), and other color forms that
   * the closed saved-palette schema does not accept, and equal colors must
   * compare equal however a token spelled them.
   */
  function normalPalette(palette) {
    const probe = document.createElement('span');
    probe.hidden = true;
    root.append(probe);
    try {
      const result = Object.fromEntries(Object.entries(palette).map(([key, value]) =>
        [key, key === 'fontFamily' ? fontList(probe, value) : srgb(probe, value)]));
      requireValue(Object.values(result).every(Boolean));
      return result;
    } finally {
      probe.remove();
    }
  }
  /**
   * All screens of a draft share one theme, palette, and display scale. When the app's are different, those screens
   * cannot be shown again, so they can only be read or removed. With the last one gone, or the setting back, all goes on.
   */
  function checkSettings() {
    const other = k => state.snapshots.some(s => s.view.viewport[k] !== { theme, deviceScale: devicePixelRatio }[k]);
    const why = !state.snapshots.length ? null : other('theme') ? 'in the other theme' : other('deviceScale') ? 'on a display with another scale'
      : same(state.palette, colors()) ? null : 'with other theme colors';
    if (broken || apart === Boolean(why)) return;
    apart = stale = Boolean(why);
    staleReason = why && `This draft has screens that were locked ${why}. They can be read, but not shown or sent. Change back, or remove them to go on.`;
    if (apart) { supersede(); cancelDrag(); render(); message(staleReason, true, 'review_source_changed'); }
    else { lastError = null; render(); emit(); if (activeId) recheck(); }
  }
  /**
   * Which annotations cannot be shown against the current view, and the anchor
   * clip each survivor answers to. The renderer needs the same clip this check
   * admits the shape against, so a badge cannot leave the region its shape fits.
   *
   * An anchor clip that hides no part of its own target admits nothing and is
   * not carried: the reviewer sees the whole target, so a marker on it answers
   * to the reviewed viewport exactly like a free drawing. Marker footprints
   * only become meaningful once the target is itself partly clipped, and a
   * marker that then leaves the region is hidden by the same predicate that
   * keeps it out of a submission, so hidden and blocking stay one answer.
   */
  function visibility(annotations) {
    const hidden = new Set(), clips = new Map(), { view } = screen(), clip = paintClip(view.viewport);
    for (const a of annotations) {
      if (!insideClip(a, clip)) hidden.add(a.id);
      if (!a.element) continue;
      const current = anchors.get(a.element.selector);
      if (!anchorMatches(a.element, a.scrollBasis, current, view.scrolls) || !current.visible) hidden.add(a.id);
      else if (clipHidesAnchor(current.element.rect, current.clip)) {
        clips.set(a.id, current.clip);
        if (!insideClip(a, current.clip)) hidden.add(a.id);
      }
    }
    return { hidden, clips };
  }
  /** Why the review as a whole waits or has ended, or null. The mock then takes no input, and no screen changes. */
  function off() {
    if (!editable) return refusal('review_historical', status === 'sealed' ? 'This review is sealed and can no longer change.' : undefined);
    if (broken) return refusal('review_source_changed', staleReason);
    if (sealing) return refusal('review_busy', 'Wait until Send has finished.');
    return ready ? null : refusal('review_not_ready', 'The mock is still loading.');
  }
  /** Why Pause cannot start now, or null. Retake takes no new place, so the limit of screens does not stop it. */
  function pauseRefusal(retake = false) {
    const why = off();
    if (why) return why;
    if (apart) return refusal('review_source_changed', staleReason);
    if (live.submitted) return explained('review_transient_unsupported', 'form-submission');
    if (live.steps > TRACE_STEPS) return refusal('review_capture_mismatch', TOO_MANY_STEPS);
    if (!retake && state.snapshots.length >= SCREENS && !returnsTo()) return refusal('review_screen_limit');
    return null;
  }
  const returnsTo = () => (!activeId && live && !live.changed && screenOf(leftId) ? leftId : null);
  /** A Send that failed on one mark fails again until that mark changes. Nothing to clear once it, or its screen, is gone. */
  function blocking() {
    const mark = blocker && screenOf(blocker.snapshotId)?.annotations.find(a => !blocker.annotationId || a.id === blocker.annotationId);
    return mark && (!blocker.annotationId || blocker.at === positionOf(mark)) ? blocker : null;
  }
  const positionOf = a => JSON.stringify([a.x1, a.y1, a.x2, a.y2, a.element?.selector]);
  /** What the last saved draft does not have, in full, so that nothing has to be typed from memory after a conflict. */
  function unsaved() {
    const lines = [], quote = text => `\u201c${text}\u201d`, was = new Map(savedDraft.snapshots.map(s => [s.id, s]));
    for (const s of state.snapshots) {
      const name = nameOf(s.id), prior = was.get(s.id), marks = new Map(prior?.annotations.map(a => [a.id, a]));
      was.delete(s.id);
      if (!prior) lines.push(`${name} is new.`);
      else if (prior.label !== s.label) lines.push(`${name} was called ${quote(prior.label)}.`);
      if (prior && prior.stateRevision + prior.view.signature !== s.stateRevision + s.view.signature) lines.push(`${name} was retaken.`);
      s.annotations.forEach((a, index) => {
        const old = marks.get(a.id), who = `${name}, mark ${index + 1}`;
        const texts = [['comment', ''], ['replacement', 'Replacement '], ['styleNote', 'Style note ']]
          .filter(([k]) => a[k] !== (old?.[k] ?? '')).map(([k, label]) => (a[k] ? label + quote(a[k]) : `${label || 'Comment '}deleted`));
        marks.delete(a.id);
        if (texts.length) lines.push(`${who}: ${texts.join('. ')}`);
        else if (!old) lines.push(`${who}: ${a.tool} without a comment.`);
        else if (positionOf(old) !== positionOf(a)) lines.push(`${who} was moved.`);
      });
      if (marks.size) lines.push(`${name}: ${plural(marks.size, 'mark')} deleted.`);
    }
    for (const s of was.values()) lines.push(`${s.label} was removed.`);
    if (state.notes !== savedDraft.notes) lines.push(`Overall notes: ${state.notes ? quote(state.notes) : 'deleted'}`);
    return lines;
  }

  function getState() {
    const shownScreen = screen(), annotations = shownScreen?.annotations ?? [], why = activeId ? null : pauseRefusal(), wait = off();
    const locked = shownScreen && !drifted && !stale, writes = editable && !stale, past = histories.get(activeId), block = blocking();
    return clone({
      mode: activeId ? 'pause' : 'play', ready, active, drifted, off: wait && { code: wait.code, reason: wait.message },
      pending: task && { action: task.action, tool: task.tool ?? null, snapshotId: task.snapshotId ?? null },
      pause: { available: !activeId && !why && !task, returnsTo: returnsTo(), code: why?.code ?? null, reason: why?.message ?? null },
      activeId, snapshots: state.snapshots.map((s, index) => ({ id: s.id, number: index + 1, label: s.label, name: nameOf(s.id),
        trace: { steps: s.trace.length, clicks: s.trace.filter(e => ['click', 'drag'].includes(e.kind)).length,
          edits: s.trace.filter(e => ['input', 'change'].includes(e.kind)).length, keys: s.trace.filter(e => e.kind === 'key').length },
        width: s.view.viewport.width, height: s.view.viewport.height, annotations: s.annotations })),
      totals: { screens: state.snapshots.length, marks: markCount(), marked: state.snapshots.filter(s => s.annotations.length).length },
      blockers: block ? [{ snapshotId: block.snapshotId, annotationId: block.annotationId, code: block.code, message: block.message }] : [],
      annotations, view: shownScreen?.view ?? null, targets: locked ? targets : [], target: target?.element ?? null,
      hiddenIds: locked ? [...visibility(annotations).hidden] : annotations.map(a => a.id),
      tool: state.tool, selectedId: state.selectedId, caret: state.caret, notes: state.notes, palette: state.palette,
      canUndo: Boolean(locked && writes && past?.past.length), canRedo: Boolean(locked && writes && past?.future.length),
      submissionId: review.submissionId, workingRevision, stale, staleCode: broken ? 'source' : apart ? 'view' : null, staleReason,
      status, editable: writes, canSave: editable && !sealing, canRemove: editable && !broken && !sealing && !task,
      saveError, unsaved: saveError ? unsaved() : [],
      saving: Boolean(saving), sealing, busy: Boolean(drag || placing || task), dirty: changeRevision !== savedRevision,
      capture: review.capture ? { ...review.capture, message: review.capture.available ? null : captureReason(review.capture) } : null, error: lastError,
    });
  }
  function emit() { if (!disposed) onChange(getState()); }
  function message(text, error = false, code = null, { action = null, ...ids } = {}) {
    if (disposed) return;
    if (error) lastError = { code, message: text, action, ...ids };
    onMessage({ message: text, error, code, action, ...ids }); emit();
  }
  function markStale(code = 'review_source_changed', action = null) {
    if (broken) return;
    staleReason = MESSAGES.review_source_changed;
    broken = stale = true; supersede(); clearTimeout(saveTimer); cancelDrag();
    render();
    message(staleReason, true, code, { action });
  }
  /** `action` is the command that failed, `save` for the automatic one too, or null for a gesture or the mock itself. */
  function reportError(error, action = null) {
    if (disposed || lifetime.signal.aborted || error.code === 'review_superseded') return;
    // Only Canvas knows about the source. The engine's own refusal after a theme change can pass again.
    if (error.remote && !broken && ['source_changed', 'owner_unavailable', 'identity_mismatch', 'review_source_changed'].includes(error.code)) {
      markStale(error.code, action); return;
    }
    if (['already_consumed', 'provider_unavailable', 'unknown_request', 'review_historical'].includes(error.code)) end();
    const { snapshotId, annotationId } = error;
    message(error.message || MESSAGES.review_unavailable, true, error.code ?? 'review_unavailable',
      { action, ...(snapshotId ? { snapshotId } : {}), ...(annotationId ? { annotationId } : {}) });
  }
  /** Nobody waits for this review any more, so the mock, the marks, and the cursor stop promising anything. */
  function end(now = 'unavailable') {
    if (editable) supersede();
    editable = false; status = now; clearTimeout(saveTimer); cancelDrag(); render();
  }

  // ---- Frames: one document of the mock each, with a channel of its own ----

  const links = new Set();
  /** A frame and its bridge. What it sends is data about one page, never authority. */
  function connect(iframe) {
    const calls = new Map(), channel = crypto.randomUUID();
    let page = null, lastId = 0, closed = null, arrived;
    const arrival = new Promise((resolve, reject) => { arrived = { resolve, reject }; });
    arrival.catch(() => {});
    const settle = (id, how, value) => { const call = calls.get(id); calls.delete(id); call?.stop(); call?.[how](value); };
    const link = {
      iframe, arrival,
      ask(op, fields = {}, ms = 4000) {
        if (closed) return Promise.reject(closed);
        const id = ++lastId;
        return new Promise((resolve, reject) => {
          calls.set(id, { resolve, reject, stop: onScreen(ms, () => settle(id, 'reject', refusal('review_frame_unresponsive'))) });
          // Opaque sandbox targets require '*'; source+origin+channel are checked on
          // reply. The channel only correlates answers, never a privileged action.
          iframe.contentWindow.postMessage({ type: 'dude-review-query', channel, id, op, ...fields }, '*');
        });
      },
      hear(data) {
        const keys = Object.keys(data).length;
        if (data.type === 'dude-review-page' && keys === 2 && typeof data.page === 'string') {
          if (page === null) { page = data.page; arrived.resolve(); } else if (page !== data.page) reportError(lost(link));
        } else if (data.channel !== channel) return;
        else if (data.type === 'dude-review-changed' && keys === 2) { if (link === frame && activeId) recheck(); }
        else if (data.type === 'dude-review-played' && keys === 5) {
          if (link !== frame || !Number.isSafeInteger(data.steps) || typeof data.changed !== 'boolean' || typeof data.submitted !== 'boolean') return;
          live = { steps: data.steps, changed: data.changed, submitted: data.submitted };
          if (data.changed || data.submitted) keepSize();
          emit();
        } else if (data.type === 'dude-review-result' && calls.has(data.id)) {
          const failed = Object.hasOwn(data, 'error'), reason = Object.hasOwn(data, 'reason');
          if (keys !== (reason ? 5 : 4) || !failed && (reason || !Object.hasOwn(data, 'result')) || encoded(data) > 1024 * 1024) {
            settle(data.id, 'reject', refusal('review_unavailable'));
          } else if (failed) settle(data.id, 'reject', explained(data.error, data.reason));
          else settle(data.id, 'resolve', data.result);
        }
      },
      close(why = superseded()) {
        if (closed) return;
        closed = why; links.delete(link); iframe.remove(); arrived.reject(why);
        for (const id of [...calls.keys()]) settle(id, 'reject', why);
      },
    };
    links.add(link);
    return link;
  }
  /**
   * Loads the mock afresh beneath whatever is shown. Both frames stay visible
   * until the swap, because a browser stalls animations in a hidden one. The mock
   * loads only once its frame has a size, or it could choose its layout at 0 x 0.
   */
  function openFrame({ width, height }) {
    const iframe = document.createElement('iframe');
    iframe.title = 'Canonical HTML mock';
    iframe.setAttribute('sandbox', 'allow-scripts');
    iframe.setAttribute('referrerpolicy', 'no-referrer');
    // Out of everyone's reach until it is shown in Play.
    iframe.inert = true;
    Object.assign(iframe.style, { width: `${width}px`, height: `${height}px`, colorScheme: theme, pointerEvents: 'none' });
    stage.prepend(iframe);
    const link = connect(iframe);
    iframe.addEventListener('load', () => {
      if (link !== frame || !ready || task) return;
      if (activeId) return recheck();
      // WebKit reports a jump within the page too. The document itself says whether it is still there.
      link.ask('play', { focus: false }).catch(() => { if (link === frame && !task && !activeId) reportError(lost(link)); });
    });
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (iframe.isConnected) iframe.src = new URL(review.framePath, location.origin).href;
    }));
    return link;
  }
  /** An image has whole device pixels, and at most 4,096 on each side. So the mock can be smaller than its area. */
  function liveSize() {
    const fits = n => {
      const most = Math.min(n, Math.floor(IMAGE_SIDE / devicePixelRatio));
      for (let size = most; size > most - 100 && size > 1; size--) if (Number.isInteger(size * devicePixelRatio)) return size;
      return most;
    };
    return { width: fits(stage.clientWidth), height: fits(stage.clientHeight) };
  }
  /** A frame that keeps its size. A smaller panel then pans, and a larger one shows some room around it. */
  function pin(size) {
    stage.classList.toggle('dude-review-frame-pinned', Boolean(size));
    Object.assign(stage.style, { width: size ? `${size.width}px` : '', height: size ? `${size.height}px` : '' });
    trimBars();
  }
  /**
   * With a mouse on a Mac, scroll bars take room. WebKit then keeps two of them that only need each other, although
   * everything fits again. Taken away for a moment, only those that are needed come back.
   */
  function trimBars() {
    const { scrollLeft, scrollTop } = root;
    if (root.scrollWidth <= root.clientWidth || root.scrollHeight <= root.clientHeight) return;
    root.style.overflow = 'hidden'; void root.clientWidth; root.style.overflow = '';
    root.scrollTo({ left: scrollLeft, top: scrollTop, behavior: 'instant' });
  }
  const pinned = () => stage.classList.contains('dude-review-frame-pinned');
  /** From the first action on, all of them belong to one size. Review's own notices and strip would change it otherwise. */
  function keepSize() {
    if (!pinned()) pin({ width: frame.iframe.clientWidth, height: frame.iframe.clientHeight });
  }
  /** Starts the canonical mock at the live size, once the panel has one. */
  function open() {
    if (frame || disposed || !active || !stage.clientWidth || !stage.clientHeight) return;
    const link = frame = openFrame(liveSize()), late = onScreen(12000, () => reportError(refusal('review_not_ready')));
    live = { steps: 0, changed: false, submitted: false };
    opening = link.arrival.then(() => link.ask('play', { focus: false }, 12000)).then(() => {
      if (link !== frame) return;
      if (lastError?.code === 'review_not_ready') lastError = null;
      ready = true; fit(); render(); emit();
    }).catch(error => { if (link === frame) reportError(error); }).finally(late);
  }
  function fit() {
    if (!frame) return open();
    if (pinned() || task || activeId) return;
    const { width, height } = liveSize();
    if (width && height) Object.assign(frame.iframe.style, { width: `${width}px`, height: `${height}px` });
  }
  /** Play from the beginning. The draft and its screens stay as they are. */
  function startAgain() {
    supersede(); frame?.close(); frame = null; ready = false; leftId = null;
    pin(null); open(); render(); emit();
  }
  /** A document that is gone or silent took its recording with it. */
  function lost(link) {
    if (link !== frame) { link.close(refusal('review_capture_mismatch')); return superseded(); }
    if (activeId) return drift();
    startAgain();
    return refusal('review_restarted');
  }
  /** The way out of a recording that can never be locked, such as one with a submitted form. */
  async function restart() {
    if (task) return null;
    requireAlive({ evenApart: true });
    if (activeId) fail('review_not_ready', 'Press Play first, then start again.');
    startAgain();
    await opening;
    if (ready) message('The mock started again from the beginning. Your screens and notes are unchanged.', false, 'review_restarted');
    return null;
  }

  // ---- Reading a frame ----

  function checkView(link, seen) {
    requireValue(isHash(seen?.signature) && isHash(seen.stateRevision) && isHash(seen.exactRevision) && seen.viewport && seen.rest && validScrolls(seen.scrolls)
      && validScrolls(seen.rest.scrolls) && Array.isArray(seen.targets) && seen.targets.length <= 300);
    const v = seen.viewport, { rest } = seen;
    requireValue(['width', 'height', 'scrollX', 'scrollY', 'deviceScale', 'documentWidth', 'documentHeight'].every(k => Number.isFinite(v[k]))
      && Number.isFinite(rest.scrollX) && Number.isFinite(rest.scrollY) && ['light', 'dark'].includes(v.theme));
    // The opaque frame can still report its old size or scale while this window has changed.
    if (v.width !== link.iframe.clientWidth || v.height !== link.iframe.clientHeight || v.deviceScale !== devicePixelRatio) fail('review_not_ready');
    const view = { viewport: v, scrolls: seen.scrolls, signature: seen.signature };
    return { view, stateRevision: seen.stateRevision, exactRevision: seen.exactRevision, targets: seen.targets,
      /** The same view where Pause locks it: a little before any end that the reviewer scrolled to. */
      rest: { ...view, viewport: { ...v, scrollX: rest.scrollX, scrollY: rest.scrollY }, scrolls: rest.scrolls } };
  }
  /**
   * Waits up to `ms` until a frame stands still, at the given positions and on the
   * given screen. A mock may have to finish its own delayed work first, so a
   * difference is final only at the end. One frame can be too short to notice a
   * change, so two equal reads are 100 ms apart. `stateRevision` may be the exact one.
   */
  async function reach(link, check, { at = null, stateRevision = null, signature = null, reads = 2, ms = 8000 } = {}) {
    let over = false, seen = null, equal = 0, moved = at !== null, cause = null;
    const stop = onScreen(ms, () => { over = true; });
    try {
      for (;;) {
        try {
          const now = checkView(link, await (moved ? link.ask('restore', { view: at }, ms) : link.ask('view'))); check();
          moved = at !== null && !same(offsets(now.view), offsets(at));
          const right = !moved && (!stateRevision || [now.stateRevision, now.exactRevision].includes(stateRevision)) && (!signature || now.view.signature === signature);
          equal = right ? same(seen, now) ? equal + 1 : 1 : 0;
          seen = now;
          if (equal >= reads) return seen;
          cause = refusal(right ? 'review_view_unsettled' : 'review_capture_mismatch');
        } catch (error) {
          check();
          // A copy can still show a spinner or a video that the played page had already removed.
          if (!PASSING.includes(error.code) && !(stateRevision && error.code === 'review_transient_unsupported')) throw error;
          cause = error; equal = 0;
        }
        if (over) throw cause;
        await shown(100); check();
      }
    } finally { stop(); }
  }
  function described(result) {
    const e = result?.element;
    requireValue(e?.selectorMatches === 1 && typeof e.selector === 'string'
      && typeof e.text === 'string' && e.rect && Number.isFinite(e.rect.width) && Number.isFinite(e.rect.height)
      && validScrolls(result.scrollBasis) && typeof result.visible === 'boolean'
      && result.clip && ['left', 'top', 'right', 'bottom'].every(k => Number.isFinite(result.clip[k])));
    return result;
  }
  /** Finds what these marks point at in this copy. One that no longer fits its target is not shown somewhere else. */
  async function findAnchors(link, { annotations, view }, check, known = new Map()) {
    for (const a of annotations) if (a.element) {
      const { selector } = a.element;
      if (!known.has(selector)) { known.set(selector, described(await link.ask('selector', { selector, comment: false }))); check(); }
      if (!anchorMatches(a.element, a.scrollBasis, known.get(selector), view.scrolls)) fail('review_anchor_invalid', undefined, { annotationId: a.id });
    }
    return known;
  }

  // ---- Changing the shown screen ----

  function requireAlive({ evenApart = false } = {}) {
    requireValue(!disposed);
    const why = off();
    if (why && why.code !== 'review_not_ready') throw why;
    if (apart && !evenApart) fail('review_source_changed', staleReason);
  }
  function requireReady(options) {
    requireAlive(options);
    if (!active || !ready) fail('review_not_ready', 'The mock is still loading.');
  }
  /** The shown screen takes marks: it is locked, nothing else is under way, and it is still what was locked. */
  function requireScreen() {
    requireReady();
    if (!activeId) fail('review_not_ready', 'Pause the mock first. Marks go on a locked screen.');
    if (drifted) throw drift();
    if (task) fail('review_busy');
  }

  function supersede() {
    const turn = task;
    task = null; turn?.fresh?.close();
  }
  /** One change at a time; a further press is ignored. `prepare` returns the screen and the copy that shows it. */
  async function change(action, prepare) {
    if (task) return null;
    const turn = task = { ...action, fresh: null }, link = frame, playing = !activeId, from = document.activeElement;
    const check = () => { if (task !== turn) throw superseded(); };
    lastFocus = focusLeft() ? null : from;
    const returning = playing && !atKeyboard();
    cancelDrag(); lastError = null;
    if (playing) keepSize();
    render(); emit();
    try {
      const { snapshot, link: fresh, seen, known = new Map(), keep } = await prepare(turn, check);
      check(); keep?.();
      turn.fresh = null; link.close(); frame = fresh; ready = true;
      activeId = snapshot.id; leftId = null; drifted = false;
      anchors = known; targets = seen.targets; target = null; lastPress = null;
      state.selectedId = null; state.caret = null;
      pin(snapshot.view.viewport); render();
      if (focusLeft()) refocus(lastFocus, overlay);
      return snapshot;
    } catch (error) {
      turn.fresh?.close();
      const back = returning && active && task === turn && (focusLeft() || document.activeElement === from);
      if (playing && link === frame && !disposed) await resume(back);
      if (!back && active && focusLeft()) refocus(lastFocus);
      // What the locked screen reported meanwhile was not looked at.
      if (activeId) recheck();
      throw error;
    } finally {
      if (task === turn) task = null;
      fit(); render(); emit();
    }
  }
  /** Whether no Review control has the focus: nothing has it, or a mock took it. */
  const focusLeft = () => [null, document.body].includes(document.activeElement) || stage.contains(document.activeElement) && document.activeElement !== overlay;
  /**
   * A press on a Review button takes the focus from a field in the mock, which gets it back if Pause is refused.
   * Someone at the keyboard stays on the button, and someone who has gone on to another control stays there.
   */
  const atKeyboard = () => !focusLeft() && document.activeElement.matches(':focus-visible');
  function refocus(...controls) {
    for (const to of controls) if (to?.isConnected) { to.focus({ preventScroll: true }); if (document.activeElement === to) return; }
  }
  /** A script can move the focus into a locked mock, where the reviewer's next key would be lost. */
  function reclaimFocus() {
    if (active && activeId && !task && document.activeElement !== document.body && focusLeft()) refocus(lastFocus, overlay);
  }
  /** Recording goes on in the frame that was played, exactly where it was. If it is gone, Play has started again. */
  async function resume(focus) {
    const link = frame;
    link.iframe.style.colorScheme = theme;
    if (focus) { link.iframe.inert = false; link.iframe.focus({ preventScroll: true }); }
    try { await link.ask('play', { focus }); } catch { if (link === frame && !activeId && !disposed) throw lost(link); }
  }
  /** Ends the recording. A document that no longer answers has lost it. */
  async function freeze(link) {
    try { return await link.ask('freeze'); }
    catch (error) { throw error.code === 'review_frame_unresponsive' && link === frame && !activeId ? lost(link) : error; }
  }
  /** A fresh copy that repeated these steps, still beneath the shown frame. */
  async function recreate(trace, size, turn, check) {
    const link = turn.fresh = openFrame(size), stop = onScreen(12000, () => link.close(refusal('review_not_ready')));
    try { await link.arrival; } finally { stop(); }
    check();
    await link.ask('replay', { trace }, 8000 * (trace.length + 1)); check();
    return link;
  }

  async function pause({ tool = null, retake = null } = {}) {
    if (task || activeId) return null;
    checkSettings();
    const why = pauseRefusal(retake !== null), had = retake ? screenOf(retake).annotations.length : 0;
    if (why) {
      if (!off() && !atKeyboard()) void resume(true).catch(reportError);
      throw why;
    }
    if (!state.snapshots.length) state.palette = colors();
    let created = false;
    const snapshot = await change({ action: retake ? 'retake' : 'pause', tool, snapshotId: retake }, async (turn, check) => {
      const played = frame, recording = await freeze(played); check();
      const { trace, skipped, submitted } = recording ?? {};
      if (submitted) throw explained('review_transient_unsupported', 'form-submission');
      if (trace?.length > TRACE_STEPS) fail('review_capture_mismatch', TOO_MANY_STEPS);
      requireValue(validTrace(trace) && Array.isArray(skipped) && skipped.every(kind => Object.hasOwn(SKIPPED_ACTIONS, kind)));
      const reached = await reach(played, check), left = retake ? null : screenOf(leftId);
      const back = left && same(trace, left.trace) && same(offsets(reached.rest), offsets(left.view)) ? left : null;
      if (!back && !retake && state.snapshots.length >= SCREENS) fail('review_screen_limit');
      const { width, height, deviceScale } = reached.view.viewport, side = Math.max(width, height) * deviceScale;
      if (side > IMAGE_SIDE) fail('review_document_too_large', `This view is too large to capture on this display: its image would be ${side} pixels long, and the limit is ${IMAGE_SIDE}. Start the mock again, then it fits.`);
      try {
        const link = await recreate(trace, reached.view.viewport, turn, check);
        // The state does not hold sizes, colors, or a password, which can be all that such an action changed.
        if (skipped.length) {
          await reach(link, check, { at: reached.view, stateRevision: reached.exactRevision, signature: reached.view.signature });
        }
        const seen = await reach(link, check, back ? saved(back) : { at: reached.rest, stateRevision: reached.exactRevision });
        if (back) return { snapshot: back, link, seen, known: await findAnchors(link, back, check) };
        const next = { id: retake ?? crypto.randomUUID(), label: retake ? screenOf(retake).label : freeLabel(),
          trace, view: seen.view, stateRevision: seen.stateRevision, annotations: [] };
        const snapshots = retake ? state.snapshots.map(s => s.id === retake ? next : s) : [...state.snapshots, next];
        if (encoded({ ...state, snapshots }, 2) > DRAFT_BYTES) fail('review_document_too_large', 'This screen would make the draft larger than 512 KB. Remove a screen first.');
        return { snapshot: next, link, seen, keep() { state.snapshots = snapshots; histories.delete(next.id); created = true; } };
      } catch (error) {
        if (!['review_capture_mismatch', 'review_anchor_invalid', 'review_view_unsettled'].includes(error.code)) throw error;
        const without = new Intl.ListFormat('en', { type: 'disjunction' }).format(skipped.map(kind => SKIPPED_ACTIONS[kind]));
        throw refusal('review_capture_mismatch', without
          ? `Review does not record ${without}, and without it this screen is different, so nothing was locked. You are still in Play.` : undefined);
      }
    });
    if (!snapshot) return null;
    if (tool) state.tool = tool;
    if (created || tool) changed();
    const name = nameOf(snapshot.id);
    message(retake ? `${name} replaced with the current view${had ? `; its ${plural(had, 'mark')} ${had === 1 ? 'was' : 'were'} cleared` : ''}. Paused on it.`
      : created ? `Paused. ${name} captured and locked. Tools are on.` : `Paused. Back on ${name}; nothing changed, so no new screen.`, false, 'review_paused');
    return { snapshotId: snapshot.id, created };
  }
  /** Shows a saved screen again, in a copy that proves equal to it, then selects one of its marks. */
  async function show(id, annotationId = null) {
    if (activeId !== id || drifted) await marksPlaced();
    const snapshot = screenOf(id);
    requireValue(snapshot && (annotationId === null || snapshot.annotations.some(a => a.id === annotationId)));
    if (task) return null;
    if (activeId !== id || drifted) {
      checkSettings(); requireReady();
      const name = nameOf(id), size = snapshot.view.viewport;
      try {
        if (!await change({ action: 'select', snapshotId: id }, async (turn, check) => {
          if (!activeId) { await freeze(frame); check(); }
          const link = await recreate(snapshot.trace, size, turn, check), seen = await reach(link, check, saved(snapshot));
          return { snapshot, link, seen, known: await findAnchors(link, snapshot, check) };
        })) return null;
      } catch (error) {
        if (!PASSING.includes(error.code) || error.reason) throw error;
        throw refusal('review_capture_mismatch', `${name} could not be recreated exactly, so it was not opened. Its marks are kept. Try again, or play to this view and use Retake.`, { snapshotId: id });
      }
      const mark = snapshot.annotations.findIndex(a => a.id === annotationId);
      message(`${name} recreated from ${plural(snapshot.trace.length, 'recorded step')} and checked. Paused${mark < 0 ? '' : `, mark ${mark + 1} selected`}.`, false, 'review_paused');
    }
    if (state.selectedId !== annotationId) {
      state.selectedId = annotationId;
      // Where a review can only be read, for example after Send, there is nothing to save.
      if (editable && !stale) changed(); else { render(); emit(); }
    }
    return id;
  }
  async function play() {
    await marksPlaced();
    if (task || !activeId) return null;
    requireReady({ evenApart: true });
    const name = nameOf(activeId), turn = task = { action: 'play', fresh: null }, drawing = document.activeElement === overlay;
    cancelDrag();
    leftId = activeId; leave();
    render(); emit();
    // The drawing area goes away, so someone who was in it goes on in the mock.
    try { await resume(drawing); } finally { if (task === turn) task = null; render(); }
    message(`Playing from ${name}. Pause again without changes to return to it.`, false, 'review_playing');
    return null;
  }
  /** Play without a recording yet: no screen is shown, and nothing is selected. */
  function leave() {
    activeId = null; drifted = false; target = null; anchors = new Map(); targets = [];
    state.selectedId = null; state.caret = null;
    live = { steps: 0, changed: false, submitted: false };
  }
  /** Deletes a screen with its marks. If it was shown, its neighbor comes next, or Play goes on where it stood. */
  async function remove(id) {
    if (task) return null;
    requireAlive({ evenApart: true });
    const index = state.snapshots.findIndex(s => s.id === id), was = activeId === id;
    requireValue(index >= 0);
    const name = nameOf(id), marks = screenOf(id).annotations.length;
    const next = (state.snapshots[index + 1] ?? state.snapshots[index - 1])?.id ?? null;
    if (was) { cancelDrag(); leave(); }
    if (leftId === id) leftId = null;
    state.snapshots = state.snapshots.filter(s => s.id !== id); histories.delete(id);
    changed(); checkSettings();
    message(`${name} removed${marks ? ` with ${plural(marks, 'mark')}` : ''}.${next ? '' : ' No screens left; Play is on.'}`);
    if (was) {
      try { if (next && !stale) await show(next); else { await resume(false); render(); emit(); } }
      catch (error) { reportError(error, 'remove'); }
    }
    return next;
  }
  function rename(id, raw) {
    requireAlive();
    const snapshot = screenOf(id), text = typeof raw === 'string' ? raw.trim() : '';
    requireValue(snapshot && typeof raw === 'string');
    const bytes = new TextEncoder().encode(text).length;
    if (/[\p{Cc}\p{Cs}\u2028\u2029]/u.test(raw)) fail('review_label_invalid', `Use one line without control characters. The name stays ${snapshot.label}.`);
    if (bytes > 80) fail('review_label_invalid', `Use a shorter name: the limit is 80 bytes and this one has ${bytes}. The name stays ${snapshot.label}.`);
    const label = text || freeLabel(id);
    if (snapshot.label !== label) { snapshot.label = label; changed(); }
    message(text ? `Renamed to ${nameOf(id)}.` : `Name cleared. Using ${nameOf(id)}.`);
    return label;
  }

  // ---- The locked screen ----

  /** The locked page is not what was locked any more. Its marks stay in the draft, but never over something else. */
  function drift() {
    if (!drifted) { drifted = true; cancelDrag(); render(); emit(); }
    return refusal('review_capture_mismatch', `${nameOf(activeId)} changed by itself. Its marks are kept but hidden. Select the screen again to recreate it.`, { snapshotId: activeId });
  }
  /** For work that waits: it still belongs to the same locked screen in the same frame. */
  function here() {
    const link = frame, id = activeId;
    return () => { if (disposed || !active || task || link !== frame || id !== activeId || drifted) throw superseded(); };
  }
  async function verify(check = here()) {
    if (drifted) throw drift();
    try { await reach(frame, check, { ...saved(screen()), at: null, reads: 1, ms: 2000 }); }
    catch (error) { throw error.code === 'review_superseded' ? error : drift(); }
  }
  /** Looks again soon after the locked page moved or changed, however often it says so. */
  function recheck() {
    checkTimer ??= setTimeout(() => {
      checkTimer = null;
      if (disposed || !active || !activeId || drifted || task) return;
      if (checking) return recheck();
      checking = verify().catch(reportError).finally(() => { checking = null; });
    }, 250);
  }
  /** Questions about a mark's place wait for one another, so marks and Undo keep the order they were asked in. */
  function inTurn(work) {
    const check = here();
    placing++; emit();
    const run = placements.then(() => { check(); return work(check); });
    placements = run.catch(() => {}).then(() => { placing--; render(); emit(); });
    return run;
  }
  /** The screen may only go once every new place is decided, or that mark would be lost without a word. */
  const marksPlaced = async () => { while (placing) await placements; };
  const wellFormed = a => {
    const { width, height } = bounds(a);
    return [a.x1, a.y1, a.x2, a.y2].every(n => Number.isFinite(n) && n >= 0 && n <= 1000000)
      && (a.tool === 'comment' ? !width && !height : BOX_TOOLS.has(a.tool) ? width >= 4 && height >= 4 : Math.hypot(width, height) >= 4);
  };
  /** The element at one point of the locked screen. */
  async function pick({ x, y }, check) {
    await verify(check);
    const found = described(await frame.ask('at', { x, y })); check();
    if (!found.visible) fail('review_anchor_invalid');
    anchors.set(found.element.selector, found);
    return found;
  }
  /**
   * A mark belongs to what the browser finds at its exact point, so every new place
   * asks again. Position, element, and scroll basis change together or not at all.
   */
  async function admit(a, check, moved = false) {
    const refuse = (code, why) => fail(code, moved ? `The mark stays where it was. ${why}` : undefined);
    requireValue(wellFormed(a));
    const outside = 'Keep it fully inside the visible review area, away from its edges.';
    if (!insideClip(a, paintClip(viewport()))) refuse('review_drawing_outside', outside);
    let anchor = null;
    try { anchor = await pick(probePoint(a), check); } catch (error) {
      if (error.code === 'review_anchor_invalid') refuse(error.code, 'Its new place has no single, visible element.');
      if (error.code !== 'review_element_too_large') throw error;
      // A drawing can also lie on more text than Review keeps. It is then free: it points at nothing.
      if (a.tool === 'comment') refuse(error.code, MESSAGES[error.code]);
    }
    const { scrollBasis: old, ...rest } = a;
    const next = { ...rest, element: anchor?.element ?? null, ...(anchor ? { scrollBasis: anchor.scrollBasis } : {}) };
    if (visibility([next]).hidden.size) refuse('review_drawing_outside', outside);
    return next;
  }

  // ---- Saving and sending the whole draft ----

  function changed() {
    changeRevision++; lastError = null;
    render(); emit();
    saveSoon();
  }
  function saveSoon() {
    clearTimeout(saveTimer);
    // After a conflict only an explicit save asks again, so a newer draft is never tried over and over.
    if (editable && !broken && !sealing && saveError?.code !== 'review_conflict') saveTimer = setTimeout(() => { void save().catch(error => reportError(error, 'save')); }, 700);
  }
  async function post(action, body) {
    let response, payload;
    try {
      response = await fetch(`/api/needs-you/review/${action}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: lifetime.signal,
        body: JSON.stringify({ requestHandle, revision, ...body }),
      });
      payload = await response.json();
    } catch { throw refusal('review_unavailable'); }
    if (!response.ok) {
      throw refusal(payload.error, payload.message || MESSAGES[payload.error] || 'Review action failed.',
        { remote: true, ...Object.fromEntries(['snapshotId', 'annotationId'].filter(k => payload[k]).map(k => [k, payload[k]])) });
    }
    return payload;
  }
  async function save() {
    clearTimeout(saveTimer);
    while (saving) await saving;
    if (changeRevision === savedRevision) return { status: 'saved', workingRevision };
    if (!editable) fail('review_historical');
    // Explicit saving may preserve stale evidence, never edit or rebase it.
    // The existing adapter still rechecks exact source and request authority.
    // A mark that is being moved is only a preview until its new place is admitted.
    // Metadata can autosave meanwhile, with the last committed marks.
    const frozen = clone({ ...state, snapshots: state.snapshots.map(s => ({ ...s, annotations: settledMarks(s) })) }), version = changeRevision;
    try {
      if (encoded(frozen, 2) > DRAFT_BYTES) fail('review_document_too_large', 'This draft is larger than 512 KB, so it cannot be saved. Shorten the comments or remove a screen.');
      saving = post('save', { submissionId: review.submissionId, workingRevision, working: frozen });
      emit();
      const result = await saving;
      requireValue(result.status === 'saved' && result.submissionId === review.submissionId);
      workingRevision = result.workingRevision; savedRevision = version; savedDraft = frozen; saveError = null;
      if (lastError?.action === 'save') lastError = null;
      if (changeRevision !== version) saveSoon();
      return result;
    } catch (error) {
      saveError = { code: error.code ?? 'review_unavailable', message: error.message };
      throw error;
    } finally { saving = null; emit(); }
  }
  /** Sends nothing by itself. The server repeats each marked screen from the saved draft, so only the shown one is checked here. */
  async function seal(text) {
    requireAlive();
    if (drag || placing || task) fail('review_busy');
    requireValue(state.snapshots.some(s => s.annotations.length) && (text === undefined || typeof text === 'string'));
    const block = blocking();
    if (block?.annotationId) fail(block.code, block.message, { snapshotId: block.snapshotId, annotationId: block.annotationId });
    sealing = true; blocker = null; clearTimeout(saveTimer); render(); emit();
    try {
      // Back hides the shown screen, and the server checks it again anyway.
      if (active && activeId && screen().annotations.length) await verify().catch(error => { if (active) throw error; });
      await save();
      const result = await post('seal', { submissionId: review.submissionId, workingRevision,
        ...(text === undefined || text === '' ? {} : { revisionText: text }) });
      requireValue(result.status === 'sealed' && result.submissionId === review.submissionId);
      end('sealed');
      message('Report and images sealed. They have not been sent or applied.');
      return { ...result, response: { class: 'preview', action: 'annotations', submissionId: review.submissionId,
        ...(text === undefined || text === '' ? {} : { text }) } };
    } catch (error) {
      const owner = error.code !== 'review_superseded' && !drifted && screenOf(error.snapshotId);
      const mark = owner?.annotations?.find(a => a.id === error.annotationId);
      if (owner) {
        // The screen may be renamed or move up before anyone reads this, so its name is left to the reader.
        const named = `Screen ${state.snapshots.indexOf(owner) + 1} (${owner.label}): `;
        blocker = { snapshotId: owner.id, annotationId: mark?.id ?? null, code: error.code, at: mark && positionOf(mark),
          message: error.message.startsWith(named) ? error.message.slice(named.length) : error.message };
      }
      throw error;
    } finally { sealing = false; render(); emit(); if (changeRevision !== savedRevision) saveSoon(); }
  }

  // ---- Marks ----

  function repairSelection() {
    const { annotations } = screen(), { caret } = state;
    if (!annotations.some(a => a.id === state.selectedId)) state.selectedId = null;
    const owner = caret && annotations.find(a => a.id === caret.id);
    if (!owner) { state.caret = null; return; }
    const { length } = owner[caret.field];
    caret.start = Math.min(caret.start, length); caret.end = Math.min(caret.end, length);
  }
  /** A screen's marks, with one that is being moved where it was: its new place is a preview until it is admitted. */
  const settledMarks = ({ annotations }) => annotations.map(a => (a.id === moving?.id ? { ...a, ...moving.at } : a));
  function commit(mutate) {
    const { past, future } = history();
    past.push(clone(settledMarks(screen()))); if (past.length > 60) past.shift();
    future.length = 0;
    mutate(screen().annotations); repairSelection(); changed();
  }
  const markOf = id => screen().annotations.find(a => a.id === id);
  function put(annotations, placed) {
    const index = annotations.findIndex(a => a.id === placed.id);
    if (index < 0) throw superseded();
    // Its texts may have changed while the new place was checked.
    const { comment, replacement, styleNote } = annotations[index];
    annotations[index] = { ...placed, comment, replacement, styleNote };
  }
  const annotation = (tool, start, end) => ({ id: crypto.randomUUID(), tool, x1: start.x, y1: start.y, x2: end.x, y2: end.y,
    comment: '', replacement: '', styleNote: '', element: null });
  async function add(a, check) {
    if (markCount() >= MARKS) fail('review_mark_limit');
    const placed = await admit(a, check);
    if (a.tool === 'comment') target = anchors.get(placed.element.selector);
    commit(annotations => { annotations.push(placed); state.selectedId = placed.id; state.caret = null; });
    if (a.tool === 'comment') message('Comment marker added.', false, 'review_comment_added');
    else message(`${a.tool} added. The drawing tool stays selected.`);
    return placed.id;
  }
  /** Whether the mock takes the reviewer's input now. A press that began on a Review control stays with Review over it. */
  function takeInput() {
    if (!frame) return;
    const { iframe } = frame, open = !activeId && !off() && !task;
    iframe.inert = !open; iframe.style.pointerEvents = open && !pressing ? '' : 'none';
  }
  function render() {
    root.dataset.mode = activeId ? 'pause' : 'play';
    root.toggleAttribute('data-pending', Boolean(task));
    root.toggleAttribute('data-drifted', drifted);
    takeInput();
    overlay.dataset.tool = state.tool;
    if (activeId) {
      const why = off()?.message ?? (apart ? staleReason : drifted ? 'It changed by itself. Select the screen again to recreate it.' : null);
      overlay.setAttribute('aria-label', `${nameOf(activeId)}, locked${why ? ` and read-only. ${why}` : `. ${state.tool[0].toUpperCase()}${state.tool.slice(1)} tool.`}`);
    }
    // The transient action cursor answers to the same state the next press
    // would use, so every render refreshes or clears it.
    refreshAction();
    // Keep the original evidence, but never paint it against changed geometry.
    // cancelDrag can be a no-op, so invalidation must clear the live SVG too.
    if (!activeId || drifted || stale) { overlay.replaceChildren(); return; }
    const { annotations } = screen(), view = viewport(), { hidden, clips } = visibility(annotations);
    overlay.setAttribute('viewBox', `0 0 ${view.width} ${view.height}`);
    overlay.replaceChildren(...markerSvg(annotations.map(a => (clips.has(a.id) ? { ...a, clip: clips.get(a.id) } : a)), view, state.palette, hidden).children);
    const layer = el('g', { transform: `translate(${-view.scrollX},${-view.scrollY})` });
    if (target?.visible) layer.append(el('rect', { x: target.element.rect.x, y: target.element.rect.y,
      width: target.element.rect.width, height: target.element.rect.height, fill: 'none',
      stroke: state.palette.selection, 'stroke-width': 2, 'stroke-dasharray': '6 3' }));
    const selected = annotations.find(a => a.id === state.selectedId);
    // Selection chrome reaches further than the paint envelope its annotation
    // was admitted against, so it answers to the same region as its marker
    // rather than outlining over a neighbouring element.
    if (selected && !hidden.has(selected.id)) {
      const outline = renderSelection(selected, state.palette);
      outline.setAttribute('clip-path', `url(#dude-review-clip-${selected.id})`);
      layer.append(outline);
    }
    if (draft) layer.append(renderAnnotation(draft, annotations.length, state.palette, paintClip(view)));
    overlay.append(layer);
  }
  function withinFrame(event) {
    const r = frame.iframe.getBoundingClientRect();
    return event.clientX >= r.left && event.clientX < r.right
      && event.clientY >= r.top && event.clientY < r.bottom;
  }
  function point(event) {
    const r = frame.iframe.getBoundingClientRect(), v = viewport();
    return { x: Math.max(0, Math.min(v.width, (event.clientX - r.left) * v.width / r.width)) + v.scrollX,
      y: Math.max(0, Math.min(v.height, (event.clientY - r.top) * v.height / r.height)) + v.scrollY };
  }
  function restore() {
    const owner = moving && screenOf(moving.screen);
    if (owner) owner.annotations = settledMarks(owner);
    moving = null;
  }
  function cancelDrag() {
    if (!drag && !draft) return;
    // A cancelled press never completed, so it cannot be half of a double press.
    lastPress = null;
    const pointer = drag?.pointerId;
    restore(); drag = null; draft = null;
    if (pointer !== undefined && overlay.hasPointerCapture(pointer)) overlay.releasePointerCapture(pointer);
    render(); emit();
  }

  /**
   * The visible annotations a pointer answers to, and the marker that lands
   * under one point. Topmost wins, so a drawing made inside an earlier one
   * still takes its own press, and each candidate is tested against the same
   * clip its marker was painted with, so a badge is only pressable where the
   * reviewer can see it.
   */
  function pointable() {
    const { annotations } = screen(), { hidden, clips } = visibility(annotations);
    return { annotations: annotations.filter(a => !hidden.has(a.id)), clips };
  }
  function markerAt(annotations, clips, p) {
    return annotations.slice().reverse()
      .find(a => hitTest(a, p, paintClip(viewport(), clips.get(a.id))));
  }
  /**
   * One classification for hover and for the next press, so the cursor can
   * never promise an action the press would not perform.
   *
   * Snagit's selected-object convention: the object already showing handles
   * keeps answering to them while a drawing tool stays armed, its border moves
   * it, and everywhere else still draws. Only the current visible selection is
   * eligible -- there is no scan of unselected marks for a drawing-mode grab,
   * and no recency rule -- while Select keeps its existing whole-face, badge,
   * and topmost behavior unchanged.
   *
   * Comment answers for the object Comment makes. A pin already on the mock
   * takes the press with Select's own marker predicate, so pressing one
   * selects it, dragging one moves it, and a pair opens its comment, the way a
   * map or PDF tool keeps its pin tool armed while an existing pin still
   * belongs to itself. Only pins answer, first or last and topmost first, so
   * every other place -- including inside a drawing -- still drops a new pin
   * through the existing capture path, and a pin still has no handles.
   */
  function targetAt(p) {
    const { annotations, clips } = pointable();
    const selected = annotations.find(a => a.id === state.selectedId);
    const drawing = BOX_TOOLS.has(state.tool) || SEGMENT_TOOLS.has(state.tool);
    // Select keeps its existing predicate. A drawing-mode grab must also land
    // in the region its selected affordance is actually painted in, so a
    // clipped-away handle or border cannot be reached from a visible pixel.
    const reachable = Boolean(selected) && (state.tool === 'select'
      || (drawing && withinClip(p, paintClip(viewport(), clips.get(selected.id)))));
    const handle = reachable
      ? handlesFor(selected).find(h => Math.hypot(h.x - p.x, h.y - p.y) <= 9) : null;
    if (handle) return { kind: 'resize', id: selected.id, handle: handle.name,
      cursor: cursorForHandle(selected, handle.name) };
    if (state.tool === 'select') {
      const hit = markerAt(annotations, clips, p);
      return hit ? { kind: 'move', id: hit.id, cursor: 'move' } : { kind: 'pick', cursor: null };
    }
    if (state.tool === 'comment') {
      const pin = markerAt(annotations.filter(a => a.tool === 'comment'), clips, p);
      return pin ? { kind: 'move', id: pin.id, cursor: 'move' } : { kind: 'pick', cursor: null };
    }
    if (reachable && hitBoundary(selected, p)) return { kind: 'move', id: selected.id, cursor: 'move' };
    return { kind: 'create', cursor: null };
  }
  /**
   * Paint the transient action cursor from that same answer. It is overlay
   * presentation only: nothing is stored on an annotation, and a state that
   * cannot be edited keeps the plain tool cursor rather than a misleading
   * resize or move cue. render() refreshes it, so a tool, selection,
   * visibility, or availability change cannot leave a stale promise behind.
   */
  function refreshAction() {
    let action = null;
    if (drag && (drag.kind === 'move' || drag.kind === 'resize')) {
      const held = markOf(drag.id);
      action = drag.kind === 'move' ? 'move' : held ? cursorForHandle(held, drag.handle) : null;
    } else if (hovered && !drag && !draft && markable() && withinFrame(hovered)) {
      action = targetAt(point(hovered)).cursor;
    }
    if (action) overlay.dataset.action = action;
    else delete overlay.dataset.action;
  }
  /**
   * Reveal one annotation's comment. Comments is the panel's surface, so the
   * engine names the annotation the way an added comment marker already does
   * instead of reaching into it. Selection is the engine's own answer; nothing
   * here moves the pinned view or takes focus.
   */
  function revealComment(id) {
    const index = screen().annotations.findIndex(a => a.id === id);
    if (index < 0) return;
    if (state.selectedId !== id) { state.selectedId = id; changed(); }
    message(`Annotation ${index + 1} opened in Comments.`, false, 'review_comment_open');
  }
  /**
   * Double-press opens the pressed annotation's comment: the ordinary "open
   * this item" gesture a list row, a file, or a shape in a drawing tool answers
   * to. The DOM's own dblclick cannot carry it, because every press repaints
   * this overlay and a removed press target cancels the browser's click. The
   * engine already owns the whole pointer stream, so the second press on the
   * same marker, in the same place, inside the platform's usual 500 ms, is the
   * gesture. It is answered on release, and only when nothing was dragged, so a
   * drag that begins on the second press still moves the annotation, and a
   * press that dragged never primes the press after it.
   */
  function doublePressed(id, p, event) {
    const previous = lastPress;
    lastPress = id ? { id, at: event.timeStamp, x: p.x, y: p.y } : null;
    return Boolean(id && previous && previous.id === id
      && event.timeStamp - previous.at <= 500 && Math.hypot(p.x - previous.x, p.y - previous.y) <= 4);
  }
  const markable = () => Boolean(activeId) && active && editable && !stale && !drifted && !sealing && !task && !placing;
  function pointerDown(event) {
    if (!markable() || event.button !== 0 || !event.isPrimary) return;
    // Never turn an outside press into a border point, including after outer
    // panning. CSS client coordinates already account for the display scale.
    if (!withinFrame(event)) {
      if (state.tool !== 'select') message(MESSAGES.review_drawing_outside, true, 'review_drawing_outside');
      return;
    }
    overlay.focus({ preventScroll: true });
    const previousSelectedId = state.selectedId;
    const p = point(event);
    hovered = event;
    const found = targetAt(p);
    // A handle grab and a drawing-only press are not halves of a double press;
    // only a press on an annotation's own body or border can pair.
    const doubled = doublePressed(found.kind === 'move' ? found.id : null, p, event);
    const base = { pointerId: event.pointerId, start: p };
    if (found.kind === 'move' || found.kind === 'resize') {
      state.selectedId = found.id;
      drag = { ...base, kind: found.kind, handle: found.handle, id: found.id, doubled, manipulated: false,
        origin: clone(markOf(found.id)) };
      const { x1, y1, x2, y2 } = drag.origin;
      moving = { screen: activeId, id: found.id, at: { x1, y1, x2, y2 } };
    } else if (found.kind === 'pick') drag = { ...base, kind: 'pick', tool: state.tool };
    else {
      // ZoomIt order for arrows: the head anchors where the user pressed and the
      // tail follows the cursor. Stored geometry is unchanged -- the head is
      // still the (x2,y2) end -- so saved arrows keep pointing where they did.
      draft = annotation(state.tool, p, p);
      drag = { ...base, kind: 'create', tail: state.tool === 'arrow' };
    }
    event.preventDefault();
    overlay.setPointerCapture(event.pointerId);
    if (state.selectedId !== previousSelectedId) changed();
    else { render(); emit(); }
  }
  function pointerMove(event) {
    if (!activeId) return;
    let p = point(event);
    hovered = event;
    if (!drag || drag.pointerId !== event.pointerId) { refreshAction(); return; }
    if (drag.kind === 'create') {
      if (event.shiftKey) p = SEGMENT_TOOLS.has(draft.tool) ? constrainSegment(drag.start, p) : constrainBox(drag.start, p);
      if (drag.tail) { draft.x1 = p.x; draft.y1 = p.y; }
      else { draft.x2 = p.x; draft.y2 = p.y; }
    } else if (drag.kind === 'move' || drag.kind === 'resize') {
      const a = markOf(drag.id), next = clone(drag.origin);
      if (drag.kind === 'move') moveBy(next, p.x - drag.start.x, p.y - drag.start.y);
      else resizeBy(next, drag.handle, p);
      Object.assign(a, { x1: next.x1, y1: next.y1, x2: next.x2, y2: next.y2 });
      // Monotonic: once this press actually changed the mark's coordinates it
      // stays manipulated, including a return to its origin.
      if (!drag.manipulated && ['x1', 'y1', 'x2', 'y2'].some(k => a[k] !== drag.origin[k])) drag.manipulated = true;
    }
    render();
  }
  async function pointerUp(event) {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const current = drag, shape = draft, p = point(event);
    drag = null; draft = null;
    // Comment candidacy ends where manipulation begins, so a cancelled,
    // refused, or net-equal adjustment cannot prime the next press.
    if (current.manipulated) lastPress = null;
    if (overlay.hasPointerCapture(event.pointerId)) overlay.releasePointerCapture(event.pointerId);
    try {
      if (current.kind === 'create' || current.kind === 'pick') {
        const drawn = current.kind === 'create', makes = drawn ? wellFormed(shape) : current.tool === 'comment';
        if (!drawn && Math.hypot(p.x - current.start.x, p.y - current.start.y) > 8 || drawn && !makes) return;
        // Captured movement can leave the frame. Refuse that before asking the mock anything.
        if (makes && !withinFrame(event)) fail('review_drawing_outside');
        if (makes) await inTurn(check => add(drawn ? shape : annotation('comment', p, p), check));
        else await inTurn(async check => { target = await pick(p, check); state.selectedId = null; changed(); });
        return;
      }
      const moved = clone(markOf(current.id));
      if (!same(moved, current.origin)) {
        await inTurn(async check => {
          const placed = await admit(moved, check, true);
          commit(annotations => put(annotations, placed));
          moving = null;
        });
      // Final equality still decides whether there is any geometry to
      // record; manipulation decides, separately, whether this press may
      // still open a comment.
      } else if (current.doubled && !current.manipulated) revealComment(current.id);
    } catch (error) { reportError(error); } finally { restore(); render(); emit(); }
  }
  /** Keys can repeat faster than a new place is checked, so what waits is added up and becomes one step in Undo. */
  function nudgeMark(id, [x, y], resize) {
    if (nudge?.id === id && nudge.resize === resize) { nudge.x += x; nudge.y += y; return Promise.resolve(); }
    const step = nudge = { id, resize, x, y };
    return inTurn(async check => {
      nudge = null;
      const a = markOf(id);
      if (!a) throw superseded();
      const next = { ...a }, b = bounds(a);
      if (step.resize && BOX_TOOLS.has(a.tool)) {
        Object.assign(next, { x1: b.x, y1: b.y, x2: b.x + Math.max(8, b.width + step.x), y2: b.y + Math.max(8, b.height + step.y) });
      } else moveBy(next, step.x, step.y);
      const placed = await admit(next, check, true), to = bounds(placed);
      commit(annotations => put(annotations, placed));
      message(`Mark ${screen().annotations.findIndex(m => m.id === id) + 1}: x ${Math.round(to.x)}, y ${Math.round(to.y)}${a.tool === 'comment' ? '' : `, ${Math.round(to.width)} by ${Math.round(to.height)}`}.`);
    }).finally(() => { if (nudge === step) nudge = null; });
  }
  function handleKeyDown(event) {
    if (event.defaultPrevented || !active || disposed) return;
    if (event.target.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="combobox"]')) return;
    const code = /^Key[A-Z]$/.test(event.code) ? event.code
      : event.key?.length === 1 ? `Key${event.key.toUpperCase()}` : event.code || event.key;
    const modified = event.ctrlKey || event.metaKey, inList = event.target.closest?.('[role="listbox"],[role="option"],[role="menuitem"]');
    let action;
    if (code === 'KeyP' && !modified && !event.altKey && !inList) action = { type: activeId ? 'play' : 'pause' };
    else if (!activeId || !editable || stale || sealing || task) return;
    else if (modified && !event.altKey && code === 'KeyZ') action = { type: event.shiftKey ? 'redo' : 'undo' };
    else if (modified && !event.altKey && code === 'KeyY') action = { type: 'redo' };
    else if (modified || event.altKey) return;
    else if (event.key === 'Escape') {
      event.preventDefault(); cancelDrag();
      if (state.tool !== 'select') { state.tool = 'select'; changed(); }
      return;
    } else if (['Delete', 'Backspace'].includes(event.key) && state.selectedId) action = { type: 'delete', id: state.selectedId };
    else if (inList) return;
    else if (SHORTCUTS[code]) action = { type: 'tool', tool: SHORTCUTS[code] };
    else if (event.key === 'Enter' && event.target === overlay && state.selectedId && !drifted) {
      // Enter opens the selected item, the keyboard twin of double-click. It
      // answers only on the drawing surface, so the comment list, the tool
      // palette, and every other control keep their own Enter.
      event.preventDefault();
      revealComment(state.selectedId);
      return;
    } else if (ARROWS[event.key] && event.target === overlay && state.selectedId && !drifted) {
      event.preventDefault();
      void nudgeMark(state.selectedId, ARROWS[event.key], event.shiftKey).catch(reportError);
      return;
    }
    if (action) { event.preventDefault(); void command(action).catch(() => {}); }
  }

  /**
   * Shows the selected mark left of a drawer that covers `right` pixels of the area, with the least movement. A mock
   * that just fits has nowhere to go, so the drawer's width is added after it. Too narrow a rest moves nothing.
   */
  function reveal(right) {
    requireValue(Number.isFinite(right) && right >= 0);
    root.style.setProperty('--dude-review-room', `${right}px`); trimBars();
    const a = activeId && !drifted && !stale && markOf(state.selectedId), margin = 12;
    const width = root.clientWidth - right - margin, height = root.clientHeight - margin;
    if (!a || width < 48) return null;
    const b = bounds(a), v = viewport(), pad = margin + (a.tool === 'comment' ? 14 : 0);
    // A mark that is larger than the area shows its start.
    const least = (at, start, size, room) => (size > room || start < at ? start : start + size > at + room ? start + size - room : at);
    root.scrollTo({ left: least(root.scrollLeft, b.x - v.scrollX - pad, b.width + 2 * pad, width),
      top: least(root.scrollTop, b.y - v.scrollY - pad, b.height + 2 * pad, height), behavior: 'instant' });
    return null;
  }

  // ---- What the workspace may ask ----

  async function command(action) {
    try { return await perform(action); } catch (error) { reportError(error, action?.type ?? null); throw error; }
  }
  async function perform(action) {
    requireValue(action && typeof action === 'object');
    switch (action.type) {
      case 'play': return play();
      case 'pause': return pause();
      case 'restart': return restart();
      case 'reveal': return reveal(action.right);
      case 'snapshot': return show(action.id);
      case 'remove': return remove(action.id);
      case 'rename': return rename(action.id, action.label);
      case 'retake':
        requireValue(screenOf(action.id));
        if (activeId) fail('review_not_ready', 'Play to the view you want, then use Retake.');
        return pause({ retake: action.id });
      case 'tool':
        requireValue(TOOLS.includes(action.tool));
        if (!activeId) return pause({ tool: action.tool });
        requireScreen(); cancelDrag();
        if (state.tool !== action.tool) { state.tool = action.tool; changed(); }
        return null;
      case 'select': {
        const owner = state.snapshots.find(s => s.annotations.some(a => a.id === action.id));
        requireValue(owner || action.id === null);
        if (owner) return show(owner.id, action.id);
        requireAlive();
        if (state.selectedId !== null) { state.selectedId = null; changed(); }
        return null;
      }
      case 'element':
        requireScreen();
        return inTurn(async check => {
          await verify(check);
          const found = described(await frame.ask('selector', { selector: action.selector, comment: false })); check();
          if (!found.visible) fail('review_anchor_invalid');
          anchors.set(found.element.selector, found);
          target = found; render(); emit();
          return null;
        });
      case 'addComment':
        requireScreen(); requireValue(target); cancelDrag();
        return inTurn(async check => {
          requireValue(target);
          const { point: at } = await frame.ask('selector', { selector: target.element.selector, comment: true }) ?? {}; check();
          if (!at) fail('review_anchor_invalid', 'A comment pin does not fit on this element, or something covers it. Choose another part.');
          return add(annotation('comment', at, at), check);
        });
      case 'addAtCenter': {
        requireScreen(); requireValue(BOX_TOOLS.has(state.tool) || SEGMENT_TOOLS.has(state.tool)); cancelDrag();
        const v = viewport();
        const a = annotation(state.tool, { x: v.scrollX + v.width / 4, y: v.scrollY + v.height / 3 }, { x: v.scrollX + v.width * 3 / 4, y: v.scrollY + v.height * 0.6 });
        return inTurn(check => add(a, check));
      }
      case 'edit': {
        requireScreen(); cancelDrag();
        const a = markOf(action.id), { changes } = action, places = ['x1', 'y1', 'x2', 'y2'];
        requireValue(a && changes && typeof changes === 'object' && Object.keys(changes).length);
        for (const [key, value] of Object.entries(changes)) {
          requireValue(places.includes(key) ? Number.isFinite(value)
            : ['comment', 'replacement', 'styleNote'].includes(key) && typeof value === 'string' && new TextEncoder().encode(value).length <= 8192);
        }
        const next = { ...a, ...changes };
        if (a.tool === 'comment') { next.x2 = next.x1; next.y2 = next.y1; }
        // Text commits at once, because the field that is typed in shows it. Only a new place has to be asked for.
        if (places.every(k => next[k] === a[k])) { commit(() => Object.assign(a, next)); return null; }
        return inTurn(async check => {
          const placed = await admit(next, check, true);
          commit(annotations => { put(annotations, placed); Object.assign(markOf(a.id), Object.fromEntries(Object.entries(changes).filter(([k]) => !places.includes(k)))); });
          return null;
        });
      }
      case 'delete':
        requireScreen(); cancelDrag(); requireValue(markOf(action.id));
        commit(annotations => annotations.splice(annotations.findIndex(a => a.id === action.id), 1));
        return null;
      case 'undo': case 'redo':
        requireScreen(); cancelDrag();
        return inTurn(async check => {
          const { past, future } = history(), [from, to] = action.type === 'undo' ? [past, future] : [future, past];
          if (!from.length) return null;
          const next = from.at(-1);
          if (markCount() - screen().annotations.length + next.length > MARKS) fail('review_mark_limit');
          // The screen may have been recreated since, and this copy may not have been asked about these targets.
          await findAnchors(frame, { ...screen(), annotations: next }, check, anchors);
          to.push(clone(screen().annotations)); from.pop();
          screen().annotations = next; repairSelection(); changed();
          return null;
        });
      case 'caret':
        requireValue(action.caret === null || activeId && markOf(action.caret.id));
        requireAlive(); state.caret = clone(action.caret); changed();
        return null;
      case 'notes':
        requireAlive();
        requireValue(typeof action.text === 'string' && new TextEncoder().encode(action.text).length <= 32768);
        state.notes = action.text; changed();
        return null;
      case 'save': return save();
      case 'seal': return seal(action.text);
      default: return fail('review_invalid_input');
    }
  }
  function update(next) {
    if (disposed) return;
    if ((next.requestHandle !== undefined && next.requestHandle !== identity.requestHandle)
      || (next.revision !== undefined && next.revision !== identity.revision)
      || (next.preview !== undefined && !same(next.preview, identity.preview))) markStale();
    if (next.unavailable) end();
    if (next.theme !== undefined && next.theme !== theme) {
      requireValue(['light', 'dark'].includes(next.theme));
      // The mock follows the app in Play. A locked screen keeps the tone it was captured in.
      supersede(); theme = next.theme;
      if (frame && !activeId) frame.iframe.style.colorScheme = theme;
    }
    if (next.active !== undefined && next.active !== active) {
      requireValue(typeof next.active === 'boolean');
      active = next.active; root.hidden = !active;
      if (!active) {
        cancelDrag(); supersede();
        // A mock that was still loading would go on without a size.
        if (!ready) { frame?.close(); frame = null; }
      } else if (activeId) recheck();
      else if (frame) void resume(false).catch(reportError);
      else open();
    }
    if (active) checkSettings();
    emit();
  }
  /** Another display can have another scale, and a media query only watches the one it names. */
  function watchScale() {
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => { checkSettings(); fit(); watchScale(); }, { once: true, signal: lifetime.signal });
  }
  function dispose() {
    if (disposed) return;
    cancelDrag(); supersede(); disposed = true; lifetime.abort(); observer.disconnect();
    clearTimeout(saveTimer); clearTimeout(checkTimer);
    for (const link of [...links]) link.close();
    root.remove();
  }
  const events = { signal: lifetime.signal };
  window.addEventListener('message', event => {
    if (event.origin !== 'null' || !event.data || typeof event.data !== 'object') return;
    for (const link of links) if (link.iframe.contentWindow === event.source) return link.hear(event.data);
  }, events);
  window.addEventListener('blur', () => { cancelDrag(); setTimeout(reclaimFocus); }, events);
  window.addEventListener('focus', () => setTimeout(reclaimFocus), events);
  window.addEventListener('resize', () => { if (active) checkSettings(); }, events);
  // A drag of the toolbar would otherwise end over the mock, which keeps every event over it to itself.
  const press = down => { if (pressing !== down) { pressing = down; takeInput(); } };
  document.addEventListener('pointerdown', () => press(true), { ...events, capture: true });
  // A native menu keeps the release for itself. On a Mac, a press with Ctrl opens one as well.
  for (const type of ['pointerup', 'pointercancel', 'contextmenu']) document.addEventListener(type, () => press(false), { ...events, capture: true });
  document.addEventListener('focusin', event => { if (!stage.contains(event.target) || event.target === overlay) lastFocus = event.target; }, events);
  container.addEventListener('keydown', handleKeyDown, events);
  overlay.addEventListener('blur', cancelDrag, events);
  overlay.addEventListener('pointerdown', pointerDown, events);
  overlay.addEventListener('pointermove', pointerMove, events);
  overlay.addEventListener('pointerleave', () => { hovered = null; refreshAction(); }, events);
  overlay.addEventListener('pointerup', event => { void pointerUp(event); }, events);
  for (const type of ['pointercancel', 'contextmenu']) overlay.addEventListener(type, cancelDrag, events);
  const observer = new ResizeObserver(() => { fit(); requestAnimationFrame(trimBars); });
  observer.observe(stage); observer.observe(root);
  watchScale(); render(); fit(); checkSettings(); emit();
  return { update, getState, command, handleKeyDown, dispose };
}
