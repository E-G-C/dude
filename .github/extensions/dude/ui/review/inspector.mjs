// Adapted from Sharpie. Copyright (c) 2026 Enrique Gonzalez. MIT; see NOTICE.txt.
/**
 * Animated image frames are not represented by DOM geometry. Refuse those
 * sources rather than call a fresh first frame the user's reviewed pixels.
 * Shared by the file boundary and inline-image inspection in both DOM worlds.
 */
export function imageIsStatic(bytes) {
  const ascii = (start, length) => String.fromCharCode(...bytes.subarray(start, start + length));
  const le32 = i => (bytes[i] + bytes[i + 1] * 256 + bytes[i + 2] * 65536 + bytes[i + 3] * 16777216);
  const be32 = i => (bytes[i] * 16777216 + bytes[i + 1] * 65536 + bytes[i + 2] * 256 + bytes[i + 3]);
  if (bytes[0] === 137 && ascii(1, 3) === 'PNG') {
    let offset = 8;
    while (offset + 12 <= bytes.length) {
      const length = be32(offset), kind = ascii(offset + 4, 4);
      if (kind === 'acTL' || kind === 'fcTL' || kind === 'fdAT') return false;
      if (offset + length + 12 > bytes.length) return false;
      if (kind === 'IEND') return true;
      offset += length + 12;
    }
    return false;
  }
  if (ascii(0, 3) === 'GIF') {
    let offset = 13 + ((bytes[10] & 128) ? 3 * (2 << (bytes[10] & 7)) : 0), frames = 0;
    const skipBlocks = () => {
      while (offset < bytes.length) {
        const length = bytes[offset++];
        if (!length) return true;
        offset += length;
      }
      return false;
    };
    while (offset < bytes.length) {
      const kind = bytes[offset++];
      if (kind === 0x3b) return frames === 1;
      if (kind === 0x21) { offset++; if (!skipBlocks()) return false; }
      else if (kind === 0x2c) {
        if (++frames > 1 || offset + 9 > bytes.length) return false;
        const flags = bytes[offset + 8];
        offset += 9 + ((flags & 128) ? 3 * (2 << (flags & 7)) : 0) + 1;
        if (!skipBlocks()) return false;
      } else return false;
    }
    return false;
  }
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    let offset = 12;
    while (offset + 8 <= bytes.length) {
      const kind = ascii(offset, 4), length = le32(offset + 4);
      if (kind === 'ANIM' || kind === 'ANMF' || kind === 'VP8X' && (bytes[offset + 8] & 2)) return false;
      if (offset + length + 8 > bytes.length) return false;
      offset += length + 8 + length % 2;
    }
    return offset === bytes.length;
  }
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return true; // JPEG
  const svg = new TextDecoder().decode(bytes);
  return /<svg[\s>]/i.test(svg)
    && !/<\s*(?:animate\w*|set|discard|script|foreignObject)(?=[\s/>])/i.test(svg)
    && !/\banimation(?:-[a-z]+)?\s*:/i.test(svg);
}

/**
 * Every reason for `review_transient_unsupported`, in words for the reviewer. The
 * app and the capture name one of these and nothing else, so no text or markup
 * from a mock can reach a message.
 */
export const UNSUPPORTED_REASONS = Object.freeze({
  'icon-reference': 'An icon points to something other than one symbol on the same page.',
  'other-svg': 'An SVG drawing contains something that Review cannot check, such as a gradient, a pattern, an arrowhead marker, HTML, or an animation.',
  'paint-reference': 'The page uses a mask, or a color, clip, filter, or marker that points to another element.',
  'embedded-page': 'The page embeds another page or object.',
  video: 'The page shows a video.',
  'unreadable-image': 'An image is animated, damaged, or in a format that Review cannot check.',
  'unreadable-canvas': 'Review cannot read a canvas drawing on the page.',
});
/** Two more that only Pause names. A capture never repeats a form, and it waits for an animation like for any other. */
export const PAUSE_REASONS = Object.freeze({
  'form-submission': 'Capture cannot repeat a submitted form.',
  'endless-animation': 'An animation on this screen repeats forever, so the screen never stands still.',
});
/** What a recording leaves out, in words that complete "Review does not record ...". */
export const SKIPPED_ACTIONS = Object.freeze({
  drag: 'the exact path of a drag', zoom: 'a zoom with the wheel or trackpad', key: 'a shortcut or a held key', range: 'a slider',
  date: 'a date or time field', color: 'a color field',
  'multi-select': 'a list with several choices', 'rich-text': 'formatted text',
  'long-text': 'a text over 8 KB or with control characters',
  unnamed: 'an action on an element that it cannot tell from the others',
  password: 'a password', file: 'a chosen file',
});

/**
 * WebKit prints "Dec 6 at 9:09 PM" where Chromium prints "Dec 6, 9:09 PM". Between
 * a date and a clock time, and only there, "at" and a comma say the same.
 */
export function joinDates(text) {
  const month = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
  const date = `\\b(?:${month} \\d{1,2}(?:, (?:\\d{2}){1,2})?|\\d{1,2} ${month}(?: (?:\\d{2}){1,2})?)`;
  return text.replace(new RegExp(`(${date}) at (?=\\d{1,2}(?::\\d{2}|\\s?[AP]M)\\b)`, 'gi'), '$1, ');
}

/** The same closed scroll-record boundary is used by storage and both DOM worlds. */
export function validScrolls(value) {
  if (!Array.isArray(value) || value.length > 2000) return false;
  const selectors = new Set();
  for (const s of value) {
    if (!s || typeof s !== 'object' || Array.isArray(s) || Object.keys(s).length !== 3
      || typeof s.selector !== 'string' || !s.selector.trim() || s.selector.length > 1024
      || new TextEncoder().encode(s.selector).length > 1024
      || /[\u0000-\u001f\u007f]/u.test(s.selector) || selectors.has(s.selector)
      || !Number.isFinite(s.scrollLeft) || Math.abs(s.scrollLeft) > 1000000
      || !Number.isFinite(s.scrollTop) || s.scrollTop < 0 || s.scrollTop > 1000000) return false;
    selectors.add(s.selector);
  }
  return new TextEncoder().encode(JSON.stringify(value)).length <= 512 * 1024;
}

/** Actions one screen may take to reach, after repeated edits of a field are merged. */
export const TRACE_STEPS = 100;
/** Discrete keys only. Printable typing is recorded as the edit it produced. */
export const TRACE_KEYS = ['Enter', 'Space', 'Escape', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Home', 'End', 'PageUp', 'PageDown'];
/** Only both ends of a drag are recorded. It is repeated in a straight line, with a move at each of these parts of the way. */
export const DRAG_MOVES = [0.25, 0.5, 0.75, 1];

/**
 * The same closed action-record boundary is used by storage and the live
 * engine. A trace is whole or refused; nothing shortens or repairs one.
 */
export function validTrace(value) {
  const closed = (record, keys) => record && typeof record === 'object' && !Array.isArray(record)
    && Object.keys(record).length === keys.length && keys.every(k => Object.hasOwn(record, k));
  const text = (s, limit, refused = /[\u0000-\u001f\u007f\p{Cs}]/u) => typeof s === 'string'
    && !refused.test(s) && new TextEncoder().encode(s).length <= limit;
  return Array.isArray(value) && value.length <= TRACE_STEPS && value.every(step => {
    const target = step?.target;
    if (!closed(target, ['selector', 'tag', 'type', 'name']) || !text(target.selector, 1024) || !target.selector.trim()
      || !text(target.tag, 40) || !target.tag || !text(target.type, 40) || !text(target.name, 256)) return false;
    const point = [step.x, step.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1);
    const pixels = (...all) => all.every(n => Number.isFinite(n) && Math.abs(n) <= 1000000);
    // A press in an older draft does not say how far the areas around it were scrolled.
    const { scrolled = [], ...press } = step;
    const around = Array.isArray(scrolled) && scrolled.length <= 100 && scrolled.every(s => Array.isArray(s) && s.length === 3
      && Number.isSafeInteger(s[0]) && s[0] >= 0 && pixels(...s));
    if (step.kind === 'click') return closed(press, ['kind', 'target', 'x', 'y']) && point && around;
    // The distance is in CSS pixels, and a drag can end outside the window.
    if (step.kind === 'drag') return closed(press, ['kind', 'target', 'x', 'y', 'dx', 'dy']) && point && around && pixels(step.dx, step.dy);
    if (step.kind === 'key') return closed(step, ['kind', 'target', 'key', 'shift'])
      && TRACE_KEYS.includes(step.key) && typeof step.shift === 'boolean';
    // A password or chosen file never enters a trace, so it never reaches disk.
    return ['input', 'change'].includes(step.kind) && closed(step, ['kind', 'target', 'value'])
      && !['password', 'file'].includes(target.type) && text(step.value, 8192, /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\p{Cs}]/u);
  });
}

/**
 * Self-contained so capture can run it in a CDP isolated world with native DOM
 * APIs, independently of the untrusted document's bridge and JavaScript realm.
 */
export function createInspector(doc, win, staticImage = imageIsStatic, checkScrolls = validScrolls, sameDates = joinDates) {
  const STYLE_KEYS = ['color', 'background-color', 'background-image', 'font-family', 'font-size',
    'font-weight', 'line-height', 'letter-spacing', 'text-align', 'display', 'position', 'width',
    'height', 'margin', 'padding', 'gap', 'border', 'border-radius', 'opacity', 'transform',
    'visibility', 'overflow', 'clip-path', 'filter', 'box-shadow'];
  // Private signature evidence, not the bounded element.styles/report contract.
  const SVG_TAGS = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line',
    'polyline', 'polygon', 'text', 'tspan', 'title', 'desc', 'style', 'script', 'defs', 'symbol', 'use']);
  const SVG_ATTRIBUTES = ['d', 'points', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy',
    'r', 'rx', 'ry', 'width', 'height', 'pathLength', 'transform', 'viewBox', 'preserveAspectRatio'];
  const SVG_STYLES = ['fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-opacity',
    'stroke-width', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin',
    'stroke-miterlimit', 'clip-rule', 'paint-order', 'vector-effect', 'shape-rendering',
    'color-interpolation', 'color-rendering', 'mix-blend-mode', 'isolation',
    'd', 'x', 'y', 'cx', 'cy', 'r', 'rx', 'ry', 'transform-origin', 'transform-box',
    'translate', 'rotate', 'scale'];
  const round = n => Math.round(n * 100) / 100;
  const url = new URL(doc.URL);
  const resourceRoot = `${url.origin}${url.pathname.match(/^\/review-source\/[a-f0-9-]{36}\//)?.[0] ?? '/'}`;
  const normalize = s => String(s).replaceAll(resourceRoot, './');
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const layoutReady = () => new Promise(resolve => win.requestAnimationFrame(() => win.requestAnimationFrame(resolve)));
  const rootScroller = () => doc.scrollingElement ?? doc.documentElement;
  /** The message stays the plain code; `reason` is a key of UNSUPPORTED_REASONS. */
  const unsupported = reason => Object.assign(new Error('review_transient_unsupported'), { reason });
  const CLIPPING = new Set(['hidden', 'auto', 'scroll', 'clip']);
  function clientClip(node, style = win.getComputedStyle(node), rect = node.getBoundingClientRect()) {
    const x = CLIPPING.has(style.overflowX), y = CLIPPING.has(style.overflowY);
    if (node === rootScroller() || !x && !y) return null;
    const left = rect.left + node.clientLeft + win.scrollX, top = rect.top + node.clientTop + win.scrollY;
    return { x, y, left, top, right: left + node.clientWidth, bottom: top + node.clientHeight };
  }
  function effectiveClip(element) {
    const clip = { left: win.scrollX, top: win.scrollY,
      right: win.scrollX + win.innerWidth, bottom: win.scrollY + win.innerHeight };
    for (let p = element.parentElement; p; p = p.parentElement) {
      const b = clientClip(p);
      if (b?.x) { clip.left = Math.max(clip.left, b.left); clip.right = Math.min(clip.right, b.right); }
      if (b?.y) { clip.top = Math.max(clip.top, b.top); clip.bottom = Math.min(clip.bottom, b.bottom); }
    }
    return clip;
  }
  function scrollPort(node) {
    // WebKit alone calls a file input scrollable, and nobody can scroll one.
    if (node === rootScroller() || node.localName === 'input' && node.type === 'file' || !node.clientWidth || !node.clientHeight || !node.getClientRects().length) return false;
    const style = win.getComputedStyle(node);
    return ['auto', 'scroll', 'hidden'].includes(style.overflowX) && node.scrollWidth > node.clientWidth
      || ['auto', 'scroll', 'hidden'].includes(style.overflowY) && node.scrollHeight > node.clientHeight;
  }
  const scrollPorts = nodes => [doc.documentElement, doc.body, ...nodes].filter(e => e && scrollPort(e));
  /**
   * Where Pause locks one area: as it stands, or 4 px before an end it touches, because the capture's browser
   * can end up to 1.5 px sooner. Positions are negative where an area scrolls to the left or upward.
   */
  function restAt(node) {
    const rest = (at, range) => (Math.abs(at) > range - 4 ? Math.sign(at) * Math.max(0, range - 4) || 0 : at);
    const [left, top] = node === rootScroller() ? [round(win.scrollX), round(win.scrollY)] : [node.scrollLeft, node.scrollTop];
    return { scrollLeft: rest(left, node.scrollWidth - node.clientWidth), scrollTop: rest(top, node.scrollHeight - node.clientHeight) };
  }
  function restingScrolls() {
    const page = restAt(rootScroller());
    return { scrollX: page.scrollLeft, scrollY: page.scrollTop,
      scrolls: scrollPorts(doc.querySelectorAll('body *')).map(node => ({ ...scrollRecord(node), ...restAt(node) })) };
  }
  function scrollRecord(node) {
    const selector = selectorFor(node);
    if (!selector || matches(selector) !== 1) throw new Error('review_anchor_invalid');
    const record = { selector, scrollLeft: node.scrollLeft, scrollTop: node.scrollTop };
    if (!checkScrolls([record])) throw new Error('review_document_too_large');
    return record;
  }
  function checkInlineImage(src) {
    if (!src.startsWith('data:')) return;
    try {
      const comma = src.indexOf(',');
      if (comma < 0 || src.length > 12 * 1024 * 1024) throw new Error();
      const header = src.slice(0, comma), data = src.slice(comma + 1);
      const bytes = /;base64$/i.test(header)
        ? Uint8Array.from(win.atob(data), c => c.charCodeAt(0))
        : new TextEncoder().encode(decodeURIComponent(data));
      if (!staticImage(bytes)) throw new Error();
    } catch { throw unsupported('unreadable-image'); }
  }
  const matches = selector => {
    try { return doc.querySelectorAll(selector).length; } catch { return 0; }
  };
  /** The one <symbol> on this page that a <use> draws. Anything else it could point to is refused. */
  function drawn(use) {
    const href = use.getAttributeNS(null, 'href') ?? '';
    const found = /^#./.test(href) ? doc.querySelectorAll(`[id="${win.CSS.escape(href.slice(1))}"]`) : [];
    if (found.length !== 1 || !(found[0] instanceof win.SVGSymbolElement) || found[0].querySelector('use')
      || use.hasAttribute('xlink:href') || use.hasAttributeNS('http://www.w3.org/1999/xlink', 'href')) throw unsupported('icon-reference');
    return found[0];
  }
  function selectorFor(element) {
    if (element === doc.documentElement) return 'html';
    if (element === doc.body) return 'body';
    const parts = [];
    for (let node = element; node && parts.length < 12; node = node.parentElement) {
      if (node.id) { parts.unshift(`#${win.CSS.escape(node.id)}`); break; }
      let part = node.localName;
      const classes = [...node.classList].filter(n => n.length < 40
        && !/^(is-|js-|ng-|css-|sc-|active$|open$)/.test(n) && !/\d{4,}/.test(n)).slice(0, 2);
      if (classes.length) part += `.${classes.map(n => win.CSS.escape(n)).join('.')}`;
      if (node.parentElement) {
        const siblings = [...node.parentElement.children].filter(n => n.localName === node.localName);
        if (siblings.length > 1) part += `:nth-of-type(${siblings.indexOf(node) + 1})`;
      }
      parts.unshift(part);
      if (matches(parts.join(' > ')) === 1) return parts.join(' > ');
    }
    return parts.join(' > ');
  }
  function visible(element, clip = effectiveClip(element)) {
    const r = element.getBoundingClientRect(), style = win.getComputedStyle(element);
    if (!r.width || !r.height || style.visibility !== 'visible' || style.display === 'none'
      || Number(style.opacity) === 0) return false;
    return clip.left < clip.right && clip.top < clip.bottom
      && r.right + win.scrollX > clip.left && r.left + win.scrollX < clip.right
      && r.bottom + win.scrollY > clip.top && r.top + win.scrollY < clip.bottom;
  }
  function describeElement(element) {
    if (!element || !element.isConnected) throw new Error('review_anchor_invalid');
    const selector = selectorFor(element), selectorMatches = matches(selector);
    if (selectorMatches !== 1 || selector.length > 1024) throw new Error('review_anchor_invalid');
    const text = element.textContent ?? '';
    if (new TextEncoder().encode(text).length > 8192) throw new Error('review_element_too_large');
    const computed = win.getComputedStyle(element), rect = element.getBoundingClientRect(), styles = {};
    for (const key of STYLE_KEYS) styles[key] = normalize(computed.getPropertyValue(key));
    return { selector, selectorMatches, tag: element.localName, text,
      rect: { x: round(rect.left + win.scrollX), y: round(rect.top + win.scrollY),
        width: round(rect.width), height: round(rect.height) }, styles };
  }
  /** What an element is in, from the page inward. */
  function parentsOf(element) {
    const parents = [];
    for (let p = element.parentElement; p; p = p.parentElement) parents.unshift(p);
    return parents;
  }
  function inspect(element) {
    const description = describeElement(element), scrollBasis = parentsOf(element).filter(scrollPort).map(scrollRecord);
    if (!checkScrolls(scrollBasis)) throw new Error('review_document_too_large');
    const clip = effectiveClip(element);
    return { element: description, scrollBasis, visible: visible(element, clip), clip };
  }
  function assertReady() {
    const moving = doc.getAnimations().filter(a => a.playState === 'running' || a.pending);
    if (!win.innerWidth || !win.innerHeight || !doc.documentElement.clientWidth
      || doc.readyState !== 'complete' || doc.fonts.status !== 'loaded'
      || [...doc.images].some(i => !i.complete || !i.naturalWidth) || moving.length) {
      // Still worth asking again: a page often removes its spinner by itself.
      throw Object.assign(new Error('review_not_ready'),
        moving.some(a => a.effect?.getTiming().iterations === Infinity) && { reason: 'endless-animation' });
    }
  }
  const identity = element => ({ tag: element.localName,
    type: typeof element.type === 'string' ? element.type : '', name: element.getAttribute('name') ?? '' });
  /** The bounded identity one recorded action needs to find the same control again. */
  function describeTarget(element) {
    const selector = element?.isConnected ? selectorFor(element) : '';
    if (!selector || matches(selector) !== 1) throw new Error('review_anchor_invalid');
    const target = { selector, ...identity(element) }, size = s => new TextEncoder().encode(s).length;
    if (size(selector) > 1024 || size(target.tag) > 40 || size(target.type) > 40 || size(target.name) > 256) {
      throw new Error('review_anchor_invalid');
    }
    return target;
  }
  /** Exactly one match with the recorded identity, or nothing. Never a nearby element. */
  function resolveTarget(target) {
    if (matches(target.selector) !== 1) throw new Error('review_anchor_invalid');
    const element = doc.querySelector(target.selector), current = identity(element);
    if (['tag', 'type', 'name'].some(k => current[k] !== target[k])) throw new Error('review_anchor_invalid');
    return element;
  }
  async function sha256(value) {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    if (bytes.length > 4 * 1024 * 1024) throw new Error('review_document_too_large');
    const hash = await win.crypto.subtle.digest('SHA-256', bytes);
    return `sha256:${[...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('')}`;
  }
  /**
   * Which screen the actions reached: rendered text, controls, picture sources,
   * and authored SVG shapes only. Unlike the signature this may be compared
   * between renderers, so it holds no measured geometry or computed style text,
   * and "rendered" means display, visibility, and opacity rather than a viewport
   * edge that font metrics can move.
   *
   * Renderers also measure text differently, and a script can fit a whole drawing to its labels. So the numbers of a
   * drawing with text are left out. `exact` keeps them, for a comparison within one renderer.
   */
  async function stateRevision(exact = false) {
    assertReady();
    // WebKit and Chromium disagree on whether these unpainted elements display. A symbol counts below, where an icon draws it.
    const unpainted = new Set(['script', 'style', 'link', 'meta', 'noscript', 'template', 'title', 'desc', 'defs', 'symbol']);
    const dated = value => typeof value === 'string' ? sameDates(value) : value;
    // The two compute sin and cos differently in the last digits, so a script can draw the same chart with other text.
    // Spaces keep two numbers apart that only a sign or a leading zero separated.
    const shape = (node, labelled) => SVG_ATTRIBUTES.map(k => node.getAttribute(k)?.replace(/[-+]?(?:(?:0|[1-9]\d*)(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?/gi,
      n => labelled ? ' # ' : ` ${Math.abs(n) < 1e-9 ? 0 : Number(Number(n).toPrecision(8))} `) ?? null);
    // WebKit alone keeps a picture's fragment, and Chromium alone keeps the line breaks in a data URL.
    const picture = src => normalize(src ?? '').replace(/#.*|%0[9ad]/gi, '');
    const rows = [], symbols = new Set();
    let examined = 0;
    const visit = (node, labelled) => {
      if (++examined > 10000) throw new Error('review_document_too_large');
      if (unpainted.has(node.localName)) return;
      const style = win.getComputedStyle(node);
      // A custom switch hides its real checkbox or radio and draws something else in that state.
      const toggle = node.localName === 'input' && ['checkbox', 'radio'].includes(node.type);
      if (!toggle && (style.display === 'none' || Number(style.opacity) === 0)) return;
      labelled ||= !exact && node.localName === 'svg' && Boolean(node.querySelector('text'));
      if (toggle || style.visibility === 'visible') {
        const symbol = node.localName === 'use' ? drawn(node) : null;
        if (symbol) symbols.add(symbol);
        rows.push([node.localName, node.id, node.getAttribute('class') ?? '',
          dated([...node.childNodes].filter(n => n.nodeType === 3).map(n => n.data).join('')),
          'value' in node && !['password', 'file'].includes(node.type) ? dated(node.value) : null,
          node.checked ?? null, node.indeterminate ?? null, node.selected ?? null, node.open ?? null, node.disabled ?? null,
          ...['aria-checked', 'aria-current', 'aria-disabled', 'aria-expanded', 'aria-pressed', 'aria-selected', 'placeholder'].map(k => node.getAttribute(k)),
          node.namespaceURI === 'http://www.w3.org/2000/svg' ? shape(node, labelled) : null, symbol?.id ?? null, picture(node.currentSrc)]);
      }
      for (const child of node.children) visit(child, labelled);
    };
    if (doc.body) visit(doc.body);
    // An inline picture can be megabytes of text, so its digest takes its place.
    for (const row of rows) if (row.at(-1)) row.push(await sha256(row.pop()));
    for (const symbol of symbols) for (const part of [symbol, ...symbol.querySelectorAll('*')]) rows.push([part.localName, shape(part), ...(part.localName === 'text' ? [part.textContent] : [])]);
    return sha256(rows);
  }
  async function readView() {
    assertReady();
    const examined = [...doc.querySelectorAll('body *')];
    if (examined.length > 10000) throw new Error('review_document_too_large');
    const all = examined.filter(e => !['SCRIPT', 'STYLE', 'LINK', 'META'].includes(e.tagName));
    const ports = new Set(scrollPorts(all));
    const scrolls = [...ports].map(scrollRecord);
    if (!checkScrolls(scrolls)) throw new Error('review_document_too_large');
    const svgNodes = new Map(all.filter(e => e.namespaceURI === 'http://www.w3.org/2000/svg').map((e, i) => [e, i]));
    // Include the whole SVG subtree: zero-height stroked lines and non-rendering
    // parents also affect paint. Charge them to the same node and byte limits.
    const nodes = all.filter(e => svgNodes.has(e) || ports.has(e) || visible(e));
    if (nodes.length > 2000) throw new Error('review_document_too_large');
    const viewport = { width: win.innerWidth, height: win.innerHeight,
      scrollX: round(win.scrollX), scrollY: round(win.scrollY), deviceScale: win.devicePixelRatio,
      theme: win.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
      documentWidth: doc.documentElement.scrollWidth, documentHeight: doc.documentElement.scrollHeight };
    const rows = [], svgRows = [], clipRows = [], targets = [];
    for (const node of [doc.documentElement, doc.body, ...nodes]) {
      if (!node) continue;
      const rect = node.getBoundingClientRect(), style = win.getComputedStyle(node);
      const clip = clientClip(node, style, rect);
      // A viewport-covering body adds no nested clip to the legacy root view.
      if (clip && (node !== doc.body
        || clip.x && (clip.left > viewport.scrollX || clip.right < viewport.scrollX + viewport.width)
        || clip.y && (clip.top > viewport.scrollY || clip.bottom < viewport.scrollY + viewport.height))) {
        clipRows.push([rows.length, style.overflowX, style.overflowY, clip.left, clip.top, clip.right, clip.bottom]);
      }
      const properties = STYLE_KEYS.map(k => normalize(style.getPropertyValue(k)));
      // Referenced paint/effects need a resolver this ordinary-shape projection
      // does not provide. A URL or an id alone cannot establish their pixels.
      if (['fill', 'stroke', 'filter', 'clip-path', 'marker-start', 'marker-mid', 'marker-end']
        .some(k => /url\(|context-(?:fill|stroke)/i.test(style.getPropertyValue(k)))
        || style.maskImage && style.maskImage !== 'none') throw unsupported('paint-reference');
      if (svgNodes.has(node)) {
        if (!SVG_TAGS.has(node.localName)) throw unsupported('other-svg');
        const symbol = node.localName === 'use' ? drawn(node) : null;
        // WebKit can keep an old style in a drawing that was shown once and is hidden now. Nobody sees it there.
        // What a symbol holds stays in, because an icon draws it elsewhere.
        if (node.checkVisibility?.() === false && !node.closest('symbol, defs')) continue;
        const matrix = node.getScreenCTM?.();
        svgRows.push([svgNodes.get(node.parentElement) ?? -1, node.localName,
          SVG_ATTRIBUTES.map(k => node.getAttribute(k)),
          SVG_STYLES.map(k => style.getPropertyValue(k)),
          matrix ? [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f] : null,
          // Only a <use> adds this.
          ...(symbol ? [symbol.id] : [])]);
      }
      checkInlineImage(node.currentSrc ?? '');
      for (const match of style.backgroundImage.matchAll(/url\("([^"]*)"\)/g)) checkInlineImage(match[1]);
      const ownText = [...node.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('');
      const pseudo = ['::before', '::after'].map(p => {
        const s = win.getComputedStyle(node, p);
        return [s.content, ...STYLE_KEYS.map(k => normalize(s.getPropertyValue(k)))];
      });
      if (node.localName === 'video') throw unsupported('video');
      if (['iframe', 'object', 'embed'].includes(node.localName)) throw unsupported('embedded-page');
      let pixels = '';
      if (node.localName === 'canvas') {
        try { pixels = node.toDataURL('image/png'); } catch { throw unsupported('unreadable-canvas'); }
        if (pixels.length > 2 * 1024 * 1024) throw new Error('review_document_too_large');
      }
      rows.push([node.localName, ownText, [rect.x, rect.y, rect.width, rect.height].map(round),
        properties, pseudo, 'value' in node ? node.value : null, node.checked ?? null, node.open ?? null,
        node.scrollLeft, node.scrollTop, normalize(node.currentSrc ?? ''), pixels]);
      if (targets.length < 300 && visible(node) && (node.id || node.matches('button,a,input,textarea,select,label,h1,h2,h3,p,li,[role],img')
        || !node.children.length)) {
        try {
          const e = describeElement(node);
          targets.push({ selector: e.selector, label: (node.getAttribute('aria-label') || e.text || e.tag).replace(/\s+/g, ' ').trim().slice(0, 90) });
        } catch { /* Large/ambiguous containers are not valid picker targets. */ }
      }
    }
    // Keep the independently provable root-only legacy signature unchanged.
    const signature = await sha256([viewport, rows, svgRows,
      ...(scrolls.length ? [scrolls] : []), ...(clipRows.length ? [clipRows] : [])]);
    const view = { viewport, signature, scrolls, targets };
    if (new TextEncoder().encode(JSON.stringify(view)).length > 512 * 1024) throw new Error('review_document_too_large');
    return view;
  }
  /** The full page may end somewhere else in the capture's browser. Only a capture says so, and everything else stays exact. */
  async function restoreView(view, capture = false) {
    if (!view || Object.keys(view).some(k => !['viewport', 'signature', 'scrolls'].includes(k))
      || !view.viewport || !/^sha256:[a-f0-9]{64}$/.test(view.signature)
      || (view.scrolls !== undefined && !checkScrolls(view.scrolls))
      || new TextEncoder().encode(JSON.stringify(view)).length > 512 * 1024) throw new Error('review_invalid_input');
    const v = view.viewport;
    if (![v.scrollX, v.scrollY].every(n => Number.isFinite(n) && n >= 0 && n <= 1000000)) throw new Error('review_invalid_input');
    // Hidden frames may still have their old, zero-sized layout for one turn.
    await layoutReady();
    const before = await readView(), scrolls = view.scrolls ?? [];
    if (view.scrolls === undefined && before.scrolls.length) throw new Error('review_anchor_invalid');
    if (!same(before.scrolls.map(s => s.selector), scrolls.map(s => s.selector))) throw new Error('review_capture_mismatch');
    // DOM order is ancestor-before-descendant. Restore every port, including
    // independent ports at zero, and refuse browser clamping on readback.
    for (const s of scrolls) {
      if (matches(s.selector) !== 1) throw new Error('review_anchor_invalid');
      doc.querySelector(s.selector).scrollTo({ left: s.scrollLeft, top: s.scrollTop, behavior: 'instant' });
    }
    win.scrollTo({ left: v.scrollX, top: v.scrollY, behavior: 'instant' });
    await layoutReady();
    const after = await readView();
    const { documentWidth, documentHeight } = capture ? v : after.viewport;
    if (!same(after.scrolls, scrolls) || !same({ ...after.viewport, documentWidth, documentHeight }, v)) throw new Error('review_capture_mismatch');
    // Return the signature for the caller's settled-layout comparison. Fresh
    // React/Fluent layout can still settle after these scroll readback frames.
    return after;
  }
  const only = selector => {
    if (matches(selector) !== 1) throw new Error('review_anchor_invalid');
    return doc.querySelector(selector);
  };
  return {
    readView, restoreView, restingScrolls, assertReady, layoutReady, describeTarget, resolveTarget, stateRevision,
    /** Each area around an element that is scrolled: how many levels below the page it is, then how far to the left and to the top. */
    scrolledAround: element => parentsOf(element).flatMap(({ scrollLeft, scrollTop }, level) => (scrollLeft || scrollTop ? [[level, scrollLeft, scrollTop]] : [])),
    /** Scrolls the areas around a pressed control to where they were, because a page can open a list on the side with more room. */
    scrollAround(control, scrolled) {
      let moved = false;
      if (scrolled) for (const [level, area] of parentsOf(control).entries()) {
        const { scrollLeft, scrollTop } = area, [, left, top] = scrolled.find(s => s[0] === level) ?? [level, 0, 0];
        area.scrollTo({ left, top, behavior: 'instant' });
        moved ||= area.scrollLeft !== scrollLeft || area.scrollTop !== scrollTop;
      }
      // The page hears of it in the next frame, and the press has to come after that.
      if (moved) throw new Error('review_capture_mismatch');
    },
    describeAt(x, y) {
      const element = doc.elementFromPoint(x - win.scrollX, y - win.scrollY);
      if (!element || !visible(element)) throw new Error('review_anchor_invalid');
      return inspect(element);
    },
    /** With a mark's point, `hit` says whether the browser still finds this element there. */
    describeSelector(selector, at) {
      const element = only(selector);
      if (!at) return inspect(element);
      // Another part of the same drawing will do. At most 4 px off the element's box, so will what contains it.
      const x = at.x - win.scrollX, y = at.y - win.scrollY, found = doc.elementFromPoint(x, y), r = element.getBoundingClientRect();
      const off = Math.max(r.left - x, x - r.right, r.top - y, y - r.bottom);
      return { ...inspect(element), hit: found === element || Boolean(element.closest('svg')?.contains(found))
        || off >= -1e-9 && off <= 4 + 1e-9 && Boolean(found?.contains(element)) };
    },
    /**
     * Where a keyboard comment on this element goes: its center, or the nearest of 16 x 16 points over it, where the
     * browser finds exactly this element and the whole pin shows. Null if no point qualifies.
     */
    commentPoint(selector) {
      const element = only(selector), { element: { rect: r }, clip } = inspect(element);
      const view = { left: win.scrollX, top: win.scrollY, right: win.scrollX + win.innerWidth, bottom: win.scrollY + win.innerHeight };
      // The same 14 px, and the same rule for clips, that admit a pin in geometry.mjs.
      const shows = (p, c) => p.x - 14 >= c.left && p.y - 14 >= c.top && p.x + 14 <= c.right && p.y + 14 <= c.bottom;
      const clipped = r.x < clip.left || r.y < clip.top || r.x + r.width > clip.right || r.y + r.height > clip.bottom;
      const middle = { x: r.x + r.width / 2, y: r.y + r.height / 2 }, far = p => Math.hypot(p.x - middle.x, p.y - middle.y);
      const grid = Array.from({ length: 256 }, (_, i) => ({ x: r.x + r.width * (i % 16 + 0.5) / 16, y: r.y + r.height * (Math.floor(i / 16) + 0.5) / 16 }));
      const here = (x, y) => doc.elementFromPoint(x - win.scrollX, y - win.scrollY) === element;
      const fit = [middle, ...grid.sort((a, b) => far(a) - far(b))].filter(p => shows(p, view) && (!clipped || shows(p, clip)) && here(p.x, p.y));
      // The capture can lay out a neighbor, such as a list in its label, a few px closer. So keep 4 px clear of it if possible.
      return fit.find(p => [[-4, 0], [4, 0], [0, -4], [0, 4]].every(([x, y]) => here(p.x + x, p.y + y))) ?? fit[0] ?? null;
    },
  };
}
