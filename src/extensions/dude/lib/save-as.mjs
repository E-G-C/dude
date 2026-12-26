// @ts-check
/**
 * macOS's own save dialog for the diagram viewer, and the write to the file chosen
 * there. `POST /api/save-as` in `canvas-server.mjs`, which writes no files itself,
 * checks the request first.
 */
import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';

/**
 * Prints the chosen file's URL, or nothing after Cancel. The dialog itself adds a
 * missing extension and asks before it replaces a file. `==`, because the constant is a string here.
 */
const SAVE_DIALOG = `function run([name]) {
  ObjC.import('AppKit');
  const app = $.NSApplication.sharedApplication, panel = $.NSSavePanel.savePanel;
  app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);
  panel.nameFieldStringValue = name;
  panel.allowedFileTypes = $([name.split('.').pop()]);
  panel.canCreateDirectories = true;
  app.activateIgnoringOtherApps(true);
  if (panel.runModal == $.NSModalResponseOK) return panel.URL.absoluteString.js;
}`;

/**
 * @param {string} name the suggested file name
 * @param {Buffer} bytes
 * @param {AbortSignal} signal closes the dialog
 * @returns {Promise<boolean>} whether a file was saved; false after Cancel
 */
export async function saveAs(name, bytes, signal) {
  /** @type {string} */
  const file = await new Promise((resolve, reject) => {
    execFile('/usr/bin/osascript', ['-l', 'JavaScript', '-e', SAVE_DIALOG, name], { signal },
      (error, stdout) => (error ? reject(error) : resolve(stdout.trim())));
  });
  if (file) await writeFile(new URL(file), bytes);
  return Boolean(file);
}
