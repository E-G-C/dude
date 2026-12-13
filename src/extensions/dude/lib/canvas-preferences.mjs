// @ts-check
/**
 * The per-user Canvas preferences: appearance settings (following the GitHub
 * app theme, selected built-in theme, color mode, density, text scale, and font
 * source) plus whether a session checks for a newer Dude release when it
 * starts.
 *
 * They share one file for this user on this computer, outside every
 * repository: `$COPILOT_HOME/extensions/dude/artifacts/canvas-preferences.json`,
 * or the same path under `~/.copilot` when `COPILOT_HOME` is unset. Only the
 * server resolves it. The complete document holds exactly 7 keys in
 * deterministic order:
 *   `followAppTheme`, `checkForUpdatesOnSessionStart`, `theme`, `mode`,
 *   `density`, `textScale`, `fontSource`
 * — no workspace, origin, or version. Four states are valid on read without
 * writing anything to disk:
 *   1. Absent (`ENOENT`) -> all 7 defaults
 *   2. Legacy 1-key `{"followAppTheme":<boolean>}` -> fills the other 6 defaults
 *   3. Shipped 2-key `{"followAppTheme":<boolean>,"checkForUpdatesOnSessionStart":<boolean>}`
 *      -> fills the other 5 defaults
 *   4. Complete 7-key document with exact valid types and allowlisted values
 *
 * A save changes one choice and keeps the other six. It reads the current
 * document, refuses to replace one it cannot read, and writes the complete
 * 7-key document atomically via a unique sibling temp file and rename. Saves
 * in this process run one at a time, so saving one choice never resets another.
 * Separate processes still replace the whole document: the last successful
 * rename wins.
 *
 * Copilot loads a user extension only from a folder's `extension.mjs`, so the
 * data-only `artifacts` folder never becomes one. A save creates only the
 * missing folders on this path and this one document.
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** @typedef {'clearline' | 'dude' | 'strata'} CanvasTheme */
/** @typedef {'light' | 'dark' | 'system'} CanvasMode */
/** @typedef {'comfortable' | 'compact'} CanvasDensity */
/** @typedef {13 | 14 | 15 | 16} CanvasTextScale */
/** @typedef {'system' | 'theme'} CanvasFontSource */
/**
 * @typedef {{
 *   followAppTheme: boolean,
 *   checkForUpdatesOnSessionStart: boolean,
 *   theme: CanvasTheme,
 *   mode: CanvasMode,
 *   density: CanvasDensity,
 *   textScale: CanvasTextScale,
 *   fontSource: CanvasFontSource,
 * }} CanvasPreferences
 */
/** @typedef {keyof CanvasPreferences} PreferenceKey */
/**
 * @typedef {
 *   | { key: 'followAppTheme', value: boolean }
 *   | { key: 'checkForUpdatesOnSessionStart', value: boolean }
 *   | { key: 'theme', value: CanvasTheme }
 *   | { key: 'mode', value: CanvasMode }
 *   | { key: 'density', value: CanvasDensity }
 *   | { key: 'textScale', value: CanvasTextScale }
 *   | { key: 'fontSource', value: CanvasFontSource }
 * } CanvasPreferencePatch
 */

/** The document's keys, in the deterministic order a save writes them. */
const KEYS = Object.freeze(/** @type {readonly PreferenceKey[]} */ ([
  'followAppTheme',
  'checkForUpdatesOnSessionStart',
  'theme',
  'mode',
  'density',
  'textScale',
  'fontSource',
]));

/** What an absent file reads as, and what earlier 1-key or 2-key documents leave out. */
export const DEFAULT_CANVAS_PREFERENCES = Object.freeze(/** @type {CanvasPreferences} */ ({
  followAppTheme: false,
  checkForUpdatesOnSessionStart: true,
  theme: 'clearline',
  mode: 'light',
  density: 'comfortable',
  textScale: 14,
  fontSource: 'system',
}));

const THEMES = Object.freeze(/** @type {readonly CanvasTheme[]} */ (['clearline', 'dude', 'strata']));
const MODES = Object.freeze(/** @type {readonly CanvasMode[]} */ (['light', 'dark', 'system']));
const DENSITIES = Object.freeze(/** @type {readonly CanvasDensity[]} */ (['comfortable', 'compact']));
const TEXT_SCALES = Object.freeze(/** @type {readonly CanvasTextScale[]} */ ([13, 14, 15, 16]));
const FONT_SOURCES = Object.freeze(/** @type {readonly CanvasFontSource[]} */ (['system', 'theme']));

const UNREADABLE = Object.freeze({ error: /** @type {const} */ ('preference_unreadable') });
const WRITE_FAILED = Object.freeze({ error: /** @type {const} */ ('preference_write_failed') });

/**
 * Resolved on every call, so it always follows the current `COPILOT_HOME`.
 * @returns {string}
 */
function preferenceFile() {
  return path.join(process.env.COPILOT_HOME || path.join(os.homedir(), '.copilot'),
    'extensions', 'dude', 'artifacts', 'canvas-preferences.json');
}

/**
 * Validate a scalar value for one known preference key.
 * @param {PreferenceKey} key
 * @param {unknown} value
 * @returns {boolean}
 */
function isValidValue(key, value) {
  switch (key) {
    case 'followAppTheme':
    case 'checkForUpdatesOnSessionStart':
      return typeof value === 'boolean';
    case 'theme':
      return typeof value === 'string' && THEMES.includes(/** @type {CanvasTheme} */ (value));
    case 'mode':
      return typeof value === 'string' && MODES.includes(/** @type {CanvasMode} */ (value));
    case 'density':
      return typeof value === 'string' && DENSITIES.includes(/** @type {CanvasDensity} */ (value));
    case 'textScale':
      return typeof value === 'number' && Number.isInteger(value) && TEXT_SCALES.includes(/** @type {CanvasTextScale} */ (value));
    case 'fontSource':
      return typeof value === 'string' && FONT_SOURCES.includes(/** @type {CanvasFontSource} */ (value));
    default:
      return false;
  }
}

/**
 * Construct a complete 7-key document in deterministic key order.
 * @param {CanvasPreferences} prefs
 * @returns {CanvasPreferences}
 */
function canonicalDocument(prefs) {
  return {
    followAppTheme: prefs.followAppTheme,
    checkForUpdatesOnSessionStart: prefs.checkForUpdatesOnSessionStart,
    theme: prefs.theme,
    mode: prefs.mode,
    density: prefs.density,
    textScale: prefs.textScale,
    fontSource: prefs.fontSource,
  };
}

/**
 * A stored document: the legacy 1-key `{followAppTheme}` document, the shipped
 * 2-key `{followAppTheme, checkForUpdatesOnSessionStart}` document, or the
 * complete 7-key document. Missing newer keys on the 1-key and 2-key shapes
 * are filled from `DEFAULT_CANVAS_PREFERENCES` without touching disk. Anything
 * else is null.
 * @param {unknown} value
 * @returns {CanvasPreferences | null}
 */
function parseStored(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = /** @type {Record<string, unknown>} */ (value);
  const keys = Object.keys(record);
  if (keys.length === 1 && keys[0] === 'followAppTheme') {
    if (typeof record.followAppTheme !== 'boolean') return null;
    return canonicalDocument({ ...DEFAULT_CANVAS_PREFERENCES, followAppTheme: record.followAppTheme });
  }
  if (keys.length === 2 && Object.hasOwn(record, 'followAppTheme') && Object.hasOwn(record, 'checkForUpdatesOnSessionStart')) {
    if (typeof record.followAppTheme !== 'boolean' || typeof record.checkForUpdatesOnSessionStart !== 'boolean') return null;
    return canonicalDocument({
      ...DEFAULT_CANVAS_PREFERENCES,
      followAppTheme: record.followAppTheme,
      checkForUpdatesOnSessionStart: record.checkForUpdatesOnSessionStart,
    });
  }
  if (keys.length === KEYS.length && KEYS.every(key => Object.hasOwn(record, key) && isValidValue(key, record[key]))) {
    return canonicalDocument(/** @type {CanvasPreferences} */ ({
      followAppTheme: record.followAppTheme,
      checkForUpdatesOnSessionStart: record.checkForUpdatesOnSessionStart,
      theme: record.theme,
      mode: record.mode,
      density: record.density,
      textScale: record.textScale,
      fontSource: record.fontSource,
    }));
  }
  return null;
}

/**
 * A save's request body: exactly one own known key holding a valid scalar
 * value for that key, such as `{"theme":"strata"}` or `{"textScale":15}`.
 * Anything else is null.
 * @param {unknown} value
 * @returns {CanvasPreferencePatch | null}
 */
export function parseCanvasPreferencePatch(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = /** @type {Record<string, unknown>} */ (value);
  const keys = Object.keys(record);
  if (keys.length !== 1) return null;
  const key = /** @type {PreferenceKey} */ (keys[0]);
  if (!KEYS.includes(key)) return null;
  const entry = record[key];
  if (!isValidValue(key, entry)) return null;
  return /** @type {CanvasPreferencePatch} */ ({ key, value: entry });
}

/**
 * Read the preferences once, uncached. An absent file is the defaults and
 * creates nothing. Any other failure to read it, or any document other than
 * the three accepted stored shapes, is `preference_unreadable`: never the
 * defaults, and never repaired here.
 * @returns {Promise<CanvasPreferences | typeof UNREADABLE>}
 */
export async function readCanvasPreferences() {
  let text;
  try {
    text = await fs.promises.readFile(preferenceFile(), 'utf8');
  } catch (error) {
    return /** @type {NodeJS.ErrnoException} */ (error)?.code === 'ENOENT' ? { ...DEFAULT_CANVAS_PREFERENCES } : UNREADABLE;
  }
  try {
    return parseStored(JSON.parse(text)) ?? UNREADABLE;
  } catch {
    return UNREADABLE;
  }
}

/** The tail of this process's save queue; each save starts after the one before it settles. */
let saving = Promise.resolve();

/**
 * Save one choice and keep the other six, after every save this process started
 * before it. The answer is the complete saved 7-key document;
 * `preference_unreadable` when the current document cannot be read, which is
 * left exactly as it is; or `preference_write_failed`. Reading the choices
 * never waits for this queue.
 * @param {CanvasPreferencePatch} patch
 * @returns {Promise<CanvasPreferences | typeof UNREADABLE | typeof WRITE_FAILED>}
 */
export function saveCanvasPreference(patch) {
  const saved = saving.then(() => save(patch));
  saving = saved.then(() => undefined, () => undefined);
  return saved;
}

/**
 * The complete 7-key document goes to a unique sibling staging file, which is
 * then renamed over the preference, so simultaneous savers in separate
 * processes always leave one complete document. A failure removes its staging
 * file and leaves the previous preference as it was. No survival of a power
 * loss is promised.
 * @param {CanvasPreferencePatch} patch
 * @returns {Promise<CanvasPreferences | typeof UNREADABLE | typeof WRITE_FAILED>}
 */
async function save(patch) {
  const current = await readCanvasPreferences();
  if ('error' in current) return UNREADABLE;
  const next = { ...current };
  switch (patch.key) {
    case 'followAppTheme': next.followAppTheme = patch.value; break;
    case 'checkForUpdatesOnSessionStart': next.checkForUpdatesOnSessionStart = patch.value; break;
    case 'theme': next.theme = patch.value; break;
    case 'mode': next.mode = patch.value; break;
    case 'density': next.density = patch.value; break;
    case 'textScale': next.textScale = patch.value; break;
    case 'fontSource': next.fontSource = patch.value; break;
  }
  const document = canonicalDocument(next);
  let staging = '';
  try {
    const file = preferenceFile();
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    staging = `${file}.${randomUUID()}.tmp`;
    await fs.promises.writeFile(staging, JSON.stringify(document));
    await fs.promises.rename(staging, file);
    return document;
  } catch {
    if (staging) await fs.promises.rm(staging, { force: true }).catch(() => {});
    return WRITE_FAILED;
  }
}
