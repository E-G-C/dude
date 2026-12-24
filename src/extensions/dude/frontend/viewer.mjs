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
  png: '<rect x="2" y="4" width="20" height="16" rx="2"/><circle cx="8" cy="10" r="2" fill="currentColor" stroke="none"/><path d="M22 15l-5-5-3 3-3-3-9 9v1a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5z" fill="currentColor" opacity="0.3" stroke="none"/>',
  svg: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/><line x1="14" y1="4" x2="10" y2="20"/>',
  close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  auto: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18" fill="currentColor" stroke="none"/>',
  dark: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  light: '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>',
};
const THEME_LABELS = { auto: 'Auto theme (click to switch to dark)', dark: 'Dark mode (click to switch to light)', light: 'Light mode (click to switch to auto)' };

function element(name, attributes) {
  const node = document.createElement(name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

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
  // A sandboxed frame blocks downloads without an error, so nothing else would tell.
  if (self !== top && self.origin === 'null') throw new Error('Downloads are blocked in a sandboxed frame.');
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

export function closeViewer() {
  closeOpenViewer?.();
}

/**
 * Show one drawing in the whole window.
 * @param {object} options
 * @param {string} options.svg The drawing's markup, with a viewBox. Pele has escaped the author's text in it.
 * @param {HTMLElement} options.opener Gets the focus back. The viewer lies beside it, so it belongs to the same drawer or dialog.
 * @param {(mode: 'dark' | 'light') => Record<string, string>} [options.tokens] Canvas's CSS variables for one mode.
 */
export function openViewer({ svg, opener, tokens = () => ({}) }) {
  closeViewer();
  // Canvas may hide or remove the diagram while this file loads, or while it is open here.
  const gone = () => !opener.getClientRects().length;
  if (gone()) return;
  const controller = new AbortController();
  const on = (target, type, listener, options) => target.addEventListener(type, listener, { signal: controller.signal, ...options });
  // A modal dialog covers every layer of Canvas, its other dialogs too, and nothing below it reacts.
  const overlay = element('dialog', { class: 'dude-viewer', 'aria-label': 'Diagram viewer', tabindex: '-1' });
  const stage = element('div', { class: 'dude-viewer-stage' });
  const message = element('p', { class: 'dude-viewer-message', role: 'alert' });
  const toolbar = element('div', { class: 'dude-viewer-toolbar', role: 'toolbar', 'aria-label': 'Diagram viewer controls' });
  const template = element('template', {});
  template.innerHTML = svg;
  const original = template.content.firstElementChild, drawing = original.cloneNode(true), { width, height } = original.viewBox.baseVal;

  let state = { imageWidth: width, imageHeight: height };
  /** firstView or fitToScreen until someone zooms or moves, so that the drawing stays whole when the window changes. */
  let untouched = firstView;
  const show = (next, view = null) => {
    state = next;
    untouched = view;
    // A new size instead of a CSS scale keeps the drawing sharp.
    const shownWidth = width * state.scale, shownHeight = height * state.scale;
    drawing.style.width = `${shownWidth}px`;
    drawing.style.height = `${shownHeight}px`;
    drawing.style.transform = `translate(${state.offsetX - shownWidth / 2}px, ${state.offsetY - shownHeight / 2}px)`;
  };
  const zoom = (factor, x, y) => show(zoomBy(state, factor, x, y)), move = (x, y) => show(pan(state, x, y)), fit = () => show(fitToScreen(state), fitToScreen);
  const zoomAt = (factor, { clientX, clientY }) => zoom(factor, clientX - state.containerWidth / 2, clientY - state.containerHeight / 2);
  const resize = (containerWidth, containerHeight) => {
    const next = { ...state, containerWidth, containerHeight };
    show(untouched ? untouched(next) : clampBoundary(next), untouched);
  };

  const background = () => getComputedStyle(overlay).backgroundColor;
  const standalone = scale => {
    const copy = original.cloneNode(true), parts = [copy, ...copy.querySelectorAll('*')];
    [drawing, ...drawing.querySelectorAll('*')].forEach((shown, index) => resolveVariables(shown, parts[index]));
    copy.setAttribute('width', Math.round(width * scale));
    copy.setAttribute('height', Math.round(height * scale));
    copy.style.backgroundColor = background();
    return new XMLSerializer().serializeToString(copy);
  };
  /** The whole drawing on the viewer's background, sharp even if the window shows it small. */
  const picture = async () => {
    const scale = Math.min(Math.max(PICTURE_SCALE, state.scale), MAX_PICTURE / Math.max(width, height)), image = await loadPicture(standalone(scale));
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
  const copyPng = () => attempt(async () => {
    // WebKit allows this only right in the click, so the picture follows as a promise.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture() })]);
    copyButton.classList.add('dude-viewer-copied');
    setTimeout(() => copyButton.classList.remove('dude-viewer-copied'), 1000);
  }, 'Couldn’t copy the picture here.');
  const savePng = () => attempt(async () => save(await picture(), 'diagram.png'), 'Couldn’t save the file here.');
  const saveSvg = () => attempt(async () => save(new Blob([standalone(1)], { type: 'image/svg+xml' }), 'diagram.svg'), 'Couldn’t save the file here.');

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
  const copyButton = tool('copy', 'Copy as PNG', copyPng);
  tool('png', 'Download as PNG', savePng);
  tool('svg', 'Download as SVG', saveSvg);
  separator();
  const themeButton = tool('auto', THEME_LABELS.auto, toggleTheme);
  separator();
  tool('close', 'Close viewer', closeViewer);

  // A mouse wheel zooms one step per event. It counts in lines, or in whole notches: multiples of 4.000244140625
  // on macOS (0.1 line; Mapbox GL looks for the same number), 100 or 120 on Windows and Linux.
  // A trackpad zooms by distance, one step for 120 of wheelDeltaY.
  // Chromium reports pinching as Ctrl + wheel, where about 10 of deltaY are one step.
  on(overlay, 'wheel', event => {
    event.preventDefault();
    const { deltaY } = event, mouse = event.deltaMode || [4.000244140625, 100, 120].some(notch => deltaY % notch === 0);
    const steps = mouse ? -Math.sign(deltaY) : event.ctrlKey ? -deltaY / 10 : event.wheelDeltaY / 120;
    if (steps) zoomAt(WHEEL_STEP ** Math.min(1, Math.max(-1, steps)), event);
  }, { passive: false });
  // WebKit has its own events for pinching.
  let pinched = 1;
  on(overlay, 'gesturestart', event => {
    event.preventDefault();
    pinched = 1;
  });
  on(overlay, 'gesturechange', event => {
    event.preventDefault();
    zoomAt(event.scale / pinched, event);
    pinched = event.scale;
  });

  // The captured pointer keeps dragging outside the window, and touch works the same way.
  let start = null, last = null, moved = false;
  on(stage, 'pointerdown', event => {
    if (event.button !== 0 || last) return;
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
  // The click comes last, so nothing of it reaches the page below.
  on(stage, 'click', () => { if (!moved) closeViewer(); });

  const keys = {
    Escape: closeViewer, '+': () => zoom(BUTTON_STEP), '=': () => zoom(BUTTON_STEP), '-': () => zoom(1 / BUTTON_STEP), 0: fit,
    ArrowLeft: () => move(KEY_PAN, 0), ArrowRight: () => move(-KEY_PAN, 0), ArrowUp: () => move(0, KEY_PAN), ArrowDown: () => move(0, -KEY_PAN),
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
  stage.append(drawing);
  overlay.append(stage, message);
  // Still without a button, so the dialog itself gets the focus and no tooltip flashes.
  overlay.showModal();
  overlay.append(toolbar);
  resize(stage.clientWidth, stage.clientHeight);
  observer.observe(stage);
}
