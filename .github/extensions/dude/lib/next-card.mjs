// @ts-check
/**
 * Dude's next step for as long as it has no answer, so that its card is back after a restart of the app.
 * Each session has one file beside Canvas's settings (see canvas-preferences.mjs), outside every repository.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** @param {string} sessionId */
function nextFile(sessionId) {
  return path.join(process.env.COPILOT_HOME || path.join(os.homedir(), '.copilot'),
    'extensions', 'dude', 'artifacts', `next-${sessionId}.json`);
}

/**
 * Read what Dude sent. Without a readable file, there's no card.
 * @param {string} sessionId
 * @returns {unknown}
 */
export function readNext(sessionId) {
  try { return JSON.parse(fs.readFileSync(nextFile(sessionId), 'utf8')); }
  catch { return null; }
}

/** @param {string} sessionId @param {unknown} next What Dude sent, or null to remove the file. */
export function saveNext(sessionId, next) {
  const file = nextFile(sessionId);
  if (next === null) {
    fs.rmSync(file, { force: true });
    return;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(next));
}
