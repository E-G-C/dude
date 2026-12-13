import { useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';

const DARK_APPEARANCE_QUERY = '(prefers-color-scheme: dark)';

/* ------------------------------------------------------------------ The saved choices */

// The Canvas preference document holds seven choices for this user on this
// computer: whether Canvas follows the GitHub app theme (085), whether Dude
// checks for updates when a session starts (072), and the Canvas theme, mode,
// density, text size, and font source (089). The server reads them while
// serving the page, so the first render already uses them; Canvas reads the
// whole document again once it starts. They live here, outside every
// workspace-keyed component, so neither a root change nor Settings leaving and
// returning resets them. Each confirmed value is always the last one a read or
// save confirmed, never an unconfirmed write. A control saves only its own
// choice, and the server keeps the others. While the document cannot be read,
// nothing saves, since a save could not keep the other choices: every control
// waits until a read succeeds, through Retry or a later reread.
const PREFERENCE_ROUTE = '/api/canvas-preferences';
const READ_ERROR = 'preference_unreadable';
const FOLLOW = 'followAppTheme', UPDATE_CHECK = 'checkForUpdatesOnSessionStart';
const onOff = value => (value ? 'on' : 'off');
export const THEME_NAMES = Object.freeze({ clearline: 'Clearline', dude: 'Dude', strata: 'Strata' });
const MODE_NAMES = Object.freeze({ light: 'Light', dark: 'Dark', system: 'Match system' });
const choice = (name, values, word, panel = 'appearance') => Object.freeze({ name, values: Object.freeze(values), word, panel });
/**
 * Each saved choice, in the server's key order: its plain name, its allowed
 * values (the first is the default), the words for a value, and the panel whose
 * status, alert, and message it uses.
 */
export const PREFERENCE_CHOICES = Object.freeze({
  [FOLLOW]: choice('Follow GitHub app theme', [false, true], onOff),
  [UPDATE_CHECK]: choice('Check for updates when a session starts', [true, false], onOff, 'update'),
  theme: choice('Theme', ['clearline', 'dude', 'strata'], value => THEME_NAMES[value]),
  mode: choice('Mode', ['light', 'dark', 'system'], value => MODE_NAMES[value]),
  density: choice('Density', ['comfortable', 'compact'], value => (value === 'compact' ? 'Compact' : 'Comfortable')),
  textScale: choice('Text size', [14, 13, 15, 16], value => `${value} px`),
  fontSource: choice('Fonts', ['system', 'theme'], value => (value === 'theme' ? 'Theme fonts' : 'System / host fonts')),
});
const KEYS = Object.keys(PREFERENCE_CHOICES);
const DOCUMENT_KEYS = [...KEYS].sort().join();
export const DEFAULT_PREFERENCES = Object.freeze(Object.fromEntries(KEYS.map(key => [key, PREFERENCE_CHOICES[key].values[0]])));
// The store keys of each panel's own words.
const PANELS = Object.freeze({
  appearance: Object.freeze({ message: 'message', status: 'status', alert: 'alert' }),
  update: Object.freeze({ message: 'updateMessage', status: 'updateStatus', alert: 'updateAlert' }),
});
const UNREAD = Object.freeze(['read-failed', 'read-failed-later']);
const valid = (key, value) => Boolean(PREFERENCE_CHOICES[key]?.values.includes(value));
/** Exactly the seven choices, each an allowed value: a complete document, or false. */
const isDocument = value => Boolean(value && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).sort().join() === DOCUMENT_KEYS && KEYS.every(key => valid(key, value[key])));

function bootstrapChoice() {
  try {
    const value = JSON.parse(document.getElementById('dude-canvas-bootstrap')?.textContent ?? 'null');
    if (value && typeof value === 'object' && !Array.isArray(value) && [null, READ_ERROR].includes(value.preferenceError)) {
      const { preferenceError, ...choices } = value;
      if (isDocument(choices)) return { choices, complete: true, preferenceError };
      // The page's own unfilled slot carries 085's single choice; the rest wait for the first read.
      if (Object.keys(choices).join() === FOLLOW && typeof choices[FOLLOW] === 'boolean') {
        return { choices: { ...DEFAULT_PREFERENCES, [FOLLOW]: choices[FOLLOW] }, complete: false, preferenceError };
      }
    }
  } catch { /* An unreadable slot is a failed read, below. */ }
  return { choices: DEFAULT_PREFERENCES, complete: false, preferenceError: READ_ERROR };
}

// `choices` holds the confirmed appearance (Clearline light defaults until a
// read confirms one); `known` says a read or save confirmed it, and `confirmed`
// is its Follow GitHub app theme choice. `updateCheck` is null until a read
// confirms that choice. `pending` is the read or save in flight, and
// `pendingKey` the choice it belongs to: its save, or Retry in its panel.
let preference = (() => {
  const { choices, complete, preferenceError } = bootstrapChoice();
  const unread = preferenceError !== null;
  const shown = Object.freeze({ ...(unread ? DEFAULT_PREFERENCES : choices) });
  return Object.freeze({
    choices: shown, confirmed: !unread && shown[FOLLOW], known: !unread,
    updateCheck: !unread && complete ? shown[UPDATE_CHECK] : null, readable: !unread,
    pending: null, pendingKey: null, message: unread ? 'read-failed' : null, updateMessage: unread ? 'read-failed' : null,
    status: '', alert: '', updateStatus: '', updateAlert: '', focusSwitch: 0, focusKey: null,
  });
})();
const preferenceListeners = new Set();
// Each read or save owns the answer until a later one starts.
let preferenceTurn = 0;

function setPreference(change) {
  preference = Object.freeze({ ...preference, ...change });
  preferenceListeners.forEach(listener => listener());
}
function subscribePreference(listener) {
  preferenceListeners.add(listener);
  return () => preferenceListeners.delete(listener);
}
const getPreference = () => preference;

/** One request to the fixed preference route: a read, or a save of exactly one choice. */
async function preferenceRequest(patch) {
  const response = await fetch(PREFERENCE_ROUTE, patch === undefined ? { cache: 'no-store' } : {
    method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  let value = null;
  try { value = await response.json(); } catch { /* Answered without a readable body. */ }
  return { status: response.status, value };
}
/** The complete saved document of a 200 answer, or null: exactly the seven choices, each an allowed value. */
const confirmedDocument = answer => (answer?.status === 200 && isDocument(answer.value) ? answer.value : null);
async function readDocument() {
  try { return confirmedDocument(await preferenceRequest()); } catch { return null; }
}
/** What a confirmed document establishes: every choice, and a readable document. */
const confirmedFrom = saved => ({ choices: Object.freeze(Object.fromEntries(KEYS.map(key => [key, saved[key]]))),
  confirmed: saved[FOLLOW], updateCheck: saved[UPDATE_CHECK], known: true, readable: true });
/** An unread document: no saving, and each panel's warning, the first-open kind until its choices were confirmed. */
const unreadState = () => ({ readable: false, message: preference.known ? 'read-failed-later' : 'read-failed',
  updateMessage: preference.updateCheck === null ? 'read-failed' : 'read-failed-later' });
/** The confirmed value a control shows, or null while it is unknown. */
const confirmedValue = key => (key === UPDATE_CHECK ? preference.updateCheck : preference.known ? preference.choices[key] : null);
const said = (key, value) => `${PREFERENCE_CHOICES[key].name} is ${PREFERENCE_CHOICES[key].word(value)}`;

/**
 * Save one choice (089): a single-key patch, `{ [key]: value }`. The look or
 * the choice changes only after the save is confirmed. One save runs at a
 * time; a refused or failed save keeps the confirmed choice; a lost answer is
 * settled by reading the choices again, never by sending the save again. While
 * the document is unread, or the value is already the confirmed one, nothing
 * is sent. Outcomes are announced in the choice's panel status or alert.
 */
export async function setPreferenceChoice(key, value) {
  const own = PREFERENCE_CHOICES[key];
  if (!own || !valid(key, value) || preference.pending || !preference.readable) return;
  const was = confirmedValue(key);
  if (was === null || was === value) return;
  const words = PANELS[own.panel];
  const turn = ++preferenceTurn;
  const settled = { pending: null, pendingKey: null };
  setPreference({ pending: 'saving', pendingKey: key, [words.message]: null, [words.status]: 'Saving.', [words.alert]: '' });
  let answer = null;
  try { answer = await preferenceRequest({ [key]: value }); } catch { /* The answer was lost. */ }
  if (turn !== preferenceTurn) return;
  const saved = confirmedDocument(answer);
  if (saved?.[key] === value) {
    setPreference({ ...confirmedFrom(saved), ...settled, [words.status]: `Saved. ${said(key, value)}.` });
    return;
  }
  // The stored document cannot be read: nothing was saved, and nothing saves until a read succeeds.
  if (answer?.status === 503 && answer.value?.error === READ_ERROR) {
    setPreference({ ...unreadState(), ...settled, [words.status]: '', [words.alert]: `Not saved. ${own.name} is still ${own.word(was)}.` });
    return;
  }
  // The server answered that nothing was saved: a refusal, or a write it could not make.
  if (answer && (answer.status === 500 && answer.value?.error === 'preference_write_failed'
    || (answer.status >= 400 && answer.status < 500))) {
    setPreference({ ...settled, [words.message]: 'save-failed', [words.status]: '',
      [words.alert]: `Not saved. ${own.name} is still ${own.word(was)}.` });
    return;
  }
  setPreference({ pending: 'checking', [words.status]: 'Checking whether it was saved.' });
  const reread = await readDocument();
  if (turn !== preferenceTurn) return;
  if (reread?.[key] === value) {
    setPreference({ ...confirmedFrom(reread), ...settled, [words.status]: `Saved. ${said(key, value)}.` });
  } else if (!reread) {
    setPreference({ ...unreadState(), ...settled, [words.status]: '',
      [words.alert]: `Saved choice not read. Canvas keeps the last choice it confirmed: ${own.word(was)}.` });
  } else {
    setPreference({ ...confirmedFrom(reread), ...settled, [words.message]: 'not-saved', [words.status]: '',
      [words.alert]: `Not saved. ${own.name} is still ${own.word(reread[key])}.` });
  }
}
/** One switch action saves the opposite of that switch's confirmed choice. */
export const toggleFollowAppTheme = () => setPreferenceChoice(FOLLOW, !preference.confirmed);
export const toggleUpdateCheck = () => setPreferenceChoice(UPDATE_CHECK, !preference.updateCheck);

/** Retry repeats only the fixed preference read. Success moves focus to the control whose Retry was used. */
export async function retryPreferenceRead(key = FOLLOW) {
  const words = PANELS[PREFERENCE_CHOICES[key]?.panel ?? 'appearance'];
  if (preference.pending || !PREFERENCE_CHOICES[key]) return;
  const turn = ++preferenceTurn;
  setPreference({ pending: 'reading', pendingKey: key, [words.status]: 'Reading the saved choice.', [words.alert]: '' });
  const saved = await readDocument();
  if (turn !== preferenceTurn) return;
  if (!saved) {
    setPreference({ ...unreadState(), pending: null, pendingKey: null, [words.status]: '',
      [words.alert]: 'Still not read. Nothing was changed.' });
    return;
  }
  setPreference({ ...confirmedFrom(saved), pending: null, pendingKey: null, message: null, updateMessage: null,
    [words.status]: `Read. ${said(key, saved[key])}.`, focusSwitch: preference.focusSwitch + 1, focusKey: key });
}

/**
 * Starting Canvas, visible focus, and Appearance or About entry read the
 * document again, so a choice saved in another project is adopted here. A read
 * that fails keeps the confirmed choices and says so; one that finds the same
 * choices changes nothing.
 */
export async function rereadPreference() {
  if (preference.pending) return;
  const turn = ++preferenceTurn;
  const saved = await readDocument();
  if (turn !== preferenceTurn || preference.pending) return;
  if (!saved) {
    const unread = unreadState();
    if (preference.readable || preference.message !== unread.message || preference.updateMessage !== unread.updateMessage) {
      setPreference(unread);
    }
    return;
  }
  const change = {}, heard = { appearance: [], update: [] };
  for (const key of KEYS) {
    const was = confirmedValue(key), { panel } = PREFERENCE_CHOICES[key];
    if (saved[key] !== was || UNREAD.includes(preference[PANELS[panel].message])) change[PANELS[panel].message] = null;
    if (was !== null && saved[key] !== was) heard[panel].push(`${said(key, saved[key])}.`);
  }
  for (const [panel, lines] of Object.entries(heard)) if (lines.length) change[PANELS[panel].status] = lines.join(' ');
  if (!Object.keys(change).length && preference.known && preference.readable && preference.updateCheck !== null) return;
  setPreference({ ...confirmedFrom(saved), ...change });
}

/* ------------------------------------------------------------- The host appearance */

// The documented host contract, the only host values Canvas reads. Canvas
// never writes them, and reads no other host variable or style identifier.
const HOST = Object.freeze({
  background: '--background-color-default', border: '--border-color-default', text: '--text-color-default',
  muted: '--text-color-muted', accent: '--color-focus-outline', white: '--color-white',
  sans: '--font-sans', display: '--font-sans-display', mono: '--font-mono', semibold: '--font-weight-semibold',
  body: '--text-body-medium', leading: '--leading-body-medium', code: '--text-code-inline',
});
const TONE_ATTRIBUTES = Object.freeze(['data-theme-tone', 'data-color-mode']);
const WATCHED_ATTRIBUTES = Object.freeze([...TONE_ATTRIBUTES, 'data-theme-source', 'class', 'style']);

function documentedTone(attribute) {
  for (const node of [document.documentElement, document.body]) {
    const value = node?.getAttribute(attribute);
    if (value === 'light' || value === 'dark') return value;
  }
  return null;
}

/** The host tone and every documented value, as the document has them now. */
function readHost() {
  const deviceDark = window.matchMedia(DARK_APPEARANCE_QUERY).matches;
  const computed = getComputedStyle(document.body ?? document.documentElement);
  return {
    hostTone: documentedTone(TONE_ATTRIBUTES[0]) ?? documentedTone(TONE_ATTRIBUTES[1]) ?? (deviceDark ? 'dark' : 'light'),
    deviceDark,
    values: Object.fromEntries(Object.entries(HOST).map(([key, name]) => [key, computed.getPropertyValue(name).trim()])),
  };
}

let host = null, hostKey = '';
const hostListeners = new Set();
let stopWatching = null;

function refreshHost() {
  const next = readHost(), key = JSON.stringify(next);
  if (key === hostKey) return false;
  host = Object.freeze({ ...next, supplied: Object.values(next.values).some(Boolean) });
  hostKey = key;
  return true;
}
function getHost() {
  if (!host) refreshHost();
  return host;
}

/**
 * Watch the documented tone attributes, stylesheet changes in head, and the
 * device preference. Bursts coalesce into one comparison, and only a change in
 * a value Canvas reads notifies, so repeated unchanged mutations do nothing.
 */
function subscribeHost(listener) {
  hostListeners.add(listener);
  if (!stopWatching) {
    let scheduled = false;
    const check = () => {
      if (scheduled) return;
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        if (refreshHost()) hostListeners.forEach(notify => notify());
      });
    };
    const observer = new MutationObserver(check);
    const attributes = { attributes: true, attributeFilter: [...WATCHED_ATTRIBUTES] };
    observer.observe(document.documentElement, attributes);
    if (document.body) observer.observe(document.body, attributes);
    if (document.head) observer.observe(document.head, { attributes: true, characterData: true, childList: true, subtree: true });
    const media = window.matchMedia(DARK_APPEARANCE_QUERY);
    media.addEventListener('change', check);
    stopWatching = () => { observer.disconnect(); media.removeEventListener('change', check); };
    check();
  }
  return () => {
    hostListeners.delete(listener);
    if (!hostListeners.size && stopWatching) { stopWatching(); stopWatching = null; }
  };
}

/* ------------------------------------------------------------- Following the app */

// WCAG 2.2 AA: 4.5:1 for text, 3:1 for essential boundaries and focus. The
// browser rounds mixed and composited colors, so each check keeps a hair spare.
const TEXT = 4.5, BOUNDARY = 3, SPARE = 0.02;
const BLACK = Object.freeze([0, 0, 0]), WHITE = Object.freeze([255, 255, 255]);
const channel = value => { const s = value / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const luminance = c => 0.2126 * channel(c[0]) + 0.7152 * channel(c[1]) + 0.0722 * channel(c[2]);
const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const worst = (color, surfaces) => Math.min(...surfaces.map(surface => contrast(color, surface)));
const mix = (from, to, amount) => from.slice(0, 3).map((value, index) => value + (to[index] - value) * amount);
const rounded = color => color.slice(0, 3).map(value => Math.min(255, Math.max(0, Math.round(value))));
const over = (top, under) => (top[3] >= 1 ? top.slice(0, 3) : top.slice(0, 3).map((value, index) => value * top[3] + under[index] * (1 - top[3])));
const hex = color => `#${rounded(color).map(value => value.toString(16).padStart(2, '0')).join('')}`;
const round2 = value => Math.round(value * 100) / 100;

/**
 * Nothing when `color` already reaches `min` on every surface. Otherwise the
 * smallest step toward `toward`, or toward whichever of black and white the
 * surfaces favor, that reaches it: the replacement is computed from the
 * colors actually supplied, never taken from a named theme.
 */
function replacementFor(color, surfaces, min, toward = null) {
  const need = min + SPARE;
  if (worst(color, surfaces) >= need) return null;
  const extreme = worst(WHITE, surfaces) >= worst(BLACK, surfaces) ? WHITE : BLACK;
  for (const target of toward && worst(toward, surfaces) >= need ? [toward, extreme] : [extreme]) {
    for (let step = 1; step <= 100; step += 1) {
      const candidate = rounded(mix(color, target, step / 100));
      if (worst(candidate, surfaces) >= need) return candidate;
    }
  }
  return extreme;
}

/** Browser color resolution: any CSS color the document accepts, as sRGB [r, g, b, alpha]. */
function colorReader() {
  const probe = document.createElement('span');
  probe.hidden = true;
  const measure = document.createElement('div');
  measure.setAttribute('aria-hidden', 'true');
  measure.textContent = 'Ag';
  measure.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;inset-inline-start:-9999px;top:0';
  (document.body ?? document.documentElement).append(probe, measure);
  let paint = null;
  const alpha = value => (value === undefined ? 1 : value.endsWith('%') ? parseFloat(value) / 100 : Number(value));
  const unit = value => Math.min(255, Math.max(0, value));
  return {
    color(value) {
      if (!value || !CSS.supports('color', value)) return null;
      probe.style.color = '';
      probe.style.color = value;
      const text = getComputedStyle(probe).color;
      let match = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(text);
      if (match) return [+match[1], +match[2], +match[3], alpha(match[4])];
      match = /^color\(srgb\s+([-\d.e]+)\s+([-\d.e]+)\s+([-\d.e]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/.exec(text);
      if (match) return [unit(match[1] * 255), unit(match[2] * 255), unit(match[3] * 255), alpha(match[4])];
      // Other color spaces are painted once and read back in sRGB.
      paint ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      paint.clearRect(0, 0, 1, 1);
      paint.fillStyle = '#000';
      paint.fillStyle = text;
      paint.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    },
    /** A body text size in px, or null. Relative to this document, as text would use it. */
    fontSize(value) {
      if (!value || !CSS.supports('font-size', value)) return null;
      measure.style.fontSize = value;
      const px = parseFloat(getComputedStyle(measure).fontSize);
      measure.style.fontSize = '';
      return px > 0 ? px : null;
    },
    /** A line height measured at `size` px and returned as a length in px, or null. */
    lineHeight(value, size) {
      if (!value || !CSS.supports('line-height', value)) return null;
      measure.style.fontSize = `${size}px`;
      measure.style.lineHeight = value;
      const computed = getComputedStyle(measure).lineHeight;
      const px = computed.endsWith('px') ? parseFloat(computed) : measure.getBoundingClientRect().height;
      measure.style.lineHeight = '';
      return px > 0 ? px : null;
    },
    close() { probe.remove(); measure.remove(); },
  };
}

/* ------------------------------------------------------------- The baked Canvas themes */

// Clearline (default), Dude, and Strata, light and dark: validated copies of
// the approved design themes (089 design/themes/*.json), baked here so Canvas
// never reads an optional installed pack at build or run time, and looks the
// same whether or not those packs are installed. Token names follow the
// design files. Decorative card shadows are deliberately left out, and the
// stage and crew pigments wait until a view paints with them.
const deepFreeze = value => {
  if (value && typeof value === 'object') Object.values(value).forEach(deepFreeze);
  return Object.freeze(value);
};
export const SYSTEM_FONTS = Object.freeze({
  ui: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  mono: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace',
});
export const BAKED_THEMES = deepFreeze({
  clearline: {
    name: 'Clearline', description: 'Calm neutral surfaces, crisp blue accent',
    fonts: {
      ui: 'Inter, "Inter Variable", system-ui, -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif',
      mono: '"JetBrains Mono", "JetBrains Mono NL", ui-monospace, SFMono-Regular, Menlo, "Liberation Mono", "DejaVu Sans Mono", monospace',
    },
    shape: { radiusSm: '2px', radiusMd: '4px', radiusLg: '8px', radiusXl: '8px' },
    modes: {
      light: { 'bg.canvas': '#F3F2F1', 'bg.nav': '#F3F2F1', 'bg.surface': '#FFFFFF', 'bg.raised': '#FFFFFF',
        'bg.sunken': '#F3F2F1', 'bg.hover': 'rgba(32, 31, 30, 0.06)', 'bg.selected': '#EDEBE9', 'fg.default': '#201F1E',
        'fg.muted': '#605E5C', 'fg.subtle': '#605E5C', 'fg.onAccent': '#FFFFFF', 'fg.link': '#0065B3',
        'border.default': '#E1DFDD', 'border.muted': '#EDEBE9', 'border.control': '#767676', 'accent.fg': '#0065B3',
        'accent.emphasis': '#0067B8', 'accent.subtle': '#DEECF9', 'focus.ring': '#005A9E', 'success.fg': '#107C10',
        'success.subtle': '#DFF6DD', 'attention.fg': '#7A5800', 'attention.subtle': '#FFF4CE', 'danger.fg': '#A4262C',
        'danger.subtle': '#FDE7E9', 'info.fg': '#0067B8', 'info.subtle': '#DEECF9',
        'shadow.overlay': '0 4px 12px rgba(0, 0, 0, 0.12)', scrim: 'rgba(32, 31, 30, 0.4)' },
      dark: { 'bg.canvas': '#1B1A19', 'bg.nav': '#1B1A19', 'bg.surface': '#2B2A29', 'bg.raised': '#323130',
        'bg.sunken': '#1B1A19', 'bg.hover': 'rgba(255, 255, 255, 0.07)', 'bg.selected': '#3B3A39', 'fg.default': '#FFFFFF',
        'fg.muted': '#C8C6C4', 'fg.subtle': '#C8C6C4', 'fg.onAccent': '#000000', 'fg.link': '#75B6E7',
        'border.default': '#737373', 'border.muted': '#484644', 'border.control': '#A19F9D', 'accent.fg': '#75B6E7',
        'accent.emphasis': '#297FC3', 'accent.subtle': '#20384D', 'focus.ring': '#75B6E7', 'success.fg': '#83BC08',
        'success.subtle': '#054B16', 'attention.fg': '#FFB900', 'attention.subtle': '#45391A', 'danger.fg': '#F4734E',
        'danger.subtle': '#4A2724', 'info.fg': '#75B6E7', 'info.subtle': '#20384D',
        'shadow.overlay': '0 4px 12px rgba(0, 0, 0, 0.12)', scrim: 'rgba(0, 0, 0, 0.55)' },
    },
  },
  dude: {
    name: 'Dude', description: 'Jade on cool stone',
    fonts: {
      ui: '"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif',
      mono: '"Cascadia Mono", "Cascadia Code", Consolas, ui-monospace, "SFMono-Regular", monospace',
    },
    shape: { radiusSm: '6px', radiusMd: '6px', radiusLg: '8px', radiusXl: '14px' },
    modes: {
      light: { 'bg.canvas': '#E7EDEB', 'bg.nav': '#EEF3F1', 'bg.surface': '#F9FBFA', 'bg.raised': '#FFFFFF',
        'bg.sunken': '#EBF0EE', 'bg.hover': 'rgba(14, 64, 58, 0.06)', 'bg.selected': '#DAEDE9', 'fg.default': '#13211E',
        'fg.muted': '#44544F', 'fg.subtle': '#52625D', 'fg.onAccent': '#FFFFFF', 'fg.link': '#0A6660',
        'border.default': '#D3DDDA', 'border.muted': '#E1E8E5', 'border.control': '#71847F', 'accent.fg': '#0A6660',
        'accent.emphasis': '#0E7A72', 'accent.subtle': '#D2EBE6', 'focus.ring': '#0A5C56', 'success.fg': '#1D6F33',
        'success.subtle': '#DCF0E1', 'attention.fg': '#984307', 'attention.subtle': '#FBE9D6', 'danger.fg': '#B3261E',
        'danger.subtle': '#FBE3DF', 'info.fg': '#1E5EAD', 'info.subtle': '#DFE9F8',
        'shadow.overlay': '0 8px 24px rgba(17, 44, 40, 0.16), 0 1px 3px rgba(17, 44, 40, 0.10)',
        scrim: 'rgba(10, 22, 20, 0.28)' },
      dark: { 'bg.canvas': '#161D1C', 'bg.nav': '#222B2A', 'bg.surface': '#1C2423', 'bg.raised': '#27302F',
        'bg.sunken': '#182020', 'bg.hover': 'rgba(190, 255, 240, 0.06)', 'bg.selected': '#213D39', 'fg.default': '#E2EDEA',
        'fg.muted': '#A0B2AD', 'fg.subtle': '#94A7A1', 'fg.onAccent': '#0B1F1C', 'fg.link': '#7FC6BC',
        'border.default': '#34433F', 'border.muted': '#2B3633', 'border.control': '#7B918B', 'accent.fg': '#7FC6BC',
        'accent.emphasis': '#5BA89E', 'accent.subtle': '#1F3A36', 'focus.ring': '#9DD5CC', 'success.fg': '#71CF86',
        'success.subtle': '#12301B', 'attention.fg': '#EEA56C', 'attention.subtle': '#3A2A1C', 'danger.fg': '#F09189',
        'danger.subtle': '#3D2321', 'info.fg': '#8DB5E8', 'info.subtle': '#1C2B3D',
        'shadow.overlay': '0 8px 24px rgba(0, 0, 0, 0.40), 0 1px 3px rgba(0, 0, 0, 0.30)', scrim: 'rgba(6, 12, 11, 0.50)' },
    },
  },
  strata: {
    name: 'Strata', description: 'Layered, mono labels',
    fonts: {
      ui: '"Atkinson Hyperlegible", "Noto Sans", system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
      mono: '"Noto Sans Mono", "Liberation Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    },
    shape: { radiusSm: '2px', radiusMd: '4px', radiusLg: '4px', radiusXl: '8px' },
    modes: {
      light: { 'bg.canvas': '#FFFFFF', 'bg.nav': '#F4F6F8', 'bg.surface': '#FFFFFF', 'bg.raised': '#FFFFFF',
        'bg.sunken': '#EDEFF3', 'bg.hover': '#F4F6F8', 'bg.selected': '#E7EEFF', 'fg.default': '#14161A', 'fg.muted': '#565C66',
        'fg.subtle': '#565C66', 'fg.onAccent': '#FFFFFF', 'fg.link': '#1348E8', 'border.default': '#828994',
        'border.muted': '#E3E6EA', 'border.control': '#828994', 'accent.fg': '#1348E8', 'accent.emphasis': '#1348E8',
        'accent.subtle': '#E7EEFF', 'focus.ring': '#7A2FE0', 'success.fg': '#00603A', 'success.subtle': '#DFF6EA',
        'attention.fg': '#6B4A00', 'attention.subtle': '#FFF3D6', 'danger.fg': '#A32410', 'danger.subtle': '#FFE8E3',
        'info.fg': '#005C63', 'info.subtle': '#DEF4F7',
        'shadow.overlay': 'none',
        scrim: 'rgba(20, 22, 26, 0.45)' },
      dark: { 'bg.canvas': '#101215', 'bg.nav': '#1E2228', 'bg.surface': '#181B20', 'bg.raised': '#181B20',
        'bg.sunken': '#141719', 'bg.hover': '#1E2228', 'bg.selected': '#141F3D', 'fg.default': '#EDEFF3', 'fg.muted': '#A2A9B4',
        'fg.subtle': '#A2A9B4', 'fg.onAccent': '#101215', 'fg.link': '#6A9BFF', 'border.default': '#828994',
        'border.muted': '#2A2F36', 'border.control': '#828994', 'accent.fg': '#6A9BFF', 'accent.emphasis': '#6A9BFF',
        'accent.subtle': '#141F3D', 'focus.ring': '#B98CFF', 'success.fg': '#7DE0B0', 'success.subtle': '#0C2E20',
        'attention.fg': '#FFD97A', 'attention.subtle': '#33260A', 'danger.fg': '#FFAE99', 'danger.subtle': '#361510',
        'info.fg': '#7FDDE6', 'info.subtle': '#0A2A2E',
        'shadow.overlay': 'none', scrim: 'rgba(0, 0, 0, 0.6)' },
    },
  },
});

/** A baked CSS color (hex or rgb/rgba) as sRGB [r, g, b, alpha]. */
function parseColor(value) {
  const text = String(value).trim();
  if (text.startsWith('#')) {
    const digits = text.length === 4 ? [...text.slice(1)].map(digit => digit + digit).join('') : text.slice(1);
    return [0, 2, 4].map(index => parseInt(digits.slice(index, index + 2), 16)).concat(1);
  }
  const parts = text.slice(text.indexOf('(') + 1, text.indexOf(')')).split(/[\s,/]+/).filter(Boolean).map(Number);
  return [parts[0], parts[1], parts[2], parts[3] ?? 1];
}
/** The requested faces for one theme and font source: system/host by default, else the theme's named faces. */
export function fontStacks(themeId, fontSource) {
  return fontSource === 'theme' ? BAKED_THEMES[themeId]?.fonts ?? SYSTEM_FONTS : SYSTEM_FONTS;
}

// Comfortable (default) and Compact: control, row, header, and spacing sizes.
// Targets stay at least 24px in both.
const DENSITY = Object.freeze({
  comfortable: Object.freeze({ ctrl: 32, row: 36, rowPy: 5, hdr: 46, pad: 20, gap: 12 }),
  compact: Object.freeze({ ctrl: 28, row: 30, rowPy: 3, hdr: 42, pad: 14, gap: 8 }),
});
/** Density custom properties (`--d-*`); targets stay at least 24px in both modes. */
export function densityVariables(density) {
  const size = DENSITY[density] ?? DENSITY.comfortable;
  return Object.freeze({
    '--d-ctrl-h': `${size.ctrl}px`, '--d-row-h': `${size.row}px`, '--d-row-py': `${size.rowPy}px`,
    '--d-hdr-h': `${size.hdr}px`, '--d-pad': `${size.pad}px`, '--d-gap': `${size.gap}px`,
  });
}

/* ----------------------------------------------------- Semantic CSS-variable theme engine */

// Type scale anchored to the 14px body baseline (100..600).
const BASE_TYPE_SCALE = Object.freeze({
  100: Object.freeze({ size: 10, leading: 14 }),
  200: Object.freeze({ size: 12, leading: 16 }),
  300: Object.freeze({ size: 14, leading: 20 }),
  400: Object.freeze({ size: 16, leading: 22 }),
  500: Object.freeze({ size: 20, leading: 28 }),
  600: Object.freeze({ size: 24, leading: 32 }),
});
const TYPE_STEPS = Object.freeze([100, 200, 300, 400, 500, 600]);
const BASE_BODY_SIZE = 14;
const BASE_BODY_LEADING = 20;
const BASE_FONT_WEIGHT_SEMIBOLD = '600';

/** Scaled `--dude-text-*` and `--dude-leading-*` CSS custom properties. */
function typeCssVariables(sizeScale = 1, lineScale = sizeScale) {
  const vars = {};
  for (const step of TYPE_STEPS) {
    const base = BASE_TYPE_SCALE[step];
    vars[`--dude-text-${step}`] = `${round2(base.size * sizeScale)}px`;
    vars[`--dude-leading-${step}`] = `${round2(base.leading * lineScale)}px`;
  }
  return vars;
}

const paletteVarsCache = new Map();
/**
 * Semantic palette, border, accent, focus, status, elevation, and radius CSS
 * custom properties for one baked Canvas theme and tone, with WCAG 2.2 AA
 * contrast enforcement (4.5:1 text, 3:1 boundaries/focus, 0.02 spare).
 */
function paletteCssVariables(themeId, tone) {
  const key = `${themeId}:${tone}`;
  if (paletteVarsCache.has(key)) return paletteVarsCache.get(key);
  const spec = BAKED_THEMES[themeId] ?? BAKED_THEMES.clearline;
  const c = spec.modes[tone] ?? spec.modes.light;
  const surface = parseColor(c['bg.surface']).slice(0, 3);
  const solid = token => over(parseColor(c[token]), surface);
  const ink = solid('fg.default');
  const hover = parseColor(c['bg.hover']);
  const pressedAlpha = round2(Math.min(1, hover[3] * 1.8));
  const pressedRgb = rounded(hover[3] < 1
    ? over([...hover.slice(0, 3), pressedAlpha], surface)
    : mix(over(hover, surface), ink, 0.06));
  const bgPressed = hover[3] < 1
    ? `rgba(${hover[0]}, ${hover[1]}, ${hover[2]}, ${pressedAlpha})`
    : hex(pressedRgb);
  const planes = ['bg.surface', 'bg.nav', 'bg.raised', 'bg.sunken', 'bg.selected', 'bg.canvas'].map(solid);
  planes.push(over(hover, surface), pressedRgb);
  const statusSurfaces = ['success.subtle', 'attention.subtle', 'danger.subtle', 'info.subtle', 'accent.subtle'].map(solid);
  const fit = (token, min, on = planes) => hex(replacementFor(solid(token), on, min) ?? solid(token));
  const fg = fit('fg.default', TEXT, [...planes, ...statusSurfaces]);
  const muted = fit('fg.muted', TEXT, planes);
  const subtle = fit('fg.subtle', TEXT, planes);
  const accentText = fit('accent.fg', TEXT, [...planes, solid('accent.subtle')]);
  const link = fit('fg.link', TEXT, [...planes, solid('accent.subtle')]);
  const control = fit('border.control', BOUNDARY, planes);
  const focus = fit('focus.ring', BOUNDARY, planes);
  const success = fit('success.fg', TEXT, [...planes, solid('success.subtle')]);
  const attention = fit('attention.fg', TEXT, [...planes, solid('attention.subtle')]);
  const danger = fit('danger.fg', TEXT, [...planes, solid('danger.subtle')]);
  const info = fit('info.fg', TEXT, [...planes, solid('info.subtle')]);
  const emphasisBase = solid('accent.emphasis');
  const emphasisFit = replacementFor(emphasisBase, [surface, solid('bg.nav'), solid('bg.sunken')], BOUNDARY) ?? emphasisBase;
  const fills = [emphasisFit, mix(emphasisFit, ink, 0.12), mix(emphasisFit, ink, 0.24)].map(rounded);
  const onAccent = hex(replacementFor(solid('fg.onAccent'), fills, TEXT) ?? solid('fg.onAccent'));
  const [accentEmphasis, accentEmphasisHover, accentEmphasisPressed] = fills.map(hex);
  const controlRgb = parseColor(control).slice(0, 3);
  const controlHoverRgb = rounded(mix(controlRgb, ink, 0.15));
  const controlPressedRgb = rounded(mix(controlRgb, ink, 0.3));
  const controlHover = hex(replacementFor(controlHoverRgb, planes, BOUNDARY) ?? controlHoverRgb);
  const controlPressed = hex(replacementFor(controlPressedRgb, planes, BOUNDARY) ?? controlPressedRgb);
  const result = Object.freeze({
    '--dude-bg-canvas': hex(solid('bg.canvas')),
    '--dude-bg-nav': hex(solid('bg.nav')),
    '--dude-bg-surface': hex(surface),
    '--dude-bg-raised': hex(solid('bg.raised')),
    '--dude-bg-sunken': hex(solid('bg.sunken')),
    '--dude-bg-hover': c['bg.hover'],
    '--dude-bg-pressed': bgPressed,
    '--dude-bg-selected': hex(solid('bg.selected')),
    '--dude-bg-disabled': hex(solid('bg.sunken')),
    '--dude-fg-default': fg,
    '--dude-fg-muted': muted,
    '--dude-fg-subtle': subtle,
    '--dude-fg-disabled': hex(rounded(mix(surface, ink, 0.38))),
    '--dude-fg-on-accent': onAccent,
    '--dude-fg-link': link,
    '--dude-border-default': c['border.default'],
    '--dude-border-muted': c['border.muted'],
    '--dude-border-control': control,
    '--dude-border-control-hover': controlHover,
    '--dude-border-control-pressed': controlPressed,
    '--dude-border-disabled': hex(rounded(mix(surface, ink, 0.18))),
    '--dude-accent-fg': accentText,
    '--dude-accent-emphasis': accentEmphasis,
    '--dude-accent-emphasis-hover': accentEmphasisHover,
    '--dude-accent-emphasis-pressed': accentEmphasisPressed,
    '--dude-accent-subtle': hex(solid('accent.subtle')),
    '--dude-focus-ring': focus,
    '--dude-focus-inner': hex(surface),
    '--dude-success-fg': success,
    '--dude-success-subtle': hex(solid('success.subtle')),
    '--dude-attention-fg': attention,
    '--dude-attention-subtle': hex(solid('attention.subtle')),
    '--dude-danger-fg': danger,
    '--dude-danger-subtle': hex(solid('danger.subtle')),
    '--dude-info-fg': info,
    '--dude-info-subtle': hex(solid('info.subtle')),
    '--dude-shadow-overlay': c['shadow.overlay'],
    '--dude-scrim': c.scrim,
    '--dude-radius-sm': spec.shape.radiusSm,
    '--dude-radius-md': spec.shape.radiusMd,
    '--dude-radius-lg': spec.shape.radiusLg,
    '--dude-radius-xl': spec.shape.radiusXl,
  });
  paletteVarsCache.set(key, result);
  return result;
}

const themeVarsCache = new Map();
/**
 * Complete semantic CSS custom-property map (`--dude-*` and `--d-*`) for one
 * baked Canvas appearance. Pure and cached so it works for both `document.body`
 * and scoped containers such as `AppearanceLivePreview`.
 */
export function themeCssVariables(themeId, tone, fontSource = 'system', textScale = 14, density = 'comfortable') {
  const key = [themeId, tone, fontSource, textScale, density].join(':');
  if (themeVarsCache.has(key)) return themeVarsCache.get(key);
  const palette = paletteCssVariables(themeId, tone);
  const fonts = fontStacks(themeId, fontSource);
  const typeVars = typeCssVariables(textScale / BASE_BODY_SIZE);
  const result = Object.freeze({
    ...palette,
    '--dude-font-ui': fonts.ui,
    '--dude-font-display': fonts.ui,
    '--dude-font-mono': fonts.mono,
    '--dude-font-weight-semibold': BASE_FONT_WEIGHT_SEMIBOLD,
    ...typeVars,
    '--dude-code-inline': typeVars['--dude-text-200'],
    ...densityVariables(density),
  });
  themeVarsCache.set(key, result);
  return result;
}

const followVarsCache = new Map();
const FOLLOW_VARS_CACHE_LIMIT = 16;

/**
 * Host-adapted semantic CSS custom properties (`--dude-*` and `--d-*`) for
 * Follow GitHub app theme. Reads only the documented `HOST` tokens, falls back
 * to Clearline for `hostTone` wherever a host token is missing or unusable,
 * composites translucent host tokens onto the resolved surface, and enforces
 * WCAG 2.2 AA contrast (4.5:1 text, 3:1 boundaries/focus, 0.02 spare) on every
 * pairing involving a supplied host color.
 */
export function followCssVariables(current, density = 'comfortable') {
  const hostTone = current?.hostTone === 'dark' ? 'dark' : 'light';
  const values = current?.values ?? {};
  const base = themeCssVariables('clearline', hostTone, 'system', BASE_BODY_SIZE, density);
  if (!current?.supplied) return base;
  const cacheKey = JSON.stringify([hostTone, Boolean(current?.supplied), current?.values ?? null, density]);
  if (followVarsCache.has(cacheKey)) return followVarsCache.get(cacheKey);
  const reader = colorReader();
  try {
    const mixes = CSS.supports('color', 'color-mix(in srgb, red, blue)');
    const baseSurface = over(reader.color(base['--dude-bg-surface']) ?? [255, 255, 255, 1], WHITE);
    const own = token => over(reader.color(base[token]) ?? [0, 0, 0, 1], baseSurface);
    const fallback = tokens => ({ tokens, supplied: false, css: token => base[token], color: own });
    const supplied = (tokens, color, css) => ({ tokens, supplied: true, css, color: () => color });
    const fixed = (tokens, color) => supplied(tokens, color, () => hex(color));
    const main = role => role.color(role.tokens[0]);
    const documented = (key, tokens, under = null) => {
      const color = reader.color(values[key]);
      if (!color || color[3] === 0) return fallback(tokens);
      if (color[3] >= 1) return supplied(tokens, color.slice(0, 3), token => `var(${HOST[key]}, ${base[token]})`);
      return under ? fixed(tokens, over(color, under)) : fallback(tokens);
    };
    const mixed = (tokens, from, to, percent) => (mixes && from.supplied && to.supplied
      ? supplied(tokens, mix(main(from), main(to), percent / 100),
        token => `color-mix(in srgb, ${from.css(token)}, ${to.css(token)} ${percent}%)`)
      : fallback(tokens));
    const painted = (...roles) => roles.flatMap(role => role.tokens.map(token => ({ color: role.color(token), supplied: role.supplied })));
    const enforce = (role, surfaces, min, toward = null) => {
      if (role.supplied) {
        const replacement = replacementFor(main(role), surfaces.map(surface => surface.color), min, toward);
        return replacement ? fixed(role.tokens, replacement) : role;
      }
      const against = surfaces.filter(surface => surface.supplied).map(surface => surface.color);
      if (!against.length) return role;
      const replaced = new Map(role.tokens.map(token => [token, replacementFor(role.color(token), against, min, toward)]));
      return {
        ...role,
        replaced: token => Boolean(replaced.get(token)),
        css: token => (replaced.get(token) ? hex(replaced.get(token)) : role.css(token)),
        color: token => replaced.get(token) ?? role.color(token),
      };
    };
    const pairedOn = (fills, min, candidates) => candidates.find(role => role.tokens.every(token => worst(role.color(token), fills) >= min + SPARE));
    const as = (tokens, role) => supplied(tokens, main(role), role.css);

    const page = documented('background', ['--dude-bg-surface', '--dude-bg-nav', '--dude-bg-raised']);
    const text = documented('text', ['--dude-fg-default'], main(page));
    const surface = (tokens, percent) => mixed(tokens, page, text, percent);
    const hover = surface(['--dude-bg-hover'], 6);
    const pressed = surface(['--dude-bg-pressed'], 10);
    const selected = surface(['--dude-bg-selected'], 12);
    const sunken = surface(['--dude-bg-sunken'], 4);
    const canvas = surface(['--dude-bg-canvas'], 8);
    const bgDisabled = surface(['--dude-bg-disabled'], 5);
    const neutral = painted(page, hover, pressed, selected, sunken, canvas);
    const statusSurfaces = painted(fallback([
      '--dude-success-subtle', '--dude-attention-subtle', '--dude-danger-subtle', '--dude-info-subtle',
    ]));
    const accent = tokens => documented('accent', tokens, main(page));
    const accentSubtle = mixed(['--dude-accent-subtle'], page, accent(['--dude-accent-subtle']), 15);
    const tinted = [...neutral, ...painted(accentSubtle)];

    const foreground = enforce(text, [...neutral, ...statusSurfaces, ...painted(accentSubtle)], TEXT);
    const strong = main(foreground);
    const muted = enforce(documented('muted', ['--dude-fg-muted', '--dude-fg-subtle'], main(page)), neutral, TEXT, strong);
    const fgDisabled = surface(['--dude-fg-disabled'], 38);
    const control = enforce(documented('muted', ['--dude-border-control'], main(page)), neutral, BOUNDARY, strong);
    const controlHover = enforce(mixed(['--dude-border-control-hover'], control, foreground, 15), neutral, BOUNDARY, strong);
    const controlPressed = enforce(mixed(['--dude-border-control-pressed'], control, foreground, 30), neutral, BOUNDARY, strong);
    const borderDisabled = surface(['--dude-border-disabled'], 18);
    const focus = enforce(accent(['--dude-focus-ring']), neutral, BOUNDARY);
    const accentText = enforce(accent(['--dude-accent-fg', '--dude-fg-link']), tinted, TEXT);
    const emphasisSurfaces = painted(page, hover, sunken);
    const emphasis = enforce(accent(['--dude-accent-emphasis']), emphasisSurfaces, BOUNDARY);
    const emphasisHover = enforce(mixed(['--dude-accent-emphasis-hover'], emphasis, foreground, 10), emphasisSurfaces, BOUNDARY);
    const emphasisPressed = enforce(mixed(['--dude-accent-emphasis-pressed'], emphasis, foreground, 20), emphasisSurfaces, BOUNDARY);
    const fills = painted(emphasis, emphasisHover, emphasisPressed).map(item => item.color);
    const neutrals = tokens => [page, foreground].filter(role => role.supplied).map(role => as(tokens, role));
    const emphasisReplaced = Boolean(
      emphasis.replaced?.('--dude-accent-emphasis')
      || emphasisHover.replaced?.('--dude-accent-emphasis-hover')
      || emphasisPressed.replaced?.('--dude-accent-emphasis-pressed'),
    );
    const onAccent = !emphasis.supplied && !emphasisReplaced ? fallback(['--dude-fg-on-accent']) : pairedOn(fills, TEXT, [
      documented('white', ['--dude-fg-on-accent'], main(page)),
      ...neutrals(['--dude-fg-on-accent']),
      fixed(['--dude-fg-on-accent'], BLACK),
      fixed(['--dude-fg-on-accent'], WHITE),
    ]) ?? fixed(['--dude-fg-on-accent'], BLACK);
    const focusInner = !emphasis.supplied && !emphasisReplaced ? fallback(['--dude-focus-inner']) : pairedOn(fills, BOUNDARY, [
      ...neutrals(['--dude-focus-inner']),
      fallback(['--dude-focus-inner']),
      fixed(['--dude-focus-inner'], BLACK),
      fixed(['--dude-focus-inner'], WHITE),
    ]) ?? fallback(['--dude-focus-inner']);
    const successFg = enforce(fallback(['--dude-success-fg']), [...neutral, ...painted(fallback(['--dude-success-subtle']))], TEXT);
    const attentionFg = enforce(fallback(['--dude-attention-fg']), [...neutral, ...painted(fallback(['--dude-attention-subtle']))], TEXT);
    const dangerFg = enforce(fallback(['--dude-danger-fg']), [...neutral, ...painted(fallback(['--dude-danger-subtle']))], TEXT);
    const infoFg = enforce(fallback(['--dude-info-fg']), [...neutral, ...painted(fallback(['--dude-info-subtle']))], TEXT);

    const vars = { ...base };
    for (const role of [
      page, hover, pressed, selected, sunken, canvas, bgDisabled,
      foreground, muted, fgDisabled, onAccent,
      control, controlHover, controlPressed, borderDisabled,
      focus, focusInner, accentSubtle, accentText, emphasis, emphasisHover, emphasisPressed,
      successFg, attentionFg, dangerFg, infoFg,
    ]) {
      for (const token of role.tokens) if (role.supplied || role.replaced?.(token)) vars[token] = role.css(token);
    }
    if (reader.color(values.border)?.[3] > 0) {
      vars['--dude-border-default'] = `var(${HOST.border}, ${base['--dude-border-default']})`;
      vars['--dude-border-muted'] = `var(${HOST.border}, ${base['--dude-border-muted']})`;
    }
    if (page.supplied) vars['--dude-separator-style'] = 'solid';

    if (CSS.supports('font-family', values.sans)) {
      vars['--dude-font-ui'] = `var(${HOST.sans}, ${base['--dude-font-ui']})`;
      vars['--dude-font-display'] = `var(${HOST.sans}, ${base['--dude-font-ui']})`;
    }
    if (CSS.supports('font-family', values.display)) {
      vars['--dude-font-display'] = `var(${HOST.display}, ${vars['--dude-font-ui']})`;
    }
    if (CSS.supports('font-family', values.mono)) {
      vars['--dude-font-mono'] = `var(${HOST.mono}, ${base['--dude-font-mono']})`;
    }
    if (CSS.supports('font-weight', values.semibold)) {
      vars['--dude-font-weight-semibold'] = `var(${HOST.semibold}, ${base['--dude-font-weight-semibold']})`;
    }
    const body = reader.fontSize(values.body);
    const line = reader.lineHeight(values.leading, body ?? BASE_BODY_SIZE);
    if (body || line) {
      const scale = (body ?? BASE_BODY_SIZE) / BASE_BODY_SIZE;
      const lineScale = (line ?? BASE_BODY_LEADING * scale) / BASE_BODY_LEADING;
      Object.assign(vars, typeCssVariables(scale, lineScale));
    }
    vars['--dude-code-inline'] = /^\d*\.?\d+em$/.test(values.code)
      ? `var(${HOST.code}, ${vars['--dude-text-200']})`
      : vars['--dude-text-200'];
    const result = Object.freeze(vars);
    if (followVarsCache.size >= FOLLOW_VARS_CACHE_LIMIT) followVarsCache.clear();
    followVarsCache.set(cacheKey, result);
    return result;
  } finally {
    reader.close();
  }
}

/**
 * Resolve the active tone and full semantic CSS custom-property map for either
 * Follow GitHub app theme or a baked Canvas appearance. Shared by
 * `useCanvasTheme()` and scoped containers such as `AppearanceLivePreview`.
 */
export function resolvedAppearance(choices, current, followed = Boolean(choices?.followAppTheme)) {
  const safeChoices = choices ?? DEFAULT_PREFERENCES;
  const hostState = current ?? { hostTone: 'light', deviceDark: false, supplied: false, values: {} };
  const tone = followed
    ? hostState.hostTone
    : safeChoices.mode === 'system'
      ? (hostState.deviceDark ? 'dark' : 'light')
      : safeChoices.mode;
  const variables = followed
    ? hostState.supplied
      ? followCssVariables(hostState, safeChoices.density)
      : themeCssVariables('clearline', tone, 'system', BASE_BODY_SIZE, safeChoices.density)
    : themeCssVariables(safeChoices.theme, tone, safeChoices.fontSource, safeChoices.textScale, safeChoices.density);
  return Object.freeze({ tone, variables, followed });
}

/**
 * Return an inline-style CSS custom-property object for a scoped container
 * (such as `AppearanceLivePreview`), optionally overriding specific preference
 * choices without mutating `document.body`.
 */
export function scopedThemeStyle(overrides = null) {
  const { confirmed, choices } = getPreference();
  const current = getHost();
  const merged = overrides ? { ...choices, ...overrides } : choices;
  const followed = overrides && Object.hasOwn(overrides, 'followAppTheme')
    ? Boolean(overrides.followAppTheme)
    : confirmed;
  return resolvedAppearance(merged, current, followed).variables;
}

/**
 * The one Canvas appearance. Writes every semantic `--dude-*` and density
 * `--d-*` custom property directly onto `document.body` and mirrors confirmed
 * choices on `<html>` for first paint. Review gets only the truthful
 * `hostTone`, whatever the Canvas choice.
 */
export function useCanvasTheme() {
  const { confirmed, choices } = useSyncExternalStore(subscribePreference, getPreference);
  const current = useSyncExternalStore(subscribeHost, getHost);
  const appearance = useMemo(() => resolvedAppearance(choices, current, confirmed), [choices, current, confirmed]);
  const { tone, variables } = appearance;
  useLayoutEffect(() => {
    const root = document.documentElement;
    const attributes = { 'follow-app-theme': confirmed, theme: choices.theme, mode: choices.mode,
      density: choices.density, 'text-scale': choices.textScale, 'font-source': choices.fontSource };
    for (const [name, value] of Object.entries(attributes)) root.setAttribute(`data-dude-${name}`, String(value));
    // Native controls and scrollbars use the tone Canvas paints in.
    root.style.setProperty('color-scheme', tone);
  }, [confirmed, tone, choices]);
  const appliedKeys = useRef(new Set());
  useLayoutEffect(() => {
    // On body, where the host's documented values resolve, so portals inherit them too.
    const body = document.body;
    const nextKeys = new Set(Object.keys(variables));
    for (const previous of appliedKeys.current) {
      if (!nextKeys.has(previous)) body.style.removeProperty(previous);
    }
    for (const [name, value] of Object.entries(variables)) body.style.setProperty(name, value);
    appliedKeys.current = nextKeys;
  }, [variables]);
  useEffect(() => {
    const reread = () => { if (document.visibilityState !== 'hidden') void rereadPreference(); };
    void rereadPreference();
    window.addEventListener('focus', reread);
    document.addEventListener('visibilitychange', reread);
    return () => {
      window.removeEventListener('focus', reread);
      document.removeEventListener('visibilitychange', reread);
    };
  }, []);
  return { variables, hostTone: current.hostTone, tone, density: choices.density, followed: confirmed };
}

/**
 * What Settings > Appearance shows: the confirmed choices, their pending work
 * and messages, whether the host supplies anything, and the tone a Match
 * system mode resolves to now.
 */
export function useAppearanceSettings() {
  const state = useSyncExternalStore(subscribePreference, getPreference);
  const { supplied, hostTone, deviceDark, values } = useSyncExternalStore(subscribeHost, getHost);
  return { ...state, hostSupplied: supplied, hostTone, deviceDark, hostValues: values };
}

/** What About's update-check switch shows (072): the same saved document, its pending work and messages. */
export function useUpdateCheckSetting() {
  return useSyncExternalStore(subscribePreference, getPreference);
}
