// @ts-check
/**
 * Unit and boundary tests for WORKSPACE_PATHS.ATTACHMENTS_DIR and
 * src/skills/dude-feature-definition/attachments.mjs.
 */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

import { WORKSPACE_PATHS } from '../dude-engine/lib/workspace-paths.mjs';
import {
  ALLOWED_IMAGE_SIGNATURES,
  ALLOWED_TEXT_EXTENSIONS,
  ALLOWED_TEXT_MIMES,
  ATTACHMENT_LIMITS,
  AttachmentValidationError,
  readStagedAttachmentManifest,
  sanitizeAttachmentFilename,
  validateAttachmentBytes,
} from './attachments.mjs';

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const VALID_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const VALID_WEBP = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x12, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
  Buffer.from('VP8 ', 'ascii'),
]);

/** @type {string[]} */
const scratch = [];
after(() => {
  for (const directory of scratch) fs.rmSync(directory, { recursive: true, force: true });
});

function tempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-attachments-test-'));
  scratch.push(dir);
  return dir;
}

/** @param {Buffer | string} bytes */
function digest(bytes) {
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
}

/**
 * @param {() => unknown} fn
 * @param {string} expectedCode
 */
function assertValidationCode(fn, expectedCode) {
  assert.throws(fn, (error) => {
    assert.ok(error instanceof AttachmentValidationError, `expected AttachmentValidationError, got ${String(error)}`);
    assert.equal(error.code, expectedCode, `expected code ${expectedCode}, got ${error.code}: ${error.message}`);
    return true;
  });
}

test('WORKSPACE_PATHS.ATTACHMENTS_DIR and ATTACHMENT_LIMITS match the canonical contract', () => {
  assert.equal(WORKSPACE_PATHS.ATTACHMENTS_DIR, '.dude/attachments');
  assert.equal(WORKSPACE_PATHS.IDEAS_DIR, '.dude/ideas');
  assert.equal(WORKSPACE_PATHS.SPECS_DIR, '.dude/specs');
  assert.equal(Object.isFrozen(WORKSPACE_PATHS), true);

  assert.deepEqual(ATTACHMENT_LIMITS, {
    maxCount: 5,
    maxTextBytes: 256 * 1024,
    maxImageBytes: 4 * 1024 * 1024,
    maxTotalBytes: 10 * 1024 * 1024,
    maxFilenameLength: 80,
    maxManifestBytes: 32 * 1024,
  });
  assert.equal(Object.isFrozen(ATTACHMENT_LIMITS), true);
  assert.equal(ALLOWED_TEXT_MIMES.has('text/plain'), true);
  assert.equal(ALLOWED_TEXT_MIMES.has('application/octet-stream'), false);
  assert.deepEqual(Object.keys(ALLOWED_IMAGE_SIGNATURES).sort(), ['.jpeg', '.jpg', '.png', '.webp']);
});

test('validateAttachmentBytes accepts all 23 allowed text extensions with MIME parameters stripped', () => {
  const expectedExtensions = [
    '.md', '.markdown', '.txt', '.log', '.json', '.yaml', '.yml', '.csv',
    '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.css', '.html', '.xml',
    '.py', '.sh', '.ps1', '.sql', '.diff', '.patch',
  ];
  assert.equal(ALLOWED_TEXT_EXTENSIONS.size, 23);
  assert.deepEqual([...ALLOWED_TEXT_EXTENSIONS].sort(), [...expectedExtensions].sort());

  const content = Buffer.from('café — naïve — 日本語 line 1\nline 2\n', 'utf8');
  for (const ext of expectedExtensions) {
    const result = validateAttachmentBytes({
      filename: `sample${ext.toUpperCase()}`,
      mime: 'TEXT/PLAIN; charset=utf-8',
      bytes: content,
    });
    assert.deepEqual(result, {
      kind: 'text',
      mime: 'text/plain',
      ext,
      bytes: content.length,
      sha256: digest(content),
    }, ext);
  }

  // Exact 256 KiB boundary succeeds; 256 KiB + 1 byte fails with file_too_large.
  const exactMaxText = Buffer.alloc(ATTACHMENT_LIMITS.maxTextBytes, 0x61);
  assert.equal(
    validateAttachmentBytes({ filename: 'big.log', mime: 'text/plain', bytes: exactMaxText }).bytes,
    ATTACHMENT_LIMITS.maxTextBytes,
  );
  assertValidationCode(
    () => validateAttachmentBytes({
      filename: 'too-big.log',
      mime: 'text/plain',
      bytes: Buffer.alloc(ATTACHMENT_LIMITS.maxTextBytes + 1, 0x61),
    }),
    'file_too_large',
  );
});

test('validateAttachmentBytes rejects NUL bytes, invalid UTF-8, empty text, and disallowed types', () => {
  assertValidationCode(
    () => validateAttachmentBytes({ filename: 'nul.log', mime: 'text/plain', bytes: Buffer.from('abc\x00def') }),
    'invalid_utf8',
  );
  assertValidationCode(
    () => validateAttachmentBytes({ filename: 'bad.txt', mime: 'text/plain', bytes: Buffer.from([0xff, 0xfe, 0x80]) }),
    'invalid_utf8',
  );
  assertValidationCode(
    () => validateAttachmentBytes({ filename: 'trunc.md', mime: 'text/markdown', bytes: Buffer.from([0xe2, 0x82]) }),
    'invalid_utf8',
  );
  assertValidationCode(
    () => validateAttachmentBytes({ filename: 'empty.txt', mime: 'text/plain', bytes: Buffer.alloc(0) }),
    'invalid_input',
  );

  for (const [filename, mime] of [
    ['vector.svg', 'image/svg+xml'],
    ['vector.svg', 'text/xml'],
    ['binary.exe', 'application/octet-stream'],
    ['binary.exe', 'text/plain'],
    ['archive.zip', 'application/zip'],
    ['doc.pdf', 'application/pdf'],
    ['README', 'text/plain'],
    ['notes.txt', 'application/octet-stream'],
    ['notes.txt', 'image/png'],
    ['notes.txt', 'image/svg+xml'],
    ['notes.txt', ''],
    ['notes.txt', 'text/plain; charset=utf-8\r\nX-Injected: 1'],
  ]) {
    assertValidationCode(
      () => validateAttachmentBytes({ filename, mime, bytes: Buffer.from('hello\n') }),
      'unsupported_type',
    );
  }
});

test('validateAttachmentBytes verifies PNG, JPEG, and WebP magic bytes and rejects forged images', () => {
  for (const [filename, mime, bytes, expectedMime, expectedExt] of /** @type {Array<[string, string, Buffer, string, string]>} */ ([
    ['screen.png', 'image/png', VALID_PNG, 'image/png', '.png'],
    ['photo.jpg', 'IMAGE/JPEG; charset=binary', VALID_JPEG, 'image/jpeg', '.jpg'],
    ['photo.JPEG', 'image/jpeg', VALID_JPEG, 'image/jpeg', '.jpeg'],
    ['diagram.webp', 'image/webp', VALID_WEBP, 'image/webp', '.webp'],
  ])) {
    const result = validateAttachmentBytes({ filename, mime, bytes: new Uint8Array(bytes) });
    assert.deepEqual(result, {
      kind: 'image',
      mime: expectedMime,
      ext: expectedExt,
      bytes: bytes.length,
      sha256: digest(bytes),
    }, filename);
  }

  // Exact 4 MiB boundary succeeds; 4 MiB + 1 byte fails with file_too_large.
  const exactMaxPng = Buffer.concat([VALID_PNG, Buffer.alloc(ATTACHMENT_LIMITS.maxImageBytes - VALID_PNG.length, 0x00)]);
  assert.equal(
    validateAttachmentBytes({ filename: 'max.png', mime: 'image/png', bytes: exactMaxPng }).bytes,
    ATTACHMENT_LIMITS.maxImageBytes,
  );
  const overMaxPng = Buffer.concat([VALID_PNG, Buffer.alloc(ATTACHMENT_LIMITS.maxImageBytes - VALID_PNG.length + 1, 0x00)]);
  assertValidationCode(
    () => validateAttachmentBytes({ filename: 'over.png', mime: 'image/png', bytes: overMaxPng }),
    'file_too_large',
  );

  // Forged headers (including SVG, HTML, wrong image format, WAV-in-RIFF, truncated/empty).
  const forgedSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  const forgedHtml = Buffer.from('<!doctype html><html><body><script>alert(1)</script></body></html>');
  const wavHeader = Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt ', 'ascii');
  for (const [filename, mime, bytes] of /** @type {Array<[string, string, Buffer]>} */ ([
    ['disguised.png', 'image/png', forgedSvg],
    ['disguised.png', 'image/png', forgedHtml],
    ['disguised.jpg', 'image/jpeg', forgedSvg],
    ['disguised.jpeg', 'image/jpeg', forgedHtml],
    ['disguised.webp', 'image/webp', forgedSvg],
    ['disguised.webp', 'image/webp', wavHeader],
    ['wrong.jpg', 'image/jpeg', VALID_PNG],
    ['wrong.png', 'image/png', VALID_JPEG],
    ['wrong.webp', 'image/webp', VALID_PNG],
    ['short.png', 'image/png', Buffer.from([0x89, 0x50, 0x4e])],
    ['empty.png', 'image/png', Buffer.alloc(0)],
  ])) {
    assertValidationCode(
      () => validateAttachmentBytes({ filename, mime, bytes }),
      'signature_mismatch',
    );
  }

  // Mismatched MIME on valid image bytes is unsupported_type.
  assertValidationCode(
    () => validateAttachmentBytes({ filename: 'screen.png', mime: 'image/jpeg', bytes: VALID_PNG }),
    'unsupported_type',
  );
  assertValidationCode(
    () => validateAttachmentBytes({ filename: 'screen.png', mime: 'text/plain', bytes: VALID_PNG }),
    'unsupported_type',
  );
});

test('sanitizeAttachmentFilename strips traversal/drives/control chars, bounds length, and suffixes collisions deterministically', () => {
  assert.equal(sanitizeAttachmentFilename('../../etc/Error Log (1).TXT'), 'error-log-1.txt');
  assert.equal(sanitizeAttachmentFilename('C:\\Users\\Alice\\Desktop\\My Screenshot.PNG'), 'my-screenshot.png');
  assert.equal(sanitizeAttachmentFilename('D:notes..draft...final.MD'), 'notes.draft.final.md');
  assert.equal(sanitizeAttachmentFilename('..hidden-trace.LOG'), 'hidden-trace.log');
  assert.equal(sanitizeAttachmentFilename('dir/\x00bad\x1b\nname.json'), 'badname.json');
  assert.equal(sanitizeAttachmentFilename('__init__.PY'), '__init__.py');

  // Length cap <= 80 both initially and under collision suffixes.
  const huge = `${'a'.repeat(120)}.markdown`;
  const first = sanitizeAttachmentFilename(huge);
  assert.equal(first.length, 80);
  assert.ok(first.endsWith('.markdown'));

  const existingSet = new Set([first]);
  const second = sanitizeAttachmentFilename(huge, existingSet);
  assert.equal(second.length, 80);
  assert.ok(second.endsWith('-2.markdown'));
  assert.equal(existingSet.size, 1, 'sanitizeAttachmentFilename never mutates caller existingNames');

  existingSet.add(second);
  const third = sanitizeAttachmentFilename(huge, [...existingSet]);
  assert.equal(third.length, 80);
  assert.ok(third.endsWith('-3.markdown'));

  // Case-insensitive collision detection against Array and Set.
  assert.equal(sanitizeAttachmentFilename('Error.TXT', ['ERROR.txt']), 'error-2.txt');
  assert.equal(sanitizeAttachmentFilename('error.txt', new Set(['error.txt', 'error-2.txt'])), 'error-3.txt');

  // Empty/unsanitizable names -> invalid_input.
  for (const invalid of ['', '   ', '.', '..', '../../', 'dir/sub/', '.png', '....txt', '---.md', '🔥🎉.png', '\x00\x07']) {
    assertValidationCode(() => sanitizeAttachmentFilename(invalid), 'invalid_input');
  }

  // Disallowed / missing extension -> unsupported_type.
  for (const disallowed of ['payload.exe', 'diagram.svg', 'archive.zip', 'Makefile']) {
    assertValidationCode(() => sanitizeAttachmentFilename(disallowed), 'unsupported_type');
  }
});

test('readStagedAttachmentManifest validates closed schema, digests, file types, symlinks, hardlinks, .dude containment, and limits', (context) => {
  const dir = tempDir();
  const workspaceRoot = path.join(dir, 'workspace');
  fs.mkdirSync(path.join(workspaceRoot, '.dude', 'ideas'), { recursive: true });
  const stageDir = path.join(dir, 'stage');
  fs.mkdirSync(stageDir, { recursive: true });

  const textBytes = Buffer.from('error: connection reset\n', 'utf8');
  const textFile = path.join(stageDir, 'trace.log');
  fs.writeFileSync(textFile, textBytes);
  const pngFile = path.join(stageDir, 'shot.png');
  fs.writeFileSync(pngFile, VALID_PNG);

  /** @param {unknown} payload @param {string} [filename] */
  const writeManifest = (payload, filename = 'manifest.json') => {
    const manifestPath = path.join(stageDir, filename);
    fs.writeFileSync(manifestPath, typeof payload === 'string' ? payload : JSON.stringify(payload));
    return manifestPath;
  };

  const validEntryText = {
    name: 'error-log.txt',
    kind: 'text',
    mime: 'text/plain',
    bytes: textBytes.length,
    sha256: digest(textBytes),
    path: textFile,
  };
  const validEntryPng = {
    name: 'screenshot.png',
    kind: 'image',
    mime: 'image/png',
    bytes: VALID_PNG.length,
    sha256: digest(VALID_PNG),
    path: pngFile,
  };

  // Happy path.
  const validManifest = writeManifest({ version: 1, attachments: [validEntryText, validEntryPng] });
  const entries = readStagedAttachmentManifest(validManifest, { workspaceRoot });
  assert.equal(entries.length, 2);
  assert.deepEqual(
    entries.map(({ name, kind, mime, bytes, sha256 }) => ({ name, kind, mime, bytes, sha256 })),
    [
      { name: 'error-log.txt', kind: 'text', mime: 'text/plain', bytes: textBytes.length, sha256: digest(textBytes) },
      { name: 'screenshot.png', kind: 'image', mime: 'image/png', bytes: VALID_PNG.length, sha256: digest(VALID_PNG) },
    ],
  );
  assert.ok(entries[0].content.equals(textBytes));
  assert.ok(entries[1].content.equals(VALID_PNG));

  // Schema & field rejections.
  assertValidationCode(() => readStagedAttachmentManifest('relative-manifest.json'), 'invalid_input');
  assertValidationCode(() => readStagedAttachmentManifest(path.join(stageDir, 'missing.json')), 'invalid_input');
  assertValidationCode(() => readStagedAttachmentManifest(stageDir), 'invalid_input');
  assertValidationCode(() => readStagedAttachmentManifest(writeManifest('{not json', 'bad.json')), 'invalid_input');
  assertValidationCode(
    () => readStagedAttachmentManifest(writeManifest({ version: 2, attachments: [validEntryText] }, 'v2.json')),
    'invalid_input',
  );
  assertValidationCode(
    () => readStagedAttachmentManifest(writeManifest({ version: 1, attachments: [validEntryText], extra: true }, 'extra.json')),
    'invalid_input',
  );
  assertValidationCode(
    () => readStagedAttachmentManifest(writeManifest({ version: 1, attachments: [] }, 'empty.json')),
    'invalid_input',
  );
  assertValidationCode(
    () => readStagedAttachmentManifest(writeManifest({
      version: 1,
      attachments: [{ ...validEntryText, extraField: 1 }],
    }, 'entry-extra.json')),
    'invalid_input',
  );
  assertValidationCode(
    () => readStagedAttachmentManifest(writeManifest({
      version: 1,
      attachments: [validEntryText, { ...validEntryText }],
    }, 'dup.json')),
    'invalid_input',
  );
  assertValidationCode(
    () => readStagedAttachmentManifest(writeManifest({
      version: 1,
      attachments: [{ ...validEntryText, name: '../error-log.txt' }],
    }, 'unsanitized.json')),
    'invalid_input',
  );
  assertValidationCode(
    () => readStagedAttachmentManifest(writeManifest({
      version: 1,
      attachments: [{ ...validEntryText, name: 'Error-Log.TXT' }],
    }, 'upper.json')),
    'invalid_input',
  );
  assertValidationCode(
    () => readStagedAttachmentManifest(writeManifest({
      version: 1,
      attachments: [{ ...validEntryText, sha256: digest('tampered') }],
    }, 'bad-digest.json')),
    'invalid_input',
  );
  assertValidationCode(
    () => readStagedAttachmentManifest(writeManifest({
      version: 1,
      attachments: [{ ...validEntryText, bytes: textBytes.length + 1 }],
    }, 'bad-bytes.json')),
    'invalid_input',
  );
  assertValidationCode(
    () => readStagedAttachmentManifest(writeManifest({
      version: 1,
      attachments: [{ ...validEntryText, kind: 'image' }],
    }, 'bad-kind.json')),
    'invalid_input',
  );

  // Manifest size limit (> 32 KiB).
  const hugeManifest = path.join(stageDir, 'huge-manifest.json');
  fs.writeFileSync(hugeManifest, ' '.repeat(ATTACHMENT_LIMITS.maxManifestBytes + 1));
  assertValidationCode(() => readStagedAttachmentManifest(hugeManifest), 'invalid_input');

  // Forged PNG inside manifest fails signature_mismatch.
  const forgedFile = path.join(stageDir, 'forged.png');
  const forgedBytes = Buffer.from('<svg></svg>');
  fs.writeFileSync(forgedFile, forgedBytes);
  assertValidationCode(
    () => readStagedAttachmentManifest(writeManifest({
      version: 1,
      attachments: [{
        name: 'forged.png',
        kind: 'image',
        mime: 'image/png',
        bytes: forgedBytes.length,
        sha256: digest(forgedBytes),
        path: forgedFile,
      }],
    }, 'forged.json')),
    'signature_mismatch',
  );

  // > 5 count cap.
  const sixEntries = Array.from({ length: 6 }, (_, index) => ({
    ...validEntryText,
    name: `log-${index + 1}.txt`,
  }));
  assertValidationCode(
    () => readStagedAttachmentManifest(writeManifest({ version: 1, attachments: sixEntries }, 'six.json')),
    'attachment_limit_exceeded',
  );

  // > 10 MiB aggregate cap (3 x 3.5 MiB valid PNGs = 10.5 MiB > 10 MiB).
  const bigChunk = Buffer.concat([VALID_PNG, Buffer.alloc(3_670_016 - VALID_PNG.length, 0x00)]);
  const bigPngPaths = [1, 2, 3].map((index) => {
    const filePath = path.join(stageDir, `big-${index}.png`);
    fs.writeFileSync(filePath, bigChunk);
    return filePath;
  });
  const bigDigest = digest(bigChunk);
  assertValidationCode(
    () => readStagedAttachmentManifest(writeManifest({
      version: 1,
      attachments: bigPngPaths.map((filePath, index) => ({
        name: `big-${index + 1}.png`,
        kind: 'image',
        mime: 'image/png',
        bytes: bigChunk.length,
        sha256: bigDigest,
        path: filePath,
      })),
    }, 'over-10mib.json')),
    'attachment_limit_exceeded',
  );

  // Inside .dude/ rejection for both manifest and staged attachment.
  const insideDudeManifest = path.join(workspaceRoot, '.dude', 'ideas', 'manifest.json');
  fs.writeFileSync(insideDudeManifest, JSON.stringify({ version: 1, attachments: [validEntryText] }));
  assertValidationCode(
    () => readStagedAttachmentManifest(insideDudeManifest, { workspaceRoot }),
    'invalid_input',
  );
  const insideDudeAttachment = path.join(workspaceRoot, '.dude', 'ideas', 'secret.txt');
  fs.writeFileSync(insideDudeAttachment, textBytes);
  assertValidationCode(
    () => readStagedAttachmentManifest(writeManifest({
      version: 1,
      attachments: [{ ...validEntryText, path: insideDudeAttachment }],
    }, 'inside-dude-entry.json'), { workspaceRoot }),
    'invalid_input',
  );

  if (process.platform === 'win32') {
    context.diagnostic('skipping POSIX symlink/hardlink checks on win32');
    return;
  }

  // Symlinked manifest and symlinked attachment file.
  const symlinkManifest = path.join(stageDir, 'manifest-link.json');
  fs.symlinkSync(validManifest, symlinkManifest);
  assertValidationCode(() => readStagedAttachmentManifest(symlinkManifest), 'invalid_input');

  const symlinkAttachment = path.join(stageDir, 'trace-link.log');
  fs.symlinkSync(textFile, symlinkAttachment);
  assertValidationCode(
    () => readStagedAttachmentManifest(writeManifest({
      version: 1,
      attachments: [{ ...validEntryText, path: symlinkAttachment }],
    }, 'symlink-entry.json')),
    'invalid_input',
  );

  // Symlinked directory pointing into .dude/.
  const linkToDude = path.join(stageDir, 'dir-to-dude');
  fs.symlinkSync(path.join(workspaceRoot, '.dude', 'ideas'), linkToDude);
  assertValidationCode(
    () => readStagedAttachmentManifest(writeManifest({
      version: 1,
      attachments: [{ ...validEntryText, path: path.join(linkToDude, 'secret.txt') }],
    }, 'symlink-dir-dude.json'), { workspaceRoot }),
    'invalid_input',
  );

  // Hardlinked manifest (nlink > 1) and hardlinked attachment (nlink > 1).
  const hardlinkedSource = path.join(stageDir, 'hard-source.json');
  fs.writeFileSync(hardlinkedSource, JSON.stringify({ version: 1, attachments: [validEntryText] }));
  const hardlinkedManifest = path.join(stageDir, 'hard-manifest.json');
  fs.linkSync(hardlinkedSource, hardlinkedManifest);
  assertValidationCode(() => readStagedAttachmentManifest(hardlinkedManifest), 'invalid_input');

  const hardEntrySource = path.join(stageDir, 'hard-entry-a.log');
  const hardEntryAlias = path.join(stageDir, 'hard-entry-b.log');
  fs.writeFileSync(hardEntrySource, textBytes);
  fs.linkSync(hardEntrySource, hardEntryAlias);
  assertValidationCode(
    () => readStagedAttachmentManifest(writeManifest({
      version: 1,
      attachments: [{ ...validEntryText, path: hardEntryAlias }],
    }, 'hardlink-entry.json')),
    'invalid_input',
  );
});
