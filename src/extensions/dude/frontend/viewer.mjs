/*!
 * Diagram viewer for Dude Canvas, ported from the lightbox of Expand 0.0.6
 * (https://github.com/E-G-C/expand, commit 7737665: content/lightbox.js,
 * viewport.js, toolbar.js, export.js, and theme.js).
 *
 * MIT License
 *
 * Copyright (c) 2026 Enrique Gonzalez
 * Toolbar icons based on Feather: Copyright (c) 2013-2017 Cole Bemis
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

const MIN_SCALE = 0.2, MAX_SCALE = 20, WHEEL_STEP = 1.1, BUTTON_STEP = 1.2;
const KEY_PAN = 50, DRAG_TOLERANCE = 3;
/** What the toolbar covers at the bottom of the window, in pixels. */
const TOOLBAR_SPACE = 82;
/** The map on the page opens with text at least this large: 12 px where the page has 14, like its other diagrams. */
const READABLE = 12 / 14;
/** An exported picture has at least twice the drawing's own size, and at most 4096 pixels on its longest side. */
const PICTURE_SCALE = 2, MAX_PICTURE = 4096;

/* ------------------------------------------------ Zoom and pan (viewport.js) */

/** The scale that shows the whole drawing above the toolbar. */
const fitScale = state => Math.min(state.containerWidth / state.imageWidth, Math.max(1, state.containerHeight - TOOLBAR_SPACE) / state.imageHeight);
/** From 0.2 to 20 times, or less if a very large drawing needs that to be seen whole. */
const clampScale = (state, scale) => Math.min(MAX_SCALE, Math.max(Math.min(MIN_SCALE, fitScale(state)), scale));

/** Any part of the drawing can be moved to the middle of the window, and no part gets lost. Offsets count from the middle. */
function clampBoundary(state) {
  const limit = (scaled, container) => Math.max(scaled / 2, Math.abs(scaled - container) / 2, container * 0.15);
  const x = limit(state.imageWidth * state.scale, state.containerWidth), y = limit(state.imageHeight * state.scale, state.containerHeight);
  return { ...state, offsetX: Math.min(x, Math.max(-x, state.offsetX)), offsetY: Math.min(y, Math.max(-y, state.offsetY)) };
}

/** The whole drawing in the middle of the window, or just high enough to end above the toolbar. */
const whole = (state, scale) => clampBoundary({ ...state, scale, offsetX: 0,
  offsetY: Math.min(0, (state.containerHeight - state.imageHeight * scale) / 2 - TOOLBAR_SPACE) });
/** The drawing's own size if it fits, otherwise fitted to the window. */
const firstView = state => whole(state, Math.min(1, fitScale(state)));
const fitToScreen = state => whole(state, clampScale(state, fitScale(state)));

/**
 * For the map on the page: whole if its text stays readable, otherwise from the top left corner, where the prerequisites begin.
 * `first` is where the first box starts and ends along x and y, in parts of the drawing. It is always in view.
 */
function readableView(state, first) {
  if (fitScale(state) >= READABLE) return firstView(state);
  const { containerWidth, containerHeight } = state, width = state.imageWidth * READABLE, height = state.imageHeight * READABLE;
  const begin = (size, container, free, [from, to]) => (size - container) / 2 + (to * size > free ? (free - (from + to) * size) / 2 : 0);
  const view = whole(state, READABLE), free = containerHeight - TOOLBAR_SPACE;
  if (width > containerWidth) view.offsetX = begin(width, containerWidth, containerWidth, first.x);
  if (height > free) view.offsetY = begin(height, containerHeight, free, first.y);
  return clampBoundary(view);
}

/** Zoom around one point, by default the middle of the window. */
function zoomBy(state, factor, x = 0, y = 0) {
  const scale = clampScale(state, state.scale * factor), ratio = scale / state.scale;
  return clampBoundary({ ...state, scale, offsetX: x - (x - state.offsetX) * ratio, offsetY: y - (y - state.offsetY) * ratio });
}

const pan = (state, x, y) => clampBoundary({ ...state, offsetX: state.offsetX + x, offsetY: state.offsetY + y });

/** The pure functions, for tests. */
export const viewport = { clampBoundary, firstView, fitToScreen, zoomBy, pan };

/* ----------------------------------------------------- Toolbar (toolbar.js) */

const ICONS = {
  zoomIn: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/>',
  zoomOut: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="8" y1="11" x2="14" y2="11"/>',
  fit: '<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  copySvg: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/><path d="M14 13.5l-2 2 2 2M17 13.5l2 2-2 2" stroke-width="1.5"/>',
  png: '<rect x="2" y="4" width="20" height="16" rx="2"/><circle cx="8" cy="10" r="2" fill="currentColor" stroke="none"/><path d="M22 15l-5-5-3 3-3-3-9 9v1a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5z" fill="currentColor" opacity="0.3" stroke="none"/>',
  svg: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/><line x1="14" y1="4" x2="10" y2="20"/>',
  close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  auto: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18" fill="currentColor" stroke="none"/>',
  dark: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  light: '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>',
};
const THEME_LABELS = { auto: 'Auto theme (click to switch to dark)', dark: 'Dark mode (click to switch to light)', light: 'Light mode (click to switch to auto)' };

function setAttributes(node, attributes) {
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}
const element = (name, attributes) => setAttributes(document.createElement(name), attributes);

/** The label is also the tooltip, through the style sheet. */
function setTool(button, icon, label) {
  button.setAttribute('aria-label', label);
  button.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[icon]}</svg>`;
  return button;
}

/* ------------------------------------------------------- Export (export.js) */

/** CSS variables exist only in this page, so a copy that leaves it gets the values they have now. */
function resolveVariables(shown, copy) {
  const values = getComputedStyle(shown);
  for (const { name, value } of [...copy.attributes]) {
    if (name !== 'style' && value.includes('var(')) copy.setAttribute(name, values.getPropertyValue(name));
  }
  for (const name of [...copy.style]) {
    if (name.startsWith('--')) copy.style.removeProperty(name);
    else if (copy.style.getPropertyValue(name).includes('var(')) copy.style.setProperty(name, values.getPropertyValue(name));
  }
}

function loadPicture(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('The drawing did not load as a picture.'));
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
  });
}

function save(blob, name) {
  const link = element('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/* ------------------------------------------------------- Viewer (lightbox.js) */

let closeOpenViewer = null;
/** null follows Canvas; 'dark' and 'light' change only the viewer. Remembered while the page is open. */
let theme = null;
/** For a second after a click on a save button, because a double-click would open two dialogs. */
let saving = false;

export function closeViewer() {
  closeOpenViewer?.();
}

/**
 * A stage for one drawing, with a toolbar: zoom, move, copy, and save. It fills `host`, the viewer or the map on the page.
 * @param {object} options
 * @param {HTMLElement} options.host
 * @param {(state: any) => any} options.opening The first view.
 * @param {(box: string | undefined) => void} options.onClick Called after a click, with the ID of the box under it. A drag is no click.
 * @param {AbortSignal} [options.signal] Ends everything.
 */
function createStage({ host, opening, onClick, signal }) {
  const on = (target, type, listener, options) => target.addEventListener(type, listener, { signal, ...options });
  const stage = element('div', { class: 'dude-viewer-stage' });
  const message = element('p', { class: 'dude-viewer-message', role: 'alert' });
  const toolbar = element('div', { class: 'dude-viewer-toolbar', role: 'toolbar', 'aria-label': 'Diagram viewer controls' });

  /** `drawing` is on the stage. `original` lacks what this file adds to it there. */
  let original, drawing, state = {};
  /** The opening view or fitToScreen until someone zooms or moves, so that it still fits when the window changes. */
  let untouched = opening;
  const show = (next, view = null) => {
    state = next;
    untouched = view;
    // A new size instead of a CSS scale keeps the drawing sharp.
    const width = state.imageWidth * state.scale, height = state.imageHeight * state.scale;
    drawing.style.width = `${width}px`;
    drawing.style.height = `${height}px`;
    drawing.style.transform = `translate(${state.offsetX - width / 2}px, ${state.offsetY - height / 2}px)`;
  };
  const zoom = (factor, x, y) => show(zoomBy(state, factor, x, y)), move = (x, y) => show(pan(state, x, y)), fit = () => show(fitToScreen(state), fitToScreen);
  const zoomAt = (factor, { clientX, clientY }) => {
    const { left, top } = stage.getBoundingClientRect();
    zoom(factor, clientX - left - state.containerWidth / 2, clientY - top - state.containerHeight / 2);
  };
  const settle = next => show(untouched ? untouched(next) : clampBoundary(next), untouched);
  const resize = (containerWidth, containerHeight) => settle({ ...state, containerWidth, containerHeight });
  /** @param {string} svg The drawing's markup, with a viewBox. Pele has escaped the author's text in it. */
  const draw = svg => {
    const template = element('template', {}), { imageWidth, imageHeight, scale, offsetX, offsetY } = state;
    template.innerHTML = svg;
    original = template.content.firstElementChild;
    drawing = original.cloneNode(true);
    stage.replaceChildren(drawing);
    const { width, height } = original.viewBox.baseVal;
    state = { ...state, imageWidth: width, imageHeight: height };
    // In the place of an earlier drawing, the top left corner stays where it was.
    if (scale) settle({ ...state, offsetX: offsetX + (width - imageWidth) * scale / 2, offsetY: offsetY + (height - imageHeight) * scale / 2 });
  };

  const background = () => getComputedStyle(host).backgroundColor;
  const standalone = scale => {
    const copy = original.cloneNode(true), shown = [drawing, ...drawing.querySelectorAll('*')];
    [copy, ...copy.querySelectorAll('*')].forEach((part, index) => resolveVariables(shown[index], part));
    copy.setAttribute('width', Math.round(state.imageWidth * scale));
    copy.setAttribute('height', Math.round(state.imageHeight * scale));
    copy.style.backgroundColor = background();
    return new XMLSerializer().serializeToString(copy);
  };
  /** The whole drawing on the viewer's background, sharp even if the window shows it small. */
  const picture = async () => {
    const { imageWidth: width, imageHeight: height } = state, scale = Math.min(Math.max(PICTURE_SCALE, state.scale), MAX_PICTURE / Math.max(width, height)), image = await loadPicture(standalone(scale));
    const canvas = element('canvas', { width: Math.round(width * scale), height: Math.round(height * scale) }), context = canvas.getContext('2d');
    context.fillStyle = background();
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve, reject) => { canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('The picture is empty.')))); });
  };

  let hiding;
  const attempt = async (work, failure) => {
    try { await work(); } catch (error) {
      console.error('Diagram viewer:', error);
      message.textContent = failure;
      clearTimeout(hiding);
      hiding = setTimeout(() => { message.textContent = ''; }, 5000);
    }
  };
  const copied = button => {
    button.classList.add('dude-viewer-copied');
    setTimeout(() => button.classList.remove('dude-viewer-copied'), 1000);
  };
  const copyPng = () => attempt(async () => {
    // WebKit allows this only right in the click, so the picture follows as a promise.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture() })]);
    copied(copyPngButton);
  }, 'Couldn’t copy the picture here.');
  const copySvg = () => attempt(async () => {
    await navigator.clipboard.writeText(standalone(1));
    copied(copySvgButton);
  }, 'Couldn’t copy the picture here.');
  /** Canvas's server opens the system's save dialog on macOS, where the Copilot app ignores downloads. Elsewhere it answers 501. */
  const saveAs = (name, make) => attempt(async () => {
    if (saving) return;
    saving = true;
    // This doesn't wait for the dialog: if that got lost behind another window, a later click opens a new one.
    setTimeout(() => { saving = false; }, 1000);
    const blob = await make(), answer = await fetch('/api/save-as', { method: 'POST', body: blob });
    if (answer.status === 501) save(blob, name);
    else if (!answer.ok) throw new Error(`Saving failed with ${answer.status}.`);
  }, 'Couldn’t save the file here.');

  const tool = (icon, label, action) => {
    const button = setTool(element('button', { type: 'button' }), icon, label);
    on(button, 'click', action);
    toolbar.append(button);
    return button;
  };
  const separator = () => toolbar.append(element('div', { class: 'dude-viewer-separator', 'aria-hidden': 'true' }));
  tool('zoomIn', 'Zoom in', () => zoom(BUTTON_STEP));
  tool('zoomOut', 'Zoom out', () => zoom(1 / BUTTON_STEP));
  tool('fit', 'Fit to screen', fit);
  separator();
  const copyPngButton = tool('copy', 'Copy as PNG', copyPng), copySvgButton = tool('copySvg', 'Copy as SVG', copySvg);
  tool('png', 'Save as PNG', () => saveAs('diagram.png', picture));
  tool('svg', 'Save as SVG', () => saveAs('diagram.svg', () => new Blob([standalone(1)], { type: 'image/svg+xml' })));

  // A mouse wheel zooms one step per event. It counts in lines, or in whole notches: multiples of 4.000244140625
  // on macOS (0.1 line; Mapbox GL looks for the same number), 100 or 120 on Windows and Linux.
  // A trackpad zooms by distance, one step for 120 of wheelDeltaY.
  // Chromium reports pinching as Ctrl + wheel, where about 10 of deltaY are one step.
  on(host, 'wheel', event => {
    event.preventDefault();
    const { deltaY } = event, mouse = event.deltaMode || [4.000244140625, 100, 120].some(notch => deltaY % notch === 0);
    const steps = mouse ? -Math.sign(deltaY) : event.ctrlKey ? -deltaY / 10 : event.wheelDeltaY / 120;
    if (steps) zoomAt(WHEEL_STEP ** Math.min(1, Math.max(-1, steps)), event);
  }, { passive: false });
  // WebKit has its own events for pinching.
  let pinched = 1;
  on(host, 'gesturestart', event => {
    event.preventDefault();
    pinched = 1;
  });
  on(host, 'gesturechange', event => {
    event.preventDefault();
    zoomAt(event.scale / pinched, event);
    pinched = event.scale;
  });

  // The captured pointer keeps dragging outside the window, and touch works the same way.
  let start = null, last = null, moved = false, pressed = null;
  on(stage, 'pointerdown', event => {
    if (event.button !== 0 || last) return;
    // Asked before the capture, because the click after it only knows the stage.
    pressed = event.target.closest('.pele-node');
    stage.setPointerCapture(event.pointerId);
    start = last = event;
    moved = false;
    stage.classList.add('dude-viewer-dragging');
  });
  on(stage, 'pointermove', event => {
    if (event.pointerId !== last?.pointerId) return;
    moved ||= Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) >= DRAG_TOLERANCE;
    if (!moved) return;
    move(event.clientX - last.clientX, event.clientY - last.clientY);
    last = event;
  });
  on(stage, 'lostpointercapture', () => {
    last = null;
    stage.classList.remove('dude-viewer-dragging');
  });
  // The click comes last, so nothing of it reaches the page below the viewer.
  // A screen reader's press is a click without a pointer, right on the box.
  on(stage, 'click', ({ target }) => {
    const box = (target.closest('.pele-node') ?? pressed)?.dataset.id, dragged = moved;
    moved = false;
    pressed = null;
    if (!dragged) onClick(box);
  });

  const keys = {
    '+': () => zoom(BUTTON_STEP), '=': () => zoom(BUTTON_STEP), '-': () => zoom(1 / BUTTON_STEP), 0: fit,
    ArrowLeft: () => move(KEY_PAN, 0), ArrowRight: () => move(-KEY_PAN, 0), ArrowUp: () => move(0, KEY_PAN), ArrowDown: () => move(0, -KEY_PAN),
  };
  host.append(stage, message);
  return { stage, toolbar, tool, separator, keys, draw, resize, move };
}

/**
 * Show one drawing in the whole window.
 * @param {object} options
 * @param {string} options.svg
 * @param {HTMLElement} options.opener Gets the focus back. The viewer lies beside it, so it belongs to the same drawer or dialog.
 * @param {(box: string) => void} [options.onPick] Called after a click on a box has closed the viewer.
 * @param {(mode: 'dark' | 'light') => Record<string, string>} [options.tokens] Canvas's CSS variables for one mode.
 */
export function openViewer({ svg, opener, onPick, tokens = () => ({}) }) {
  closeViewer();
  // Canvas may hide or remove the diagram while this file loads, or while it is open here.
  const gone = () => !opener.getClientRects().length;
  if (gone()) return;
  const controller = new AbortController();
  const on = (target, type, listener, options) => target.addEventListener(type, listener, { signal: controller.signal, ...options });
  // A modal dialog covers every layer of Canvas, its other dialogs too, and nothing below it reacts.
  const overlay = element('dialog', { class: 'dude-viewer', 'aria-label': 'Diagram viewer', tabindex: '-1' });
  const { stage, toolbar, tool, separator, keys: stageKeys, draw, resize } = createStage({ host: overlay, opening: firstView, signal: controller.signal, onClick(box) {
    closeViewer();
    if (box) onPick?.(box);
  } });

  const applyTheme = () => {
    overlay.removeAttribute('style');
    // The mode that Canvas already shows needs nothing. That also keeps the GitHub app's own colors, if Canvas follows them.
    const values = theme && theme !== getComputedStyle(opener).colorScheme ? tokens(theme) : {};
    for (const [name, value] of Object.entries(values)) overlay.style.setProperty(name, value);
    setTool(themeButton, theme ?? 'auto', THEME_LABELS[theme ?? 'auto']);
  };
  const toggleTheme = () => {
    theme = theme === null ? 'dark' : theme === 'dark' ? 'light' : null;
    applyTheme();
  };

  separator();
  const themeButton = tool('auto', THEME_LABELS.auto, toggleTheme);
  separator();
  tool('close', 'Close viewer', closeViewer);

  const keys = {
    ...stageKeys, Escape: closeViewer,
    Tab: event => {
      const buttons = [...toolbar.querySelectorAll('button')], at = buttons.indexOf(document.activeElement);
      buttons.at((event.shiftKey ? Math.max(at, 0) - 1 : at + 1) % buttons.length).focus();
    },
  };
  // First in line, so that no shortcut of Canvas and no drawer below hears a key.
  on(document, 'keydown', event => {
    event.stopPropagation();
    if (event.ctrlKey || event.metaKey || event.altKey || !Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    keys[event.key](event);
  }, { capture: true });
  // Should the browser close the dialog itself, everything else ends too.
  on(overlay, 'close', closeViewer);

  const observer = new ResizeObserver(([{ contentRect }]) => {
    if (gone()) closeViewer();
    else resize(contentRect.width, contentRect.height);
  });
  const page = document.documentElement.style, { overflow, paddingRight } = page;
  closeOpenViewer = () => {
    closeOpenViewer = null;
    controller.abort();
    observer.disconnect();
    overlay.remove();
    Object.assign(page, { overflow, paddingRight });
    opener.focus({ preventScroll: true });
  };

  // The page below can't scroll and shows no scroll bar. The padding keeps its width, so nothing moves.
  page.paddingRight = `${innerWidth - document.documentElement.clientWidth}px`;
  page.overflow = 'hidden';
  opener.after(overlay);
  applyTheme();
  draw(svg);
  // Still without a button, so the dialog itself gets the focus and no tooltip flashes.
  overlay.showModal();
  overlay.append(toolbar);
  resize(stage.clientWidth, stage.clientHeight);
  observer.observe(stage);
}

/* ------------------------------------------- Canvas's own diagrams (not in Expand) */

/** How a box shows its state besides the word: the symbol of the page's Glyph, and an outline by color, width, and dashes. */
const STATES = {
  '': ['', 'fg-muted'], done: ['✓', 'fg-muted'], res: ['–', 'fg-muted'], up: ['○', 'border-control', '', '4 3'],
  cur: ['◉', 'accent-fg', '3px'], blk: ['✕', 'danger-fg', '3px'], gate: ['!', 'attention-fg', '3px'],
};
/** Wide boxes close together, so that a whole diagram opens as large as possible. */
const SPACING = { flowchart: { wrappingWidth: 260, nodeSpacing: 10, rankSpacing: 24 } };

/** Everything but letters, digits, spaces, full stops, and commas as #code;, so that no title can mean something to Mermaid. */
const literal = value => value.trim().replace(/[^\p{L}\p{N} .,]/gu, char => `#${char.codePointAt(0)};`);

/**
 * A diagram as Mermaid text. Box n3 is the fourth of all boxes. A group without a heading only lists its boxes.
 * @typedef {{ id: string, k: string, label: string, sub?: string, icon?: boolean, opens?: boolean }} Box
 * @param {'LR' | 'TB'} direction @param {{ id?: string, heading?: string, boxes: Box[] }[]} groups @param {string[][]} edges as in Dag
 */
function flowchart(direction, groups, edges) {
  const ids = new Map(groups.flatMap(({ boxes }) => boxes).map(({ id }, at) => [id, `n${at}`]));
  const box = ({ id, k, label, sub, icon }) => `${ids.get(id)}["<b>${literal(`${icon ? '' : STATES[k][0]} ${label}`)}</b>${sub ? `<br/>${literal(sub)}` : ''}"]`;
  const lines = groups.flatMap(({ id, heading, boxes }, at) => {
    if (!heading) return boxes.map(box);
    // Only a team's group has an ID, for the arrow to it. Nothing links its boxes, so Pele would put all in one row. Invisible links make rows of four.
    const rows = id ? boxes.slice(4).map((below, index) => `${ids.get(boxes[index].id)} ~~~ ${ids.get(below.id)}`) : [];
    ids.set(id, `g${at}`);
    return [`subgraph g${at}["${literal(heading)}"]`, ...boxes.map(box), ...rows, 'end'];
  });
  for (const [from, to, kind = '', label = ''] of edges) {
    lines.push(`${ids.get(from)} ${kind.includes('loop') ? '-.->' : kind.includes('both') ? '<==>' : '-->'}${label && `|"${literal(label)}"|`} ${ids.get(to)}`);
  }
  return `flowchart ${direction}\n${lines.join('\n')}`;
}

/**
 * Pele's drawing of that text in the font of `place`, with each state's outline and the page's quieter second line.
 * As styles in the drawing, these colors follow the theme and stay in a copy.
 * @param {Function} render Pele's @param {string} source @param {Box[]} boxes @param {HTMLElement} place
 */
function paint(render, source, boxes, place) {
  const { fontSize, fontFamily } = getComputedStyle(place), template = element('template', {});
  template.innerHTML = render(source, { links: false, images: false, fontSize: parseFloat(fontSize), fontFamily, limit: 1e6, config: SPACING }).svg;
  const drawing = template.content.firstElementChild;
  drawing.classList.add('dude-own');
  for (const node of drawing.querySelectorAll('.pele-node')) {
    const { k, opens = true } = boxes[node.dataset.id.slice(1)], [, color, strokeWidth = '', strokeDasharray = ''] = STATES[k];
    Object.assign(node.querySelector('rect').style, { stroke: `var(--dude-${color})`, strokeWidth, strokeDasharray });
    node.classList.toggle('dude-opens', opens);
  }
  for (const line of drawing.querySelectorAll('.pele-node [font-weight] ~ tspan:not([font-weight])')) line.style.fill = 'var(--dude-fg-muted)';
  return drawing.outerHTML;
}

/**
 * What one of the page's diagrams shows now, for openViewer. A click on a box does what the box does on the page.
 * @param {Function} render Pele's @param {HTMLElement} page a Dag @param {string[][]} edges @param {boolean} [down] from top to bottom
 */
export function drawPage(render, page, edges, down) {
  const boxesOf = nodes => [...nodes].map(node => ({ node, id: node.dataset.n, k: node.dataset.k, icon: !node.querySelector('.dude-glyph'), opens: node.localName === 'button',
    label: node.querySelector('.dude-dag-label').textContent, sub: node.querySelector('.dude-dag-sub')?.textContent }));
  const groups = [...page.querySelectorAll('.dude-dag-col, .dude-band')].map(group => {
    // A phase has a progress bar after the words of its heading.
    const line = group.querySelector('p');
    return { id: group.dataset.n, heading: (line.firstElementChild ?? line).textContent, boxes: boxesOf(group.querySelectorAll('.dude-dag-node')) };
  });
  groups.push({ boxes: boxesOf([...page.querySelectorAll('.dude-dag-node')].filter(node => !node.closest('.dude-dag-col, .dude-band'))) });
  const boxes = groups.flatMap(group => group.boxes);
  return { svg: paint(render, flowchart(down ? 'TB' : 'LR', groups, edges), boxes, page), onPick(box) {
    const { node, opens } = boxes[box.slice(1)];
    if (!opens) return;
    // Focused first, because a task's details return the focus to it when they close.
    node.focus({ preventScroll: true });
    node.click();
  } };
}

/** The Workbench map. There is only one, and it stays while someone reads a feature. So it keeps its place and zoom. */
let map = null;

function createMap() {
  const frame = element('div', { class: 'dude-map-view', role: 'group', tabindex: '-1', 'aria-label': 'Prerequisite graph: prerequisites first, then the work that follows' });
  const self = { frame, drawn: '', svg: '', onPick: null, draw: null };
  const { stage, toolbar, keys, draw, resize, move } = createStage({ host: frame, opening: state => readableView(state, first()), onClick: box => box && self.onPick(box) });
  const first = () => {
    const [box, all] = [stage.querySelector('.pele-node'), stage.firstElementChild].map(node => node.getBoundingClientRect());
    return { x: [box.left, box.right].map(edge => (edge - all.left) / all.width), y: [box.top, box.bottom].map(edge => (edge - all.top) / all.height) };
  };
  /** @param {string} svg @param {{ id: string, name: string }[]} boxes */
  self.draw = (svg, boxes) => {
    const focused = frame.querySelector('.pele-node:focus')?.dataset.workPath;
    draw(svg);
    for (const node of stage.querySelectorAll('.pele-node')) {
      const { id, name } = boxes[node.dataset.id.slice(1)];
      // By data-work-path, the app returns to the feature that someone has read.
      setAttributes(node, { role: 'button', tabindex: '0', 'aria-label': name, 'data-work-path': id });
      if (id === focused) node.focus({ preventScroll: true });
    }
    for (const heading of stage.querySelectorAll('.pele-cluster-label')) setAttributes(heading, { role: 'heading', 'aria-level': '3' });
  };
  // WebKit paints no outline inside a drawing, so the focus ring is a part of it, after all others.
  const ring = setAttributes(document.createElementNS('http://www.w3.org/2000/svg', 'rect'), { class: 'dude-map-ring', rx: 7 });
  stage.addEventListener('focusout', () => ring.remove());
  stage.addEventListener('focusin', ({ target }) => {
    if (!target.matches('.pele-node:focus-visible')) return;
    const { x, y, width, height } = target.querySelector('rect').getBBox();
    stage.firstElementChild.append(setAttributes(ring, { transform: target.getAttribute('transform'), x: x - 5, y: y - 5, width: width + 10, height: height + 10 }));
    // The map moves only as far as this box needs.
    const box = target.getBoundingClientRect(), view = stage.getBoundingClientRect(), gap = 16;
    const by = (from, to, least, most) => (from < least ? least - from : to > most ? Math.max(least - from, most - to) : 0);
    const right = by(box.left, box.right, view.left + gap, view.right - gap), down = by(box.top, box.bottom, view.top + gap, view.bottom - TOOLBAR_SPACE);
    if (right || down) move(right, down);
  });
  frame.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const box = event.target.closest('.pele-node')?.dataset.id;
    const action = box && ['Enter', ' '].includes(event.key) ? () => self.onPick(box) : Object.hasOwn(keys, event.key) && keys[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  });
  frame.append(toolbar);
  // Without a size, it is off the page.
  new ResizeObserver(([{ contentRect: { width, height } }]) => { if (width) resize(width, height); }).observe(stage);
  return self;
}

/** Each box after all that lead to it, and equal ones by ID. @template {{ id: string, after: string[] }} T @param {T[]} boxes @returns {T[]} */
function prerequisitesFirst(boxes) {
  const byId = new Map(boxes.map(box => [box.id, box])), levels = new Map();
  const level = (box, trail = []) => {
    if (!levels.has(box)) {
      const before = box.after.map(id => byId.get(id)).filter(other => !trail.includes(other));
      levels.set(box, Math.max(0, ...before.map(other => 1 + level(other, [...trail, box]))));
    }
    return levels.get(box);
  };
  return [...boxes].sort((a, b) => level(a) - level(b) || a.id.localeCompare(b.id));
}

/**
 * Show all linked work in a frame of the page. It zooms and moves like in the viewer, and each box is a button.
 * Call it after every render: it draws again only if something has changed.
 * @param {Function} render Pele's @param {HTMLElement} place
 * @param {{ heading: string, boxes: (Box & { name: string, after: string[] })[] }[]} given `after` has the IDs of the prerequisites
 * @param {(id: string) => void} onOpen
 * @returns {{ svg: string, onPick: (box: string) => void }} the same drawing for openViewer
 */
export function showMap(render, place, given, onOpen) {
  map ??= createMap();
  if (map.frame.parentNode !== place) place.append(map.frame);
  const groups = given.map(({ heading, boxes }) => ({ heading, boxes: prerequisitesFirst(boxes) })), boxes = groups.flatMap(group => group.boxes);
  const source = flowchart('LR', groups, boxes.flatMap(({ id, after }) => after.map(before => [before, id]))), { fontSize, fontFamily } = getComputedStyle(place);
  map.onPick = box => onOpen(boxes[box.slice(1)].id);
  if (map.drawn !== source + fontSize + fontFamily) {
    map.drawn = source + fontSize + fontFamily;
    map.svg = paint(render, source, boxes, place);
    map.draw(map.svg, boxes);
  }
  return map;
}
