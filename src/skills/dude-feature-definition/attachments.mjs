// @ts-check
/**
 * Shared attachment filename sanitization, content/signature validation, and
 * staged `--attachments` manifest verification for Canvas intake and the
 * `.dude/attachments/<NNN>-<slug>/` definition publishers.
 *
 * Pure Node (`node:*` only). Every check fails closed with a coded
 * `AttachmentValidationError`.
 */

import { isUtf8 } from 'node:buffer';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const ATTACHMENT_LIMITS = Object.freeze({
  maxCount: 5,
  maxTextBytes: 256 * 1024,
  maxImageBytes: 4 * 1024 * 1024,
  maxTotalBytes: 10 * 1024 * 1024,
  maxFilenameLength: 80,
  maxManifestBytes: 32 * 1024,
});

/** @type {ReadonlySet<string>} */
export const ALLOWED_TEXT_EXTENSIONS = Object.freeze(new Set([
  '.md',
  '.markdown',
  '.txt',
  '.log',
  '.json',
  '.yaml',
  '.yml',
  '.csv',
  '.js',
  '.mjs',
  '.cjs',
  '.ts',
  '.tsx',
  '.jsx',
  '.css',
  '.html',
  '.xml',
  '.py',
  '.sh',
  '.ps1',
  '.sql',
  '.diff',
  '.patch',
]));

/** @type {ReadonlySet<string>} */
export const ALLOWED_TEXT_MIMES = Object.freeze(new Set([
  'text/plain',
  'text/markdown',
  'text/x-markdown',
  'text/csv',
  'text/javascript',
  'application/javascript',
  'text/x-javascript',
  'application/x-javascript',
  'text/ecmascript',
  'application/ecmascript',
  'text/typescript',
  'application/typescript',
  'text/x-typescript',
  'text/jsx',
  'text/tsx',
  'text/css',
  'text/html',
  'text/xml',
  'application/xml',
  'application/json',
  'text/json',
  'application/yaml',
  'application/x-yaml',
  'text/yaml',
  'text/x-yaml',
  'text/x-python',
  'text/x-sh',
  'application/x-sh',
  'text/x-shellscript',
  'application/x-shellscript',
  'text/x-powershell',
  'application/x-powershell',
  'text/sql',
  'text/x-sql',
  'application/sql',
  'text/x-diff',
  'text/x-patch',
  'text/x-log',
]));

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);
const WEBP_RIFF = Buffer.from('RIFF', 'ascii');
const WEBP_FOURCC = Buffer.from('WEBP', 'ascii');

/** @param {Buffer} bytes */
const isPngSignature = (bytes) => bytes.length >= 8 && bytes.subarray(0, 8).equals(PNG_MAGIC);
/** @param {Buffer} bytes */
const isJpegSignature = (bytes) => bytes.length >= 3 && bytes.subarray(0, 3).equals(JPEG_MAGIC);
/** @param {Buffer} bytes */
const isWebpSignature = (bytes) => (
  bytes.length >= 12
  && bytes.subarray(0, 4).equals(WEBP_RIFF)
  && bytes.subarray(8, 12).equals(WEBP_FOURCC)
);

/**
 * @typedef {{
 *   mime: string,
 *   minBytes: number,
 *   matches: (bytes: Buffer) => boolean,
 * }} ImageSignatureRule
 */

/** @type {Readonly<Record<string, Readonly<ImageSignatureRule>>>} */
export const ALLOWED_IMAGE_SIGNATURES = Object.freeze({
  '.png': Object.freeze({ mime: 'image/png', minBytes: 8, matches: isPngSignature }),
  '.jpg': Object.freeze({ mime: 'image/jpeg', minBytes: 3, matches: isJpegSignature }),
  '.jpeg': Object.freeze({ mime: 'image/jpeg', minBytes: 3, matches: isJpegSignature }),
  '.webp': Object.freeze({ mime: 'image/webp', minBytes: 12, matches: isWebpSignature }),
});

const SHA256_DIGEST_RE = /^sha256:[0-9a-f]{64}$/;
const BASE_MIME_RE = /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/;
const SANITIZED_NAME_RE = /^[a-z0-9._-]+$/;
const CONTROL_CHARS_RE = /[\x00-\x1f\x7f]/;
const CONTROL_CHARS_GLOBAL_RE = /[\x00-\x1f\x7f]/g;
const MANIFEST_KEYS = Object.freeze(['version', 'attachments']);
const ENTRY_KEYS = Object.freeze(['name', 'kind', 'mime', 'bytes', 'sha256', 'path']);
const READ_CHUNK_BYTES = 64 * 1024;
const MAX_COLLISION_SUFFIX = 10_000;

export class AttachmentValidationError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = 'AttachmentValidationError';
    this.code = code;
  }
}

/** @param {string} ext @returns {boolean} */
function isAllowedExtension(ext) {
  return ALLOWED_TEXT_EXTENSIONS.has(ext) || Object.hasOwn(ALLOWED_IMAGE_SIGNATURES, ext);
}

/** @param {unknown} rawMime @returns {string} */
function normalizeBaseMime(rawMime) {
  if (typeof rawMime !== 'string' || CONTROL_CHARS_RE.test(rawMime)) return '';
  const semi = rawMime.indexOf(';');
  const base = (semi === -1 ? rawMime : rawMime.slice(0, semi)).trim().toLowerCase();
  return BASE_MIME_RE.test(base) ? base : '';
}

/** @param {Buffer} bytes @returns {string} */
function computeSha256(bytes) {
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
}

/** @param {unknown} value @param {readonly string[]} expected @returns {value is Record<string, unknown>} */
function isClosedObject(value, expected) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  const keys = Reflect.ownKeys(value);
  if (keys.length !== expected.length) return false;
  for (const key of expected) {
    if (!Object.hasOwn(value, key)) return false;
  }
  return true;
}

/**
 * Normalize a client-supplied filename into a safe, lowercase ASCII basename
 * (`[a-z0-9._-]`, `<= 80` chars) with a canonical allowed extension, stripping
 * directory segments, drive letters, `..` traversal, and control characters,
 * and appending deterministic `-2`/`-3` suffixes when colliding with
 * `existingNames`.
 *
 * @param {string} rawName
 * @param {Iterable<string> | null | undefined} [existingNames]
 * @returns {string}
 */
export function sanitizeAttachmentFilename(rawName, existingNames) {
  if (typeof rawName !== 'string') {
    throw new AttachmentValidationError('invalid_input', 'attachment filename must be a string');
  }

  const stripped = rawName.replace(CONTROL_CHARS_GLOBAL_RE, '').replace(/\\/g, '/');
  const rawSegment = stripped.slice(stripped.lastIndexOf('/') + 1).trim().replace(/^[A-Za-z]:/, '').trim();
  if (!rawSegment || rawSegment === '.' || rawSegment === '..') {
    throw new AttachmentValidationError('invalid_input', 'attachment filename is empty or invalid');
  }

  const lastDot = rawSegment.lastIndexOf('.');
  if (lastDot === 0) {
    throw new AttachmentValidationError('invalid_input', 'attachment filename must have a non-empty stem');
  }
  if (lastDot === -1) {
    if (!/[a-z0-9]/i.test(rawSegment)) {
      throw new AttachmentValidationError('invalid_input', 'attachment filename cannot be sanitized');
    }
    throw new AttachmentValidationError('unsupported_type', 'attachment filename is missing an allowed extension');
  }

  const rawStem = rawSegment.slice(0, lastDot);
  const ext = rawSegment.slice(lastDot).toLowerCase();
  const normalizedStem = rawStem
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/-{2,}/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '');

  if (!normalizedStem || !/[a-z0-9]/.test(normalizedStem)) {
    throw new AttachmentValidationError('invalid_input', 'attachment filename stem cannot be sanitized');
  }
  if (!isAllowedExtension(ext)) {
    throw new AttachmentValidationError('unsupported_type', `unsupported attachment extension '${ext}'`);
  }

  const maxLen = ATTACHMENT_LIMITS.maxFilenameLength;
  const maxBaseStemLen = maxLen - ext.length;
  const baseStem = normalizedStem.slice(0, maxBaseStemLen).replace(/[.-]+$/g, '');
  if (!baseStem || !/[a-z0-9]/.test(baseStem)) {
    throw new AttachmentValidationError('invalid_input', 'attachment filename stem cannot fit within length limit');
  }

  /** @type {Set<string>} */
  const taken = new Set();
  if (existingNames !== undefined && existingNames !== null) {
    for (const existing of existingNames) {
      if (typeof existing === 'string') taken.add(existing.toLowerCase());
    }
  }

  const initial = `${baseStem}${ext}`;
  if (!taken.has(initial)) return initial;

  for (let suffixNumber = 2; suffixNumber <= MAX_COLLISION_SUFFIX; suffixNumber += 1) {
    const suffix = `-${suffixNumber}`;
    const maxSuffixedStemLen = maxLen - ext.length - suffix.length;
    if (maxSuffixedStemLen < 1) break;
    const prefix = normalizedStem.slice(0, maxSuffixedStemLen).replace(/[.-]+$/g, '')
      || baseStem.slice(0, maxSuffixedStemLen).replace(/[.-]+$/g, '');
    if (!prefix || !/[a-z0-9]/.test(prefix)) break;
    const candidate = `${prefix}${suffix}${ext}`;
    if (candidate.length <= maxLen && !taken.has(candidate)) return candidate;
  }

  throw new AttachmentValidationError('invalid_input', 'could not allocate a unique attachment filename');
}

/**
 * Validate an attachment's extension, base MIME type, size limit, and content
 * invariants (strict UTF-8 with zero NUL bytes for text; exact magic-byte
 * signature match for PNG/JPEG/WebP images).
 *
 * @param {{ filename: string, mime: string, bytes: Buffer | Uint8Array }} input
 * @returns {{ kind: 'text' | 'image', mime: string, ext: string, bytes: number, sha256: string }}
 */
export function validateAttachmentBytes(input) {
  if (!input || typeof input !== 'object') {
    throw new AttachmentValidationError('invalid_input', 'attachment validation input must be an object');
  }
  const { filename, mime, bytes } = input;
  if (typeof filename !== 'string' || filename.length === 0 || CONTROL_CHARS_RE.test(filename)) {
    throw new AttachmentValidationError('invalid_input', 'attachment filename is invalid');
  }
  /** @type {Buffer} */
  let buf;
  if (Buffer.isBuffer(bytes)) {
    buf = bytes;
  } else if (bytes instanceof Uint8Array) {
    buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  } else {
    throw new AttachmentValidationError('invalid_input', 'attachment bytes must be a Buffer or Uint8Array');
  }

  const normalizedName = filename.replace(/\\/g, '/');
  const baseName = normalizedName.slice(normalizedName.lastIndexOf('/') + 1).trim().replace(/^[A-Za-z]:/, '').trim();
  if (!baseName || baseName === '.' || baseName === '..') {
    throw new AttachmentValidationError('invalid_input', 'attachment filename is invalid');
  }
  const lastDot = baseName.lastIndexOf('.');
  if (lastDot === 0) {
    throw new AttachmentValidationError('invalid_input', 'attachment filename must have a non-empty stem');
  }
  if (lastDot === -1 || lastDot === baseName.length - 1) {
    throw new AttachmentValidationError('unsupported_type', `attachment extension is missing or unsupported: '${baseName}'`);
  }

  const ext = baseName.slice(lastDot).toLowerCase();
  const baseMime = normalizeBaseMime(mime);

  if (ALLOWED_TEXT_EXTENSIONS.has(ext)) {
    if (!ALLOWED_TEXT_MIMES.has(baseMime)) {
      throw new AttachmentValidationError(
        'unsupported_type',
        `unsupported Content-Type '${baseMime || String(mime)}' for text attachment '${ext}'`,
      );
    }
    if (buf.length > ATTACHMENT_LIMITS.maxTextBytes) {
      throw new AttachmentValidationError(
        'file_too_large',
        `text attachment exceeds the ${ATTACHMENT_LIMITS.maxTextBytes}-byte limit`,
      );
    }
    if (buf.length === 0) {
      throw new AttachmentValidationError('invalid_input', 'text attachment must not be empty');
    }
    if (!isUtf8(buf) || buf.includes(0x00)) {
      throw new AttachmentValidationError(
        'invalid_utf8',
        'text attachment must be valid UTF-8 with no NUL bytes',
      );
    }
    return {
      kind: 'text',
      mime: baseMime,
      ext,
      bytes: buf.length,
      sha256: computeSha256(buf),
    };
  }

  if (Object.hasOwn(ALLOWED_IMAGE_SIGNATURES, ext)) {
    const rule = ALLOWED_IMAGE_SIGNATURES[ext];
    if (baseMime !== rule.mime) {
      throw new AttachmentValidationError(
        'unsupported_type',
        `unsupported Content-Type '${baseMime || String(mime)}' for image attachment '${ext}'`,
      );
    }
    if (buf.length > ATTACHMENT_LIMITS.maxImageBytes) {
      throw new AttachmentValidationError(
        'file_too_large',
        `image attachment exceeds the ${ATTACHMENT_LIMITS.maxImageBytes}-byte limit`,
      );
    }
    if (!rule.matches(buf)) {
      throw new AttachmentValidationError(
        'signature_mismatch',
        `image bytes do not match the expected ${ext} magic-byte signature`,
      );
    }
    return {
      kind: 'image',
      mime: baseMime,
      ext,
      bytes: buf.length,
      sha256: computeSha256(buf),
    };
  }

  throw new AttachmentValidationError('unsupported_type', `unsupported attachment extension '${ext}'`);
}

/** @param {string} absolutePath @returns {boolean} */
function hasDotDudeSegment(absolutePath) {
  return path.resolve(absolutePath).split(path.sep).includes('.dude');
}

/** @param {string} parent @param {string} candidate @returns {boolean} */
function isPathInside(parent, candidate) {
  const relative = path.relative(parent, candidate);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

/**
 * Assert that `filePath` (and its resolved real path) is strictly outside any
 * `.dude/` directory (including `workspaceRoot/.dude` when provided).
 * @param {string} filePath
 * @param {string} realFilePath
 * @param {string} label
 * @param {string | undefined} workspaceRoot
 */
function assertOutsideDotDude(filePath, realFilePath, label, workspaceRoot) {
  const lexicalPath = path.resolve(filePath);
  if (hasDotDudeSegment(lexicalPath) || hasDotDudeSegment(realFilePath)) {
    throw new AttachmentValidationError('invalid_input', `${label} must be outside .dude/`);
  }
  if (workspaceRoot !== undefined) {
    const lexicalDude = path.join(path.resolve(workspaceRoot), '.dude');
    if (isPathInside(lexicalDude, lexicalPath) || isPathInside(lexicalDude, realFilePath)) {
      throw new AttachmentValidationError('invalid_input', `${label} must be outside .dude/`);
    }
    try {
      const realWorkspace = fs.realpathSync.native(path.resolve(workspaceRoot));
      const realDudeCandidate = path.join(realWorkspace, '.dude');
      if (isPathInside(realDudeCandidate, realFilePath)) {
        throw new AttachmentValidationError('invalid_input', `${label} must be outside .dude/`);
      }
      if (fs.existsSync(realDudeCandidate)) {
        const realDude = fs.realpathSync.native(realDudeCandidate);
        if (isPathInside(realDude, realFilePath)) {
          throw new AttachmentValidationError('invalid_input', `${label} must be outside .dude/`);
        }
      }
    } catch (error) {
      if (error instanceof AttachmentValidationError) throw error;
    }
  }
}

/**
 * Open and read an absolute regular, non-symlink, single-link (`nlink === 1`)
 * file outside `.dude/` without exceeding `maxBytes`.
 *
 * @param {string} filePath
 * @param {number} maxBytes
 * @param {string} label
 * @param {{ workspaceRoot?: string, overflowCode?: string }} [options]
 * @returns {Buffer}
 */
function readBoundedStagedFile(filePath, maxBytes, label, options = {}) {
  const overflowCode = options.overflowCode ?? 'invalid_input';
  if (typeof filePath !== 'string' || !filePath || filePath.includes('\0') || !path.isAbsolute(filePath)) {
    throw new AttachmentValidationError('invalid_input', `${label} must be an absolute file path`);
  }

  /** @type {fs.Stats} */
  let stat;
  try {
    stat = fs.lstatSync(filePath);
  } catch {
    throw new AttachmentValidationError('invalid_input', `${label} cannot be read`);
  }
  if (stat.isSymbolicLink()) {
    throw new AttachmentValidationError('invalid_input', `${label} must not be a symbolic link`);
  }
  if (!stat.isFile()) {
    throw new AttachmentValidationError('invalid_input', `${label} must be a regular file`);
  }
  if (stat.nlink !== 1) {
    throw new AttachmentValidationError('invalid_input', `${label} must be a single-link regular file`);
  }

  /** @type {string} */
  let realFilePath;
  try {
    realFilePath = fs.realpathSync.native(filePath);
  } catch {
    throw new AttachmentValidationError('invalid_input', `${label} cannot be resolved`);
  }
  assertOutsideDotDude(filePath, realFilePath, label, options.workspaceRoot);

  if (stat.size > maxBytes) {
    throw new AttachmentValidationError(overflowCode, `${label} exceeds ${maxBytes} bytes`);
  }

  /** @type {number} */
  let fd;
  try {
    fd = fs.openSync(filePath, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
  } catch {
    throw new AttachmentValidationError('invalid_input', `${label} cannot be opened safely`);
  }
  try {
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || opened.nlink !== 1 || opened.dev !== stat.dev || opened.ino !== stat.ino) {
      throw new AttachmentValidationError('invalid_input', `${label} must be an unchanged single-link regular file`);
    }
    if (opened.size > maxBytes) {
      throw new AttachmentValidationError(overflowCode, `${label} exceeds ${maxBytes} bytes`);
    }

    /** @type {Buffer[]} */
    const chunks = [];
    let total = 0;
    const buffer = Buffer.alloc(Math.min(READ_CHUNK_BYTES, Math.max(opened.size, 1)));
    for (;;) {
      const bytesRead = fs.readSync(fd, buffer, 0, buffer.length, total);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > maxBytes) {
        throw new AttachmentValidationError(overflowCode, `${label} exceeds ${maxBytes} bytes`);
      }
      chunks.push(Buffer.from(buffer.subarray(0, bytesRead)));
    }
    return chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, total);
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * @typedef {{
 *   name: string,
 *   kind: 'text' | 'image',
 *   mime: string,
 *   bytes: number,
 *   sha256: string,
 *   content: Buffer,
 * }} ValidatedStagedAttachment
 */

/**
 * Read and strictly validate a staged `--attachments` JSON manifest and every
 * referenced staged upload file on disk.
 *
 * @param {string} manifestPath
 * @param {{ workspaceRoot?: string }} [options]
 * @returns {ValidatedStagedAttachment[]}
 */
export function readStagedAttachmentManifest(manifestPath, options = {}) {
  const manifestBytes = readBoundedStagedFile(
    manifestPath,
    ATTACHMENT_LIMITS.maxManifestBytes,
    'attachment manifest',
    { workspaceRoot: options.workspaceRoot, overflowCode: 'invalid_input' },
  );

  if (!isUtf8(manifestBytes) || manifestBytes.includes(0x00)) {
    throw new AttachmentValidationError('invalid_input', 'attachment manifest must be strict UTF-8 JSON');
  }

  /** @type {unknown} */
  let parsed;
  try {
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(manifestBytes));
  } catch {
    throw new AttachmentValidationError('invalid_input', 'attachment manifest is malformed JSON');
  }

  if (!isClosedObject(parsed, MANIFEST_KEYS)) {
    throw new AttachmentValidationError('invalid_input', 'attachment manifest must be a closed { version, attachments } object');
  }
  if (parsed.version !== 1) {
    throw new AttachmentValidationError('invalid_input', 'attachment manifest version must be 1');
  }
  if (!Array.isArray(parsed.attachments)) {
    throw new AttachmentValidationError('invalid_input', 'attachment manifest attachments must be an array');
  }
  if (parsed.attachments.length === 0) {
    throw new AttachmentValidationError('invalid_input', 'attachment manifest must contain at least 1 attachment');
  }
  if (parsed.attachments.length > ATTACHMENT_LIMITS.maxCount) {
    throw new AttachmentValidationError(
      'attachment_limit_exceeded',
      `attachment manifest exceeds the maximum of ${ATTACHMENT_LIMITS.maxCount} attachments`,
    );
  }

  /** @type {Set<string>} */
  const seenNames = new Set();
  /** @type {Array<{ name: string, kind: 'text' | 'image', mime: string, bytes: number, sha256: string, path: string }>} */
  const declaredEntries = [];
  let declaredTotalBytes = 0;

  for (let index = 0; index < parsed.attachments.length; index += 1) {
    const raw = parsed.attachments[index];
    const label = `attachment manifest entry[${index}]`;
    if (!isClosedObject(raw, ENTRY_KEYS)) {
      throw new AttachmentValidationError('invalid_input', `${label} must be a closed attachment record`);
    }

    const { name, kind, mime, bytes, sha256, path: stagedPath } = raw;
    if (
      typeof name !== 'string'
      || name.length === 0
      || name.length > ATTACHMENT_LIMITS.maxFilenameLength
      || !SANITIZED_NAME_RE.test(name)
      || name.includes('..')
      || name === '.'
      || name === '..'
      || sanitizeAttachmentFilename(name) !== name
    ) {
      throw new AttachmentValidationError('invalid_input', `${label} name must be a valid sanitized lowercase ASCII basename`);
    }
    if (seenNames.has(name)) {
      throw new AttachmentValidationError('invalid_input', `${label} duplicates attachment name '${name}'`);
    }
    seenNames.add(name);

    if (kind !== 'text' && kind !== 'image') {
      throw new AttachmentValidationError('invalid_input', `${label} kind must be 'text' or 'image'`);
    }
    if (typeof mime !== 'string' || normalizeBaseMime(mime) !== mime) {
      throw new AttachmentValidationError('invalid_input', `${label} mime must be a canonical lowercase base MIME type`);
    }

    const maxKindBytes = kind === 'text' ? ATTACHMENT_LIMITS.maxTextBytes : ATTACHMENT_LIMITS.maxImageBytes;
    if (typeof bytes !== 'number' || !Number.isSafeInteger(bytes) || bytes < 1) {
      throw new AttachmentValidationError('invalid_input', `${label} bytes must be a positive safe integer`);
    }
    if (bytes > maxKindBytes) {
      throw new AttachmentValidationError('file_too_large', `${label} exceeds the ${maxKindBytes}-byte ${kind} limit`);
    }
    declaredTotalBytes += bytes;
    if (declaredTotalBytes > ATTACHMENT_LIMITS.maxTotalBytes) {
      throw new AttachmentValidationError(
        'attachment_limit_exceeded',
        `aggregate attachment bytes exceed the ${ATTACHMENT_LIMITS.maxTotalBytes}-byte limit`,
      );
    }

    if (typeof sha256 !== 'string' || !SHA256_DIGEST_RE.test(sha256)) {
      throw new AttachmentValidationError('invalid_input', `${label} sha256 must match sha256:<64-hex>`);
    }
    if (typeof stagedPath !== 'string' || !stagedPath || stagedPath.includes('\0') || !path.isAbsolute(stagedPath)) {
      throw new AttachmentValidationError('invalid_input', `${label} path must be an absolute file path`);
    }

    declaredEntries.push({ name, kind, mime, bytes, sha256, path: stagedPath });
  }

  /** @type {ValidatedStagedAttachment[]} */
  const validatedEntries = [];
  for (const entry of declaredEntries) {
    const maxKindBytes = entry.kind === 'text' ? ATTACHMENT_LIMITS.maxTextBytes : ATTACHMENT_LIMITS.maxImageBytes;
    const content = readBoundedStagedFile(
      entry.path,
      maxKindBytes,
      `staged attachment '${entry.name}'`,
      { workspaceRoot: options.workspaceRoot, overflowCode: 'file_too_large' },
    );
    if (content.length !== entry.bytes) {
      throw new AttachmentValidationError(
        'invalid_input',
        `staged attachment '${entry.name}' byte size (${content.length}) does not match manifest (${entry.bytes})`,
      );
    }
    const verified = validateAttachmentBytes({
      filename: entry.name,
      mime: entry.mime,
      bytes: content,
    });
    if (verified.kind !== entry.kind) {
      throw new AttachmentValidationError(
        'invalid_input',
        `staged attachment '${entry.name}' kind '${verified.kind}' does not match manifest '${entry.kind}'`,
      );
    }
    if (verified.mime !== entry.mime) {
      throw new AttachmentValidationError(
        'invalid_input',
        `staged attachment '${entry.name}' mime '${verified.mime}' does not match manifest '${entry.mime}'`,
      );
    }
    if (verified.sha256 !== entry.sha256) {
      throw new AttachmentValidationError(
        'invalid_input',
        `staged attachment '${entry.name}' sha256 digest does not match manifest`,
      );
    }
    validatedEntries.push({
      name: entry.name,
      kind: verified.kind,
      mime: verified.mime,
      bytes: verified.bytes,
      sha256: verified.sha256,
      content,
    });
  }

  return validatedEntries;
}
