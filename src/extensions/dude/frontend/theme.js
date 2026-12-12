import { useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from 'react';
import { webDarkTheme, webLightTheme } from '@fluentui/react-components';

const DARK_APPEARANCE_QUERY = '(prefers-color-scheme: dark)';

function accessibleInteractiveTheme(theme) {
  return Object.freeze({
    ...theme,
    colorNeutralStroke1: theme.colorNeutralStrokeAccessible,
    colorNeutralStroke1Hover: theme.colorNeutralStrokeAccessibleHover,
    colorNeutralStroke1Pressed: theme.colorNeutralStrokeAccessiblePressed,
    colorNeutralStroke1Selected: theme.colorNeutralStrokeAccessibleSelected,
  });
}

export const lightTheme = accessibleInteractiveTheme(webLightTheme);
export const darkTheme = accessibleInteractiveTheme(webDarkTheme);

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

const SIZE_STEPS = Object.freeze(['Base100', 'Base200', 'Base300', 'Base400', 'Base500', 'Base600',
  'Hero700', 'Hero800', 'Hero900', 'Hero1000']);

/**
 * The host-adapted Fluent theme for the host tone. Each documented value maps
 * only onto its own Fluent roles: as is, as `var(<documented>, <each token's
 * Fluent value>)`; as a `color-mix()` of the supplied values a derived state
 * starts from; and as a computed color where a pairing with a supplied color
 * would miss its WCAG minimum against the surfaces the role actually sits on.
 * A role whose value is missing or unusable, or a derived state missing one
 * of its seeds, keeps each of its tokens' default values (089: Clearline for
 * the host tone, Canvas's default appearance), so a host that supplies only
 * type changes no color, and one that supplies only colors changes no type.
 * Spacing, radii, strokes, motion, and component geometry stay the default's.
 */
function followTheme({ hostTone, values }) {
  const base = appearanceTheme('clearline', hostTone);
  const reader = colorReader();
  try {
    const mixes = CSS.supports('color', 'color-mix(in srgb, red, blue)');
    const own = token => over(reader.color(base[token]) ?? [0, 0, 0, 1], WHITE);
    // A role is the color one or more Fluent tokens take. A supplied role paints every one of its tokens with
    // its one color; any other leaves each token its own Fluent value. `color(token)` is what a token paints.
    const fluent = tokens => ({ tokens, supplied: false, css: token => base[token], color: own });
    const supplied = (tokens, color, css) => ({ tokens, supplied: true, css, color: () => color });
    const fixed = (tokens, color) => supplied(tokens, color, () => hex(color));
    const main = role => role.color(role.tokens[0]);
    /** A documented color, a reference with each token's Fluent value as its fallback. A translucent one is composited on `under` once. */
    const documented = (key, tokens, under = null) => {
      const color = reader.color(values[key]);
      if (!color || color[3] === 0) return fluent(tokens);
      if (color[3] >= 1) return supplied(tokens, color.slice(0, 3), token => `var(${HOST[key]}, ${base[token]})`);
      return under ? fixed(tokens, over(color, under)) : fluent(tokens);
    };
    /** A derived state: `percent` of `to` mixed into `from` when both are supplied, else each token's own Fluent state. */
    const mixed = (tokens, from, to, percent) => (mixes && from.supplied && to.supplied
      ? supplied(tokens, mix(main(from), main(to), percent / 100),
        token => `color-mix(in srgb, ${from.css(token)}, ${to.css(token)} ${percent}%)`)
      : fluent(tokens));
    /** Every color the roles paint, each marked with whether a supplied value set it. */
    const painted = (...roles) => roles.flatMap(role => role.tokens.map(token => ({ color: role.color(token), supplied: role.supplied })));
    /**
     * `role`, with a computed replacement wherever it misses `min` on `surfaces`. Only a pairing that
     * involves a supplied color is judged: two Fluent values keep the pairing Fluent designed, and a
     * Fluent token judged against a supplied surface is replaced on its own.
     */
    const enforce = (role, surfaces, min, toward = null) => {
      if (role.supplied) {
        const replacement = replacementFor(main(role), surfaces.map(surface => surface.color), min, toward);
        return replacement ? fixed(role.tokens, replacement) : role;
      }
      const against = surfaces.filter(surface => surface.supplied).map(surface => surface.color);
      if (!against.length) return role;
      const replaced = new Map(role.tokens.map(token => [token, replacementFor(role.color(token), against, min, toward)]));
      return { ...role, replaced: token => Boolean(replaced.get(token)),
        css: token => (replaced.get(token) ? hex(replaced.get(token)) : role.css(token)), color: token => replaced.get(token) ?? role.color(token) };
    };
    /** The first role that reaches `min` on every fill for each of its tokens. */
    const pairedOn = (fills, min, candidates) => candidates.find(role => role.tokens.every(token => worst(role.color(token), fills) >= min + SPARE));
    /** A supplied role's color for other tokens, keeping its reference and their own fallbacks. */
    const as = (tokens, role) => supplied(tokens, main(role), role.css);

    const page = documented('background', ['colorNeutralBackground1', 'colorNeutralBackground2', 'colorNeutralCardBackground']);
    const text = documented('text', ['colorNeutralForeground1', 'colorNeutralForeground1Hover', 'colorNeutralForeground1Pressed',
      'colorNeutralForeground1Selected', 'colorNeutralForeground2Hover', 'colorNeutralForeground2Pressed',
      'colorNeutralForeground2Selected', 'colorNeutralForeground3Hover', 'colorNeutralForeground3Pressed',
      'colorNeutralForeground3Selected'], main(page));
    const surface = (tokens, percent) => mixed(tokens, page, text, percent);
    const hover = surface(['colorNeutralBackground1Hover', 'colorNeutralBackground2Hover', 'colorSubtleBackgroundHover'], 6);
    const pressed = surface(['colorNeutralBackground1Pressed', 'colorNeutralBackground2Pressed', 'colorSubtleBackgroundPressed'], 10);
    const selected = surface(['colorNeutralBackground1Selected', 'colorNeutralBackground2Selected', 'colorSubtleBackgroundSelected'], 12);
    const inset3 = surface(['colorNeutralBackground3'], 4), inset4 = surface(['colorNeutralBackground4'], 6);
    const neutral = painted(page, hover, pressed, selected, inset3, inset4);
    const status = painted(fluent(['colorStatusSuccessBackground1', 'colorStatusWarningBackground1', 'colorStatusDangerBackground1']));

    const foreground = enforce(text, [...neutral, ...status], TEXT);
    const strong = main(foreground);
    const muted = enforce(documented('muted', ['colorNeutralForeground2', 'colorNeutralForeground3', 'colorNeutralForeground4'], main(page)),
      neutral, TEXT, strong);
    // Control borders take the muted text color, as Fluent pairs its accessible stroke with its muted text.
    const stroke = enforce(documented('muted', ['colorNeutralStroke1', 'colorNeutralStroke1Selected', 'colorNeutralStroke4',
      'colorNeutralStroke4Selected', 'colorNeutralStrokeAccessible', 'colorNeutralStrokeAccessibleSelected'], main(page)), neutral, BOUNDARY, strong);
    const strokeHover = enforce(mixed(['colorNeutralStroke1Hover', 'colorNeutralStroke4Hover', 'colorNeutralStrokeAccessibleHover'],
      stroke, foreground, 15), neutral, BOUNDARY, strong);
    const strokePressed = enforce(mixed(['colorNeutralStroke1Pressed', 'colorNeutralStroke4Pressed', 'colorNeutralStrokeAccessiblePressed'],
      stroke, foreground, 30), neutral, BOUNDARY, strong);
    const accent = tokens => documented('accent', tokens, main(page));
    const focus = enforce(accent(['colorStrokeFocus2', 'colorBrandStroke1', 'colorCompoundBrandStroke']), neutral, BOUNDARY);
    const tint = mixed(['colorBrandBackground2'], page, accent(['colorBrandBackground2']), 15);
    const tinted = [...neutral, ...painted(tint)];
    const brandText = enforce(accent(['colorBrandForeground1', 'colorBrandForeground2', 'colorBrandForegroundLink',
      'colorBrandForegroundLinkSelected', 'colorCompoundBrandForeground1', 'colorNeutralForeground2BrandHover',
      'colorNeutralForeground2BrandSelected']), tinted, TEXT);
    const brandTextHover = enforce(mixed(['colorBrandForeground2Hover', 'colorBrandForegroundLinkHover', 'colorCompoundBrandForeground1Hover'],
      brandText, foreground, 15), tinted, TEXT);
    const brandTextPressed = enforce(mixed(['colorBrandForeground2Pressed', 'colorBrandForegroundLinkPressed',
      'colorCompoundBrandForeground1Pressed', 'colorNeutralForeground2BrandPressed'], brandText, foreground, 30), tinted, TEXT);
    const fill = enforce(accent(['colorBrandBackground', 'colorCompoundBrandBackground']), painted(page, hover, inset3), BOUNDARY);
    const fillHover = mixed(['colorBrandBackgroundHover', 'colorBrandBackgroundSelected', 'colorCompoundBrandBackgroundHover'],
      fill, foreground, 10);
    const fillPressed = mixed(['colorBrandBackgroundPressed', 'colorCompoundBrandBackgroundPressed'], fill, foreground, 20);
    const fills = painted(fill, fillHover, fillPressed).map(surface => surface.color);
    // Text and the checked switch thumb on the app's accent fills: --color-white only where it passes on
    // every fill, else a supplied neutral or black or white that does. Fluent's own fills keep Fluent's pairs.
    const neutrals = tokens => [page, foreground].filter(role => role.supplied).map(role => as(tokens, role));
    const onBrand = ['colorNeutralForegroundOnBrand', 'colorNeutralForegroundInverted'];
    const onFill = !fill.supplied ? fluent(onBrand) : pairedOn(fills, TEXT,
      [documented('white', onBrand, main(page)), ...neutrals(onBrand), fixed(onBrand, BLACK), fixed(onBrand, WHITE)]) ?? fixed(onBrand, BLACK);
    const innerFocus = !fill.supplied ? fluent(['colorStrokeFocus1']) : pairedOn(fills, BOUNDARY,
      [...neutrals(['colorStrokeFocus1']), fluent(['colorStrokeFocus1']), fixed(['colorStrokeFocus1'], BLACK),
        fixed(['colorStrokeFocus1'], WHITE)]) ?? fluent(['colorStrokeFocus1']);
    const focusHover = enforce(mixed(['colorCompoundBrandStrokeHover'], focus, foreground, 15), neutral, BOUNDARY);
    const focusPressed = enforce(mixed(['colorCompoundBrandStrokePressed'], focus, foreground, 30), neutral, BOUNDARY);
    // Fluent's tone-matched status hues stay; only exposed text, borders, and icons are strengthened.
    const red = enforce(fluent(['colorPaletteRedForeground1', 'colorStatusDangerForeground1']), neutral, TEXT);
    const redBorder = enforce(fluent(['colorPaletteRedBorder2']), neutral, BOUNDARY);
    const warningIcon = enforce(fluent(['colorStatusWarningForeground3']),
      [...neutral, ...painted(fluent(['colorStatusWarningBackground1']))], BOUNDARY);
    const warningGlyph = enforce(fluent(['colorStatusWarningForeground1']), neutral, TEXT);
    const successGlyph = enforce(fluent(['colorStatusSuccessForeground1']), neutral, TEXT);

    const theme = {};
    for (const role of [page, hover, pressed, selected, inset3, inset4, surface(['colorNeutralBackground5'], 8),
      surface(['colorNeutralBackground6'], 10), surface(['colorNeutralBackgroundDisabled'], 5), foreground, muted,
      surface(['colorNeutralForegroundDisabled'], 38), onFill, stroke, strokeHover, strokePressed, surface(['colorNeutralStrokeDisabled'], 18),
      focus, innerFocus, focusHover, focusPressed, mixed(['colorBrandStroke2'], page, accent(['colorBrandStroke2']), 40), brandText,
      brandTextHover, brandTextPressed, fill, fillHover, fillPressed, tint, red, redBorder, warningIcon, warningGlyph, successGlyph]) {
      for (const token of role.tokens) if (role.supplied || role.replaced?.(token)) theme[token] = role.css(token);
    }
    // The supplied border is decorative only: faint rules, never an essential control boundary.
    if (reader.color(values.border)?.[3] > 0) {
      for (const token of ['colorNeutralStroke2', 'colorNeutralStroke3', 'colorNeutralStrokeSubtle']) {
        theme[token] = `var(${HOST.border}, ${base[token]})`;
      }
    }
    // The rail, table header, and pager share the app's page background, so its faint rules separate them.
    if (page.supplied) theme['dude-separator-style'] = 'solid';

    // Type: families and semibold as supplied; Base300 from the body size, and
    // every other size and line height by its Fluent ratio to Base300. Line
    // heights are lengths, since layout adds them in height calculations.
    if (CSS.supports('font-family', values.sans)) {
      theme.fontFamilyBase = `var(${HOST.sans}, ${base.fontFamilyBase})`;
      theme.fontFamilyNumeric = `var(${HOST.sans}, ${base.fontFamilyNumeric})`;
    }
    if (CSS.supports('font-family', values.mono)) theme.fontFamilyMonospace = `var(${HOST.mono}, ${base.fontFamilyMonospace})`;
    if (CSS.supports('font-weight', values.semibold)) theme.fontWeightSemibold = `var(${HOST.semibold}, ${base.fontWeightSemibold})`;
    // Page titles take the display face at Dude's own title sizes.
    if (CSS.supports('font-family', values.display)) {
      theme['dude-font-display'] = `var(${HOST.display}, ${theme.fontFamilyBase ?? base.fontFamilyBase})`;
    }
    // Inline code keeps the supplied size's relative meaning: a share of the surrounding text.
    if (/^\d*\.?\d+em$/.test(values.code)) theme['dude-code-inline'] = `var(${HOST.code}, var(--fontSizeBase200))`;
    const fluentBody = parseFloat(base.fontSizeBase300), fluentLine = parseFloat(base.lineHeightBase300);
    const body = reader.fontSize(values.body);
    const line = reader.lineHeight(values.leading, body ?? fluentBody);
    if (body || line) {
      const scale = (body ?? fluentBody) / fluentBody, lineScale = (line ?? fluentLine * scale) / fluentLine;
      for (const step of SIZE_STEPS) {
        theme[`fontSize${step}`] = `${round2(parseFloat(base[`fontSize${step}`]) * scale)}px`;
        theme[`lineHeight${step}`] = `${round2(parseFloat(base[`lineHeight${step}`]) * lineScale)}px`;
      }
    }
    return Object.freeze({ ...base, ...theme });
  } finally {
    reader.close();
  }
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

/**
 * The full Fluent v9 theme for one baked palette: Fluent's own theme for the
 * tone, with every color role, radius, and elevation mapped from the palette.
 * Each text role is checked against every plane it can sit on and nudged only
 * where it would miss 4.5:1 (WCAG 2.2 AA), each essential stroke and focus
 * ring only where it would miss 3:1, and the text on the accent fill against
 * all its states. Cards and rows take no shadow; floating surfaces take the
 * theme's overlay elevation, which Strata leaves at none.
 */
const paletteCache = new Map();
function paletteTheme(themeId, tone) {
  const key = `${themeId}:${tone}`;
  if (paletteCache.has(key)) return paletteCache.get(key);
  const spec = BAKED_THEMES[themeId] ?? BAKED_THEMES.clearline, c = spec.modes[tone] ?? spec.modes.light;
  const base = tone === 'dark' ? darkTheme : lightTheme;
  const surface = parseColor(c['bg.surface']).slice(0, 3);
  const solid = token => over(parseColor(c[token]), surface);
  const ink = solid('fg.default'), hover = parseColor(c['bg.hover']);
  const hovered = plane => hex(over(hover, plane));
  const pressed = plane => hex(hover[3] < 1 ? over([...hover.slice(0, 3), Math.min(1, hover[3] * 1.8)], plane)
    : mix(over(hover, plane), ink, 0.06));
  const planes = ['bg.surface', 'bg.nav', 'bg.raised', 'bg.sunken', 'bg.selected', 'bg.canvas'].map(solid);
  planes.push(over(hover, surface));
  const fit = (token, min, on = planes) => hex(replacementFor(solid(token), on, min) ?? solid(token));
  const fg = fit('fg.default', TEXT), muted = fit('fg.muted', TEXT), subtle = fit('fg.subtle', TEXT);
  const accentText = fit('accent.fg', TEXT), link = fit('fg.link', TEXT);
  const control = fit('border.control', BOUNDARY), focus = fit('focus.ring', BOUNDARY);
  const danger = fit('danger.fg', TEXT), success = fit('success.fg', TEXT), warning = fit('attention.fg', TEXT);
  const emphasis = solid('accent.emphasis');
  const fills = [emphasis, mix(emphasis, ink, 0.12), mix(emphasis, ink, 0.24)].map(rounded);
  const onAccent = hex(replacementFor(solid('fg.onAccent'), fills, TEXT) ?? solid('fg.onAccent'));
  const [fill, fillHover, fillPressed] = fills.map(hex);
  const strokeHover = hex(mix(parseColor(control), ink, 0.15)), strokePressed = hex(mix(parseColor(control), ink, 0.3));
  const theme = { ...base };
  const put = (value, ...tokens) => { for (const token of tokens) theme[token] = value; };
  const expand = (prefixes, suffixes) => prefixes.flatMap(p => suffixes.map(s => `${p}${s}`));
  const HPS = ['Hover', 'Pressed', 'Selected'], F13 = ['Foreground1', 'Foreground2', 'Foreground3'], B12 = ['Border1', 'Border2'];
  const plane = (token, name, states = true) => {
    const color = solid(token);
    put(hex(color), name);
    if (states) { put(hovered(color), `${name}Hover`); put(pressed(color), `${name}Pressed`); put(c['bg.selected'], `${name}Selected`); }
  };
  for (const [token, name, states] of [['bg.surface', 'colorNeutralBackground1'], ['bg.nav', 'colorNeutralBackground2'],
    ['bg.sunken', 'colorNeutralBackground3'], ['bg.sunken', 'colorNeutralBackground4'], ['bg.canvas', 'colorNeutralBackground5'],
    ['bg.canvas', 'colorNeutralBackground6', false], ['bg.raised', 'colorNeutralCardBackground']]) plane(token, name, states);
  put(c['bg.hover'], 'colorSubtleBackgroundHover');
  put(pressed(surface), 'colorSubtleBackgroundPressed');
  put(c['bg.selected'], 'colorSubtleBackgroundSelected');
  put(hex(solid('bg.sunken')), 'colorNeutralBackgroundDisabled');
  put(c.scrim, 'colorBackgroundOverlay');
  put(fg, 'colorNeutralForeground1', ...expand(['colorNeutralForeground1', 'colorNeutralForeground2', 'colorNeutralForeground3'], HPS));
  put(muted, 'colorNeutralForeground2');
  put(subtle, 'colorNeutralForeground3', 'colorNeutralForeground4');
  put(onAccent, 'colorNeutralForegroundOnBrand', 'colorNeutralForegroundInverted');
  put(accentText, 'colorBrandForeground1', ...expand(['colorBrandForeground2', 'colorCompoundBrandForeground1'], ['', 'Hover', 'Pressed']),
    ...expand(['colorNeutralForeground2Brand', 'colorNeutralForeground3Brand'], HPS));
  put(link, ...expand(['colorBrandForegroundLink'], ['', ...HPS]));
  // Essential control boundaries take the accessible stroke; the 1px rules between planes take the theme's rule.
  put(control, ...expand(['colorNeutralStroke1', 'colorNeutralStrokeAccessible'], ['', 'Selected']));
  put(strokeHover, 'colorNeutralStroke1Hover', 'colorNeutralStrokeAccessibleHover');
  put(strokePressed, 'colorNeutralStroke1Pressed', 'colorNeutralStrokeAccessiblePressed');
  put(c['border.default'], 'colorNeutralStroke2', ...expand(['colorNeutralStroke4'], ['', ...HPS]));
  put(c['border.muted'], 'colorNeutralStroke3', 'colorNeutralStrokeSubtle');
  put(fill, 'colorBrandStroke1', 'colorCompoundBrandStroke', 'colorBrandBackground', 'colorCompoundBrandBackground', 'colorBrandBackgroundStatic');
  put(fillHover, 'colorCompoundBrandStrokeHover', 'colorBrandBackgroundHover', 'colorBrandBackgroundSelected', 'colorCompoundBrandBackgroundHover');
  put(fillPressed, 'colorCompoundBrandStrokePressed', 'colorBrandBackgroundPressed', 'colorCompoundBrandBackgroundPressed');
  put(c['accent.subtle'], 'colorBrandStroke2', 'colorBrandBackground2');
  put(hovered(parseColor(c['accent.subtle'])), 'colorBrandBackground2Hover');
  put(pressed(parseColor(c['accent.subtle'])), 'colorBrandBackground2Pressed');
  put(hex(surface), 'colorStrokeFocus1');
  put(focus, 'colorStrokeFocus2');
  put(danger, ...expand(['colorPaletteRed', 'colorStatusDanger'], [...F13, ...B12]));
  put(c['danger.subtle'], ...expand(['colorPaletteRed', 'colorStatusDanger'], ['Background1', 'Background2']));
  put(success, ...expand(['colorPaletteGreen', 'colorStatusSuccess'], F13), 'colorPaletteGreenBorder1', ...expand(['colorStatusSuccess'], B12));
  put(c['success.subtle'], 'colorPaletteGreenBackground1', ...expand(['colorStatusSuccess'], ['Background1', 'Background2']));
  put(warning, ...expand(['colorPaletteYellow', 'colorPaletteDarkOrange', 'colorStatusWarning'], F13),
    'colorPaletteDarkOrangeBorder1', ...expand(['colorStatusWarning'], B12));
  put(c['attention.subtle'], 'colorPaletteDarkOrangeBackground1', ...expand(['colorStatusWarning'], ['Background1', 'Background2']));
  put('none', ...expand(['shadow2', 'shadow4', 'shadow8'], ['', 'Brand']));
  put(c['shadow.overlay'] === 'none' ? 'none' : c['shadow.overlay'], ...expand(['shadow16', 'shadow28', 'shadow64'], ['', 'Brand']));
  put(spec.shape.radiusSm, 'borderRadiusSmall');
  put(spec.shape.radiusMd, 'borderRadiusMedium');
  put(spec.shape.radiusLg, 'borderRadiusLarge');
  put(spec.shape.radiusXl, 'borderRadiusXLarge');
  const result = Object.freeze(theme);
  paletteCache.set(key, result);
  return result;
}

/** Every Fluent type size and line height, scaled from Fluent's 14px body to `textScale` px. */
function scaledType(base, textScale) {
  const scale = textScale / parseFloat(base.fontSizeBase300);
  if (scale === 1) return {};
  return Object.fromEntries(SIZE_STEPS.flatMap(step => [
    [`fontSize${step}`, `${round2(parseFloat(base[`fontSize${step}`]) * scale)}px`],
    [`lineHeight${step}`, `${round2(parseFloat(base[`lineHeight${step}`]) * scale)}px`],
  ]));
}

const appearanceCache = new Map();
/** The Fluent theme for one Canvas appearance: a baked palette, its tone, the font source, and the text size. */
export function appearanceTheme(themeId, tone, fontSource = 'system', textScale = 14) {
  const key = [themeId, tone, fontSource, textScale].join(':');
  if (appearanceCache.has(key)) return appearanceCache.get(key);
  const base = paletteTheme(themeId, tone), fonts = fontStacks(themeId, fontSource);
  const theme = Object.freeze({ ...base, fontFamilyBase: fonts.ui, fontFamilyNumeric: fonts.ui, fontFamilyMonospace: fonts.mono,
    ...scaledType(base, textScale) });
  appearanceCache.set(key, theme);
  return theme;
}

// Comfortable (default) and Compact: control, row, header, and spacing sizes.
// Targets stay at least 24px in both.
const DENSITY = Object.freeze({
  comfortable: Object.freeze({ ctrl: 32, row: 36, rowPy: 5, hdr: 46, pad: 20, gap: 12 }),
  compact: Object.freeze({ ctrl: 28, row: 30, rowPy: 3, hdr: 42, pad: 14, gap: 8 }),
});
/**
 * The shell's density custom properties. Fluent tokens carry every color and
 * font, so only the sizes live here; the theme argument keeps the signature.
 */
export function shellVariables(_theme, density) {
  const size = DENSITY[density] ?? DENSITY.comfortable;
  return {
    '--d-ctrl-h': `${size.ctrl}px`, '--d-row-h': `${size.row}px`, '--d-row-py': `${size.rowPy}px`,
    '--d-hdr-h': `${size.hdr}px`, '--d-pad': `${size.pad}px`, '--d-gap': `${size.gap}px`,
  };
}

/**
 * The one Canvas appearance, for the App's single FluentProvider. A Canvas
 * theme paints its baked palette in light, dark, or the device's tone. Follow
 * GitHub app theme follows the host tone and every documented host value,
 * falling back to Clearline for that tone wherever the host supplies nothing.
 * Review gets only the truthful host tone, whatever the choice. The confirmed
 * choices are mirrored on <html> for first paint, and read again on visible
 * focus; live host changes never read or save them.
 */
export function useCanvasTheme() {
  const { confirmed, choices } = useSyncExternalStore(subscribePreference, getPreference);
  const current = useSyncExternalStore(subscribeHost, getHost);
  const tone = confirmed ? current.hostTone
    : choices.mode === 'system' ? (current.deviceDark ? 'dark' : 'light') : choices.mode;
  const theme = useMemo(() => (confirmed
    ? current.supplied ? followTheme(current) : appearanceTheme('clearline', tone)
    : appearanceTheme(choices.theme, tone, choices.fontSource, choices.textScale)),
  [confirmed, current, tone, choices.theme, choices.fontSource, choices.textScale]);
  const variables = useMemo(() => shellVariables(theme, choices.density), [theme, choices.density]);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const attributes = { 'follow-app-theme': confirmed, theme: choices.theme, mode: choices.mode,
      density: choices.density, 'text-scale': choices.textScale, 'font-source': choices.fontSource };
    for (const [name, value] of Object.entries(attributes)) root.setAttribute(`data-dude-${name}`, String(value));
    // Native controls and scrollbars use the tone Canvas paints in.
    root.style.setProperty('color-scheme', tone);
  }, [confirmed, tone, choices]);
  useLayoutEffect(() => {
    // On body, where the host's documented values resolve, so portals inherit them too.
    const body = document.body;
    for (const [name, value] of Object.entries(variables)) body.style.setProperty(name, value);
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
  return { theme, hostTone: current.hostTone, tone, density: choices.density, followed: confirmed };
}

/**
 * What Settings > Appearance shows: the confirmed choices, their pending work
 * and messages, whether the host supplies anything, and the tone a Match
 * system mode resolves to now.
 */
export function useAppearanceSettings() {
  const state = useSyncExternalStore(subscribePreference, getPreference);
  const { supplied, hostTone, deviceDark } = useSyncExternalStore(subscribeHost, getHost);
  return { ...state, hostSupplied: supplied, hostTone, deviceDark };
}

/** What About's update-check switch shows (072): the same saved document, its pending work and messages. */
export function useUpdateCheckSetting() {
  return useSyncExternalStore(subscribePreference, getPreference);
}
