// The sandbox has no parent DOM, credentials, or mutation authority.
// In Play this bridge records what the reviewer does. In a fresh copy it repeats
// that. It also answers bounded questions about the page. Its messages are data,
// not proof of fidelity; capture independently inspects an isolated DOM world.
// The captured page contains this bridge too. Nobody asks it anything there, so
// without a question it must leave the page and the capture's own input alone.
import {
  DRAG_MOVES, PAUSE_REASONS, TRACE_KEYS, TRACE_STEPS, UNSUPPORTED_REASONS, createInspector, validTrace,
} from './inspector.mjs';

const inspector = createInspector(document, window);
const lifetime = new AbortController();
const TEXT = ['text', 'search', 'url', 'tel', 'email', 'number', 'textarea'];
const size = value => new TextEncoder().encode(JSON.stringify(value)).length;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const send = (node, event) => node.dispatchEvent(event);
let channel = null, origin = null;
/** The most that one exchange may carry: a recording, or a view with all its scrolling areas. */
const LARGE = 512 * 1024;
const post = message => { if (channel) parent.postMessage({ ...message, channel }, origin); };

// ---- Recording: each action of the reviewer exactly once ----

let playing = false, submitted = false;
/** Every action since this document loaded: the `repeated` ones, then the reviewer's own. */
let trace = [], repeated = 0;
/** Edits of one field join from this step on, so never across a Pause. */
let group = 0;
/** What is under way: a press without its click, a field being typed in, the value of a list before a choice. */
let press = null, typing = null, choice = null;
/** The field that had the focus when it left this page, and any field that has just lost it. */
let held = null, blurred = null;
const skipped = new Set();
const SKIPPED = { range: 'range', color: 'color', 'select-multiple': 'multi-select', password: 'password', file: 'file',
  date: 'date', 'datetime-local': 'date', month: 'date', time: 'date', week: 'date' };

const listen = (type, run) => window.addEventListener(type, event => {
  if (playing && event.isTrusted) run(event);
}, { capture: true, passive: true, signal: lifetime.signal });
const skip = kind => { skipped.add(kind); tell(); };
// One step over the limit says that there were more. Nothing is dropped to make room.
const add = step => { if (trace.length <= TRACE_STEPS) trace.push(step); };
/** The text field that the focus left for Review, which a copy has to leave as well, because the page may have closed a list then. */
let left = null;
function record(step) {
  // It counts only once a step follows, so an unchanged return stays one.
  if (left && validTrace([left])) add(left);
  left = null; add(step); tell();
}
const named = node => { try { return inspector.describeTarget(node); } catch { return null; } };
const store = (step, value) => { if (validTrace([{ ...step, value }])) step.value = value; else skip('long-text'); };

/** Before the page sees a new action, the field that was typed in still holds its final value. */
function finish() {
  if (typing) store(typing.step, typing.node.value);
  typing = null;
}
function begin(node) {
  finish();
  const list = node.closest?.('select');
  press = null;
  choice = list?.type === 'select-one' ? list.value : null;
}
/** The step that leaves a text field as it is now. */
const leaving = node => (TEXT.includes(node?.type) ? { kind: 'change', target: named(node), value: node.value } : null);
function leave(step) {
  // Until another step follows, the first time counts, because the page may have changed the field since.
  if (left || !step?.target) return;
  const last = trace.at(-1);
  group = trace.length;
  // A committed edit leaves its field anyway.
  if (last?.kind !== 'change' || !same(last.target, step.target)) left = step;
}
/** Whether the server of this page can store how far the areas around a press were scrolled; one from before an update would refuse the whole draft. */
const storesScrolled = document.querySelector('script[data-dude-review-bridge="scrolled"]') !== null;
function clickOn(node, { clientX: x, clientY: y }) {
  const r = node.getBoundingClientRect(), part = (n, size) => (size ? Math.min(1, Math.max(0, n / size)) : 0.5);
  return { kind: 'click', target: named(node), x: part(x - r.left, r.width), y: part(y - r.top, r.height),
    ...(storesScrolled && { scrolled: inspector.scrolledAround(node) }) };
}
function down(event) {
  const { target: node, clientX, clientY } = event;
  begin(node);
  if (event.isPrimary !== false && event.button === 0) press = { node, clientX, clientY, step: clickOn(node, event) };
}
/** The diagram viewer of Canvas takes the same 3 px for a drag, and then opens nothing. */
const far = event => Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) >= 3;
/** A page follows only the moves, so the last one ends a drag. It is noted as well: Pause then also compares the exact look, because the path is not recorded. */
function drag(event) {
  if (!press) return;
  if (!press.dragged && far(event)) { press.dragged = true; skip('drag'); }
  Object.assign(press, { dx: event.clientX - press.clientX, dy: event.clientY - press.clientY });
}
/** A press on a list only opens it. */
const recordPress = (node, step) => { if (node.closest('select')) return; if (step.target) record(step); else skip('unnamed'); };

listen('pointerdown', down);
// After a choice in a native list, WebKit can miss the release. The next press then has no pointerdown.
listen('mousedown', event => { if (!press || far(event)) down(event); });
listen('pointermove', event => { if (event.buttons) drag(event); });
listen('pointerup', () => {
  if (!press?.dragged) return;
  const { node, step, dx, dy } = press; press = null;
  recordPress(node, { ...step, kind: 'drag', dx, dy });
});
// The view holds every scroll position. Only a turn that the page used for itself, or a pinch, can go unrecorded.
listen('wheel', event => setTimeout(() => { if (event.defaultPrevented) skip('zoom'); }));
listen('gesturechange', () => skip('zoom'));
listen('click', event => {
  const p = press; press = null;
  // Without a press of its own, a drag is recorded already, a label passed this click on, or a key caused it.
  if (!p) return;
  // If the pressed element moved away from under the pointer, the click goes to what holds both places.
  recordPress(p.node, p.node.isConnected && event.target !== p.node ? clickOn(event.target, event) : p.step);
});
listen('keydown', event => {
  const node = event.target, key = event.key === ' ' ? 'Space' : event.key;
  begin(node);
  if (event.isComposing || event.keyCode === 229 || ['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock'].includes(key)) return;
  // Letters in a field or a list are typing, which its edit records.
  const field = [...TEXT, 'password'].includes(node.type) || node.isContentEditable, typed = field || node.localName === 'select';
  const chord = event.metaKey || event.ctrlKey || event.altKey;
  if (chord || event.repeat || !TRACE_KEYS.includes(key) || key === 'Space' && field) {
    if (chord || !typed) skip('key');
    return;
  }
  const target = named(node);
  if (target) record({ kind: 'key', target, key, shift: event.shiftKey }); else skip('unnamed');
});
function edited({ type: kind, target: node }) {
  if (['checkbox', 'radio'].includes(node.type)) return; // The click or key that did it is recorded.
  const list = node.type === 'select-one';
  if (!list && !TEXT.includes(node.type)) return skip(SKIPPED[node.type] ?? 'rich-text');
  // The arrows of a number field did this. Their press would do it again.
  if (press?.node === node) press = null;
  // The page may have drawn the field again, so the recorded target counts, not the node.
  // A list that the page has put back since its last choice takes the next one as a new step.
  const target = named(node), last = trace.length > group ? trace.at(-1) : null;
  const more = ['input', 'change'].includes(last?.kind) && same(last.target, target)
    && (!list || choice === null || choice === last.value);
  // Enter, Tab, or a press elsewhere commits a text field again when it is repeated.
  if (!more && kind === 'change' && !list) return;
  if (!more && !target) return skip('unnamed');
  const step = more ? last : { kind, target, value: '' };
  if (!more) record(step);
  if (kind === 'change') step.kind = kind;
  // A choice is read at its first event, and a text at once when it is committed: the page may then clear either.
  if (list ? kind === 'input' || choice !== null : kind === 'change') store(step, node.value);
  typing = list || kind === 'change' ? null : { node, step };
  choice = null;
}
listen('input', edited);
listen('change', edited);
listen('submit', () => { submitted = true; tell(); });
// A press on Pause takes the focus away before Review can ask who had it: first from the field, then from the page.
listen('focusin', () => { held = blurred = null; });
// The first event of that counts, because the page may change, rename, or remove the field at each of them.
for (const type of ['change', 'blur']) listen(type, ({ target: node }) => {
  if (blurred?.node === node && performance.now() - blurred.at < 100) return;
  finish();
  blurred = { node, step: leaving(node), at: performance.now() };
});
// The first script of the page keeps this from it, and passes it on under another name.
window.addEventListener('dude-review-blur', () => {
  if (!playing) return;
  held = blurred && performance.now() - blurred.at < 100 ? blurred.node : null;
  if (held) leave(blurred.step);
}, { signal: lifetime.signal });

/** Tells Review how far this Play has come. It only guides the buttons; Pause asks for the facts. */
let home = null, moved = false, settling = null;
const tell = () => post({ type: 'dude-review-played', steps: trace.length, submitted,
  changed: moved || skipped.size > 0 || trace.length > repeated });
const resting = () => { try { return JSON.stringify(inspector.restingScrolls()); } catch { return ''; } };

// ---- Repeating: what a press, a key, or an edit does, by script ----

/** A field edited by script, which gets its `change` when the focus leaves it. */
let uncommitted = null;
// On macOS a press leaves a button, link, checkbox, or summary without focus.
const FOCUSED_BY_PRESS = 'input:not([type=checkbox], [type=radio], [type=button], [type=submit], [type=reset]), textarea, select, [contenteditable], [tabindex]'
  + (navigator.vendor.startsWith('Apple') ? '' : ', input, button, a[href], summary');
const PUSH_BUTTON = 'button, summary, input:is([type=button], [type=submit], [type=reset])';
const FOCUSABLE = ':is(a[href], button, input, select, textarea, summary, [tabindex], [contenteditable]):not(:disabled)';

function commit() {
  const node = uncommitted;
  uncommitted = null;
  if (node?.isConnected) send(node, new Event('change', { bubbles: true }));
}
/**
 * No browser lets a script move the focus in a frame that is out of reach, and many pages ask who has it before they
 * answer a key. So a copy keeps a focus of its own. Its page hears the same events and reads the same answer, and
 * nobody else loses the real one.
 */
let focused = null;
function focus(node) {
  const from = focused?.isConnected ? focused : null, to = node === document.body ? null : node ?? null;
  if (from === to) return;
  const fire = (target, relatedTarget, types) => {
    for (const type of types) if (target?.isConnected) send(target, new FocusEvent(type, { bubbles: type.length > 5, composed: true, relatedTarget }));
  };
  commit();
  focused = null; fire(from, to, ['blur', 'focusout']);
  focused = to; fire(to, from, ['focus', 'focusin']);
}
const native = { focus: HTMLElement.prototype.focus, blur: HTMLElement.prototype.blur };
function keepFocus() {
  Object.defineProperty(document, 'activeElement', { configurable: true, get: () => (focused?.isConnected ? focused : document.body) });
  HTMLElement.prototype.focus = function () { if (this.matches(FOCUSABLE) && this.getClientRects().length) focus(this); };
  HTMLElement.prototype.blur = function () { if (this === focused) focus(null); };
}
function releaseFocus() {
  delete document.activeElement;
  Object.assign(HTMLElement.prototype, native);
  focused = null;
}
/** Scripted moves do not follow a captured pointer either, so a copy keeps that as well. */
let captured = null;
const ownCapture = {
  setPointerCapture() { captured = this; },
  hasPointerCapture() { return captured === this; },
  releasePointerCapture() {
    if (captured !== this) return;
    captured = null;
    send(this, new PointerEvent('lostpointercapture', { bubbles: true, composed: true, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
  },
};
const nativeCapture = Object.fromEntries(Object.keys(ownCapture).map(name => [name, Element.prototype[name]]));
/** Waits up to 8 s for a still page on which `find` succeeds. A hidden window gets no frames, and its time does not count. */
async function settled(find) {
  let left = 8000, last = performance.now(), refusal;
  while (left > 0) {
    await new Promise(resolve => requestAnimationFrame(resolve));
    const now = performance.now();
    left -= Math.min(now - last, 100); last = now;
    try { inspector.assertReady(); return find(); } catch (error) { refusal = error; }
  }
  throw refusal;
}
/** The recorded point on the exact target, in view and not covered. */
function aim({ target, x, y, scrolled }) {
  const control = inspector.resolveTarget(target), root = document.scrollingElement ?? document.documentElement;
  inspector.scrollAround(control, scrolled);
  const point = () => { const r = control.getBoundingClientRect(); return { x: r.left + r.width * x, y: r.top + r.height * y }; };
  const hit = () => {
    const at = point(), node = document.elementFromPoint(at.x, at.y);
    return control.contains(node) && !node.closest(':disabled') ? { ...at, node } : null;
  };
  // Scrolling is not an action. Center the point itself, as the capture does; the recorded positions are restored later.
  if (!hit()) for (let port = control.parentElement ?? root; port; port = port.parentElement) {
    const at = point(), r = port === root ? { left: 0, top: 0, width: innerWidth, height: innerHeight } : port.getBoundingClientRect();
    port.scrollBy({ left: at.x - r.left - r.width / 2, top: at.y - r.top - r.height / 2, behavior: 'instant' });
  }
  const found = hit();
  if (!found) throw new Error('review_capture_mismatch');
  return found;
}
/** A page may listen to any of these events, so a click alone would not repeat a press. A drag is a press with moves before its end. */
async function repeatPress(step) {
  const { node, x, y } = await settled(() => aim(step));
  const init = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, detail: 1,
    pointerId: 1, pointerType: 'mouse', isPrimary: true };
  const mouse = send(node, new PointerEvent('pointerdown', { ...init, buttons: 1 }));
  if (mouse && send(node, new MouseEvent('mousedown', { ...init, buttons: 1 }))) focus(node.closest(FOCUSED_BY_PRESS));
  // The page can have captured the pointer by now, or moved or replaced the element.
  const under = () => captured ?? document.elementFromPoint(init.clientX, init.clientY) ?? document.documentElement;
  if (step.kind === 'drag') {
    // A page may follow the pointer only once in each frame.
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    for (const part of DRAG_MOVES) {
      await frame();
      Object.assign(init, { clientX: x + step.dx * part, clientY: y + step.dy * part });
      const to = under();
      send(to, new PointerEvent('pointermove', { ...init, buttons: 1 }));
      if (mouse) send(to, new MouseEvent('mousemove', { ...init, buttons: 1 }));
    }
    await frame();
  }
  const up = under();
  send(up, new PointerEvent('pointerup', init));
  captured?.releasePointerCapture();
  if (mouse) send(up, new MouseEvent('mouseup', init));
  // No browser sends a click if the page has replaced what was dragged. Otherwise it goes to what holds both places.
  if (step.kind === 'drag' && !node.isConnected) return;
  let both = node.isConnected ? node : under();
  while (!both.contains(up) && up.isConnected && both.parentElement) both = both.parentElement;
  send(both, new PointerEvent('click', init));
}
/** What a browser does by itself with a key that the page did not cancel. A scripted key event does none of it. */
function act(key, node) {
  if (key === 'Enter' && node.matches(`${PUSH_BUTTON}, a[href]`)
    || key === 'Space' && node.matches(`${PUSH_BUTTON}, input:is([type=checkbox], [type=radio])`)) node.click();
  else if (key === 'Enter' && node.localName === 'input') {
    commit();
    const button = [...node.form?.elements ?? []].find(e => e.type === 'submit');
    if (!button?.disabled) button?.click();
  } else if (key === 'Tab') focus(null);
  else if (key === 'Escape') {
    const dialog = node.closest('dialog:modal') ?? [...document.querySelectorAll('dialog:modal')].at(-1);
    if (dialog && send(dialog, new Event('cancel', { cancelable: true }))) dialog.close();
  } else if (key.startsWith('Arrow') && node.type === 'radio') {
    const radios = [...document.querySelectorAll('input[type=radio]')].filter(r => r.name === node.name && r.form === node.form && !r.disabled);
    const next = radios.at((radios.indexOf(node) + (['ArrowDown', 'ArrowRight'].includes(key) ? 1 : -1)) % radios.length);
    focus(next);
    next.click();
  }
}
async function repeatKey(step) {
  const node = await settled(() => inspector.resolveTarget(step.target));
  focus(node);
  const init = { key: step.key === 'Space' ? ' ' : step.key, code: step.key, shiftKey: step.shift,
    bubbles: true, cancelable: true, composed: true, view: window };
  // Space presses a button or a box when it comes up again. Everything else happens on the way down.
  // What the page does with the key can move the focus, and the browser goes on from there.
  const down = send(node, new KeyboardEvent('keydown', init)), space = step.key === 'Space';
  if (down && !space) act(step.key, document.activeElement);
  const up = send(document.activeElement, new KeyboardEvent('keyup', init));
  if (down && up && space && document.activeElement === node) act(step.key, node);
}
async function repeatEdit({ kind, target, value }) {
  const node = await settled(() => {
    const found = inspector.resolveTarget(target);
    if (found.disabled || found.localName === 'select' && ![...found.options].some(o => o.value === value)) throw new Error('review_capture_mismatch');
    return found;
  });
  const list = node.localName === 'select';
  focus(node);
  // Like the capture, leave a committed value alone that is already there.
  if (node.value !== value || !list && kind === 'input' && value) {
    // The setter of the browser itself, because a framework may watch the element's own.
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value').set.call(node, value);
    send(node, new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: value }));
    uncommitted = node;
  }
  if (list) commit(); else if (kind === 'change') focus(null);
}

const REPEAT = { click: repeatPress, drag: repeatPress, key: repeatKey, input: repeatEdit, change: repeatEdit };

// ---- What Review may ask ----

/** Every comparison is made without focus, because its ring and its scroll position are nobody's action. */
async function look(view) {
  leave(leaving(document.activeElement));
  document.activeElement?.blur();
  const seen = await (view ? inspector.restoreView(view) : inspector.readView());
  if (view) watch.observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  return { ...seen, stateRevision: await inspector.stateRevision(), exactRevision: await inspector.stateRevision(true), rest: inspector.restingScrolls() };
}
const OPERATIONS = {
  /** Records from now on. Asked again while it does, it answers that this document is still there, and can take the focus back. */
  play({ focus: back }) {
    if (!playing) {
      playing = true;
      watch.disconnect(); releaseFocus(); Object.assign(Element.prototype, nativeCapture);
      home ??= resting(); moved = resting() !== home;
    }
    if (back && held?.isConnected) held.focus({ preventScroll: true });
    tell();
  },
  freeze() {
    begin(document);
    playing = false; group = trace.length;
    if (document.activeElement !== document.body) held = document.activeElement;
    if (size(trace) > LARGE - 1024) throw new Error('review_document_too_large');
    return { trace, skipped: [...skipped], submitted };
  },
  async replay({ trace: steps }) {
    keepFocus(); Object.assign(Element.prototype, ownCapture);
    for (const step of steps) {
      // Nobody acts again at once, and a page can take some frames to remove what it closed.
      await inspector.layoutReady();
      await REPEAT[step.kind](step);
    }
    trace = steps; repeated = group = steps.length;
  },
  view: () => look(),
  restore: ({ view }) => look(view),
  at: ({ x, y }) => inspector.describeAt(x, y),
  selector: ({ selector, comment }) => ({ ...inspector.describeSelector(selector), ...(comment ? { point: inspector.commentPoint(selector) } : {}) }),
};

const position = n => Number.isFinite(n) && n >= 0 && n <= 1000000;
const flag = value => typeof value === 'boolean';
/** The fields of each operation, and nothing else. */
const FIELDS = {
  play: { focus: flag }, freeze: {}, view: {}, replay: { trace: validTrace },
  restore: { view: value => value && typeof value === 'object' },
  at: { x: position, y: position },
  selector: { selector: value => typeof value === 'string' && value.length > 0 && value.length <= 1024, comment: flag },
};
const ERRORS = ['review_not_ready', 'review_anchor_invalid', 'review_element_too_large',
  'review_document_too_large', 'review_transient_unsupported', 'review_capture_mismatch', 'review_invalid_input'];
const REASONS = [...Object.keys(UNSUPPORTED_REASONS), ...Object.keys(PAUSE_REASONS)];
let work = Promise.resolve();
window.addEventListener('message', event => {
  if (event.source !== parent || event.origin === 'null') return;
  const data = event.data;
  if (!data || data.type !== 'dude-review-query' || typeof data.channel !== 'string'
    || !/^[a-f0-9-]{36}$/.test(data.channel) || !Number.isSafeInteger(data.id) || data.id < 1
    || channel && (data.channel !== channel || event.origin !== origin) || !Object.hasOwn(FIELDS, data.op)) return;
  try { if (size(data) > (['restore', 'replay'].includes(data.op) ? LARGE : 4096)) return; } catch { return; }
  const fields = Object.entries(FIELDS[data.op]);
  if (Object.keys(data).length !== fields.length + 4 || !fields.every(([key, valid]) => Object.hasOwn(data, key) && valid(data[key]))) return;
  channel = data.channel; origin = event.origin;
  // One at a time: a recording ends before the page is read, and scrolling needs two layout turns.
  work = work.then(async () => {
    if (lifetime.signal.aborted) return;
    let answer;
    try { answer = { result: await OPERATIONS[data.op](data) ?? null }; } catch (cause) {
      answer = { error: ERRORS.includes(cause.message) ? cause.message : 'review_unavailable',
        ...(REASONS.includes(cause.reason) ? { reason: cause.reason } : {}) };
    }
    if (!lifetime.signal.aborted) post({ type: 'dude-review-result', id: data.id, ...answer });
  });
}, { signal: lifetime.signal });

/** A locked page that moves or changes is a reason to look again. In Play, scrolling only tells how far it has come. */
let notice = null;
const changed = () => {
  notice ??= requestAnimationFrame(() => { notice = null; post({ type: 'dude-review-changed' }); });
};
const watch = new MutationObserver(changed);
window.addEventListener('scroll', () => {
  if (!playing) return changed();
  // At once, and again while it goes on, so the last look comes after the last movement.
  settling ??= setTimeout(() => { settling = null; moved = resting() !== home; tell(); }, 100);
}, { capture: true, passive: true, signal: lifetime.signal });
window.addEventListener('pagehide', () => {
  lifetime.abort(); cancelAnimationFrame(notice); clearTimeout(settling); watch.disconnect();
}, { once: true });
// Tells this document from the next one in the same frame, before Review has a channel to it.
parent.postMessage({ type: 'dude-review-page', page: crypto.randomUUID() }, '*');
