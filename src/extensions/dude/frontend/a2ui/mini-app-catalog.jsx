import React, { useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Copy,
  Download,
  FileText,
  Info,
  Upload,
} from 'lucide-react';
import { Button } from '../components/ui/button.jsx';
import { Markdown } from '../markdown.jsx';
import { cn } from '../lib/utils.js';
import {
  DUDE_MINI_APP_CATALOG_ID,
  DUDE_MINI_APP_FILE_DROP_ALLOWLIST,
  DUDE_MINI_APP_OUTPUT_MIMES,
  createMiniAppA2uiRegistry,
  deriveFilename,
} from '../../lib/mini-app-catalog.mjs';
import { createDefaultA2uiRendererRegistry } from './catalog.jsx';

const UTF8_ENCODER = new TextEncoder();
const UTF8_DECODER_FATAL = new TextDecoder('utf-8', { fatal: true });
const NUMBER_FORMAT = new Intl.NumberFormat('en-US');

const MAX_DROP_BYTES = 262_144;
const MAX_DROP_FILES = 4;
const MAX_FILENAME_LENGTH = 128;
const MAX_LCS_CELLS = 250_000;

const OUTPUT_MIME_SET = new Set(DUDE_MINI_APP_OUTPUT_MIMES);
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u;
const BINARY_CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u;

function asText(value, fallback = '') {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return fallback;
}

function utf8Bytes(value) {
  return UTF8_ENCODER.encode(value || '').length;
}

function formatBytes(count) {
  return `${NUMBER_FORMAT.format(count)} B`;
}

function hasLoneSurrogate(value) {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xD800 && code <= 0xDBFF) {
      if (i + 1 >= value.length) return true;
      const next = value.charCodeAt(i + 1);
      if (next < 0xDC00 || next > 0xDFFF) return true;
      i += 1;
    } else if (code >= 0xDC00 && code <= 0xDFFF) {
      return true;
    }
  }
  return false;
}

function isValidPlainBasename(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_FILENAME_LENGTH) {
    return false;
  }
  if (value.includes('/') || value.includes('\\') || value.includes('..') || value.includes(':')) {
    return false;
  }
  if (value.startsWith('.') || CONTROL_CHAR_RE.test(value) || hasLoneSurrogate(value)) {
    return false;
  }
  return value.trim() === value && value.trim().length > 0;
}

function getLowercaseExtension(filename) {
  const dot = filename.lastIndexOf('.');
  if (dot <= 0 || dot === filename.length - 1) return '';
  return filename.slice(dot).toLowerCase();
}

function normalizeBaseMime(rawMime) {
  if (typeof rawMime !== 'string') return '';
  const parts = rawMime.split(';').map((part) => part.trim());
  const base = (parts[0] || '').toLowerCase();
  if (!base) return '';
  for (let i = 1; i < parts.length; i += 1) {
    if (!/^charset\s*=\s*"?utf-8"?$/i.test(parts[i])) return '';
  }
  return base;
}

function hasBinaryBytes(bytes) {
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    if (b === 0x00 || (b <= 0x08) || b === 0x0b || b === 0x0c || (b >= 0x0e && b <= 0x1f) || b === 0x7f) {
      return true;
    }
  }
  return false;
}

function isUserActivatedEvent(event) {
  return Boolean(event && (event.nativeEvent?.isTrusted === true || event.isTrusted === true));
}

function mapActionVariant(variant) {
  switch (variant) {
    case 'primary': return 'default';
    case 'borderless':
    case 'quiet': return 'ghost';
    case 'danger': return 'destructive';
    case 'secondary':
    case 'default':
    default: return 'secondary';
  }
}

function CapabilityDegraded({ id, reason }) {
  return (
    <div
      className="dude-a2ui-degraded"
      data-a2ui-degraded="true"
      data-a2ui-component-id={id}
      role="note"
    >
      <Info aria-hidden="true" className="dude-a2ui-degraded-icon" />
      <span className="min-w-0 flex-1 break-words">{reason}</span>
    </div>
  );
}

/**
 * Bounded LCS line diff with O(n + m) linear fallback when `n * m > 250,000`.
 * @param {string} beforeText
 * @param {string} afterText
 * @returns {Array<{ type: 'eq' | 'del' | 'add', text: string, lineBefore?: number, lineAfter?: number }>}
 */
export function computeLineDiff(beforeText, afterText) {
  const normBefore = typeof beforeText === 'string' ? beforeText.replace(/\r\n?/g, '\n') : '';
  const normAfter = typeof afterText === 'string' ? afterText.replace(/\r\n?/g, '\n') : '';
  const a = normBefore ? normBefore.split('\n') : [];
  const b = normAfter ? normAfter.split('\n') : [];
  const n = a.length;
  const m = b.length;
  /** @type {Array<{ type: 'eq' | 'del' | 'add', text: string, lineBefore?: number, lineAfter?: number }>} */
  const ops = [];

  if (n * m <= MAX_LCS_CELLS) {
    const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i -= 1) {
      for (let j = m - 1; j >= 0; j -= 1) {
        dp[i][j] = a[i] === b[j]
          ? dp[i + 1][j + 1] + 1
          : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a[i] === b[j]) {
        ops.push({ type: 'eq', text: a[i], lineBefore: i + 1, lineAfter: j + 1 });
        i += 1;
        j += 1;
      } else if (i < n && (j === m || dp[i + 1][j] >= dp[i][j + 1])) {
        ops.push({ type: 'del', text: a[i], lineBefore: i + 1 });
        i += 1;
      } else {
        ops.push({ type: 'add', text: b[j], lineAfter: j + 1 });
        j += 1;
      }
    }
    return ops;
  }

  const maxLen = Math.max(n, m);
  for (let k = 0; k < maxLen; k += 1) {
    if (k < n && k < m && a[k] === b[k]) {
      ops.push({ type: 'eq', text: a[k], lineBefore: k + 1, lineAfter: k + 1 });
    } else {
      if (k < n) ops.push({ type: 'del', text: a[k], lineBefore: k + 1 });
      if (k < m) ops.push({ type: 'add', text: b[k], lineAfter: k + 1 });
    }
  }
  return ops;
}

function FileDropZoneRenderer({ node, disabled, errors, surfaceContext, resolve, getValue, setValue }) {
  const id = useId();
  const inputRef = useRef(null);
  const [dragOver, setDragOver] = useState(false);
  const [dropError, setDropError] = useState('');

  const fileDropCap = surfaceContext?.appCapabilities?.fileDrop;
  const hasCapability = Boolean(
    fileDropCap
    && typeof fileDropCap === 'object'
    && Array.isArray(fileDropCap.extensions)
    && fileDropCap.extensions.length > 0
    && Array.isArray(fileDropCap.mimeTypes)
    && fileDropCap.mimeTypes.length > 0,
  );

  const bounds = useMemo(() => {
    if (!hasCapability) return null;
    const manifestExts = new Set(
      fileDropCap.extensions.filter((ext) => typeof ext === 'string' && Object.hasOwn(DUDE_MINI_APP_FILE_DROP_ALLOWLIST, ext)),
    );
    let extensions = manifestExts;
    if (Array.isArray(node.accept) && node.accept.length > 0) {
      const subset = new Set();
      for (const ext of node.accept) {
        if (typeof ext === 'string' && manifestExts.has(ext)) subset.add(ext);
      }
      if (subset.size > 0) extensions = subset;
    }
    const mimeTypes = new Set(
      fileDropCap.mimeTypes
        .filter((m) => typeof m === 'string')
        .map((m) => m.toLowerCase()),
    );
    const manifestMaxFiles = Number.isInteger(fileDropCap.maxFiles) && fileDropCap.maxFiles >= 1
      ? Math.min(fileDropCap.maxFiles, MAX_DROP_FILES)
      : 1;
    const nodeMaxFiles = Number.isInteger(node.maxFiles) && node.maxFiles >= 1
      ? Math.min(node.maxFiles, MAX_DROP_FILES)
      : manifestMaxFiles;
    const maxFiles = Math.min(manifestMaxFiles, nodeMaxFiles);

    const manifestMaxBytes = Number.isInteger(fileDropCap.maxBytes) && fileDropCap.maxBytes >= 1
      ? Math.min(fileDropCap.maxBytes, MAX_DROP_BYTES)
      : MAX_DROP_BYTES;
    const nodeMaxBytes = Number.isInteger(node.maxBytes) && node.maxBytes >= 1
      ? Math.min(node.maxBytes, MAX_DROP_BYTES)
      : manifestMaxBytes;
    const maxBytes = Math.min(manifestMaxBytes, nodeMaxBytes);

    return {
      extensions,
      extensionList: [...extensions],
      mimeTypes,
      maxFiles,
      maxBytes,
      acceptAttr: [...extensions, ...mimeTypes].join(','),
    };
  }, [hasCapability, fileDropCap, node.accept, node.maxFiles, node.maxBytes]);

  if (!hasCapability || !bounds || bounds.extensionList.length === 0) {
    return (
      <CapabilityDegraded
        id={node.id}
        reason="File drop is not permitted by this mini-app's declared capabilities."
      />
    );
  }

  const isLocked = Boolean(disabled || surfaceContext?.busy);
  const label = node.label !== undefined ? asText(resolve(node.label)) : '';
  const hint = node.hint !== undefined ? asText(resolve(node.hint)) : '';
  const rawFiles = getValue(node.value);
  const loadedFiles = Array.isArray(rawFiles)
    ? rawFiles.filter(
      (item) => item && typeof item === 'object' && !Array.isArray(item)
        && typeof item.name === 'string'
        && typeof item.mimeType === 'string'
        && typeof item.content === 'string',
    )
    : [];

  const samples = Array.isArray(node.samples) ? node.samples : [];
  const allAlerts = [
    ...(dropError ? [dropError] : []),
    ...(Array.isArray(errors) ? errors : []),
  ];

  const commitFiles = (nextFiles) => {
    setDropError('');
    setValue(node.value, nextFiles);
    surfaceContext?.onDropFiles?.(node.id, nextFiles);
  };

  const resolveFileMime = (ext, rawType) => {
    const extAllowed = DUDE_MINI_APP_FILE_DROP_ALLOWLIST[ext] ?? [];
    const allowedForExt = extAllowed.filter((m) => bounds.mimeTypes.has(m));
    if (allowedForExt.length === 0) return null;
    if (!rawType) return allowedForExt[0];
    let normalized = normalizeBaseMime(rawType);
    if ((ext === '.md' || ext === '.markdown') && normalized === 'text/x-markdown' && allowedForExt.includes('text/markdown')) {
      normalized = 'text/markdown';
    }
    return normalized && allowedForExt.includes(normalized) ? normalized : null;
  };

  const ingestFileList = async (fileList) => {
    if (isLocked) return;
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    if (bounds.maxFiles === 1 && incoming.length > 1) {
      setDropError('Only 1 file is allowed at a time.');
      return;
    }
    if (bounds.maxFiles > 1 && incoming.length > bounds.maxFiles) {
      setDropError(`At most ${bounds.maxFiles} files are allowed.`);
      return;
    }

    /** @type {Array<{ name: string, mimeType: string, content: string }>} */
    const validated = [];
    for (const file of incoming) {
      const rawName = typeof file?.name === 'string' ? file.name : '';
      const displayName = rawName ? rawName.slice(0, 80) : 'file';
      if (!isValidPlainBasename(rawName)) {
        setDropError(`Rejected ${displayName}: filename must be a plain basename without paths or control characters.`);
        return;
      }
      const ext = getLowercaseExtension(rawName);
      if (!ext || !bounds.extensions.has(ext)) {
        setDropError(
          `Rejected ${rawName}: only plain UTF-8 ${bounds.extensionList.join(', ')} files (<= ${formatBytes(bounds.maxBytes)}) are allowed.`,
        );
        return;
      }
      const mimeType = resolveFileMime(ext, file.type);
      if (!mimeType) {
        setDropError(`Rejected ${rawName}: media type "${file.type || 'unknown'}" is not allowed for ${ext}.`);
        return;
      }
      if (typeof file.size === 'number' && file.size > bounds.maxBytes) {
        setDropError(`Rejected ${rawName}: exceeds the ${formatBytes(bounds.maxBytes)} size limit.`);
        return;
      }

      let rawBytes;
      try {
        rawBytes = new Uint8Array(await file.arrayBuffer());
      } catch {
        setDropError(`Could not read ${rawName}.`);
        return;
      }
      if (rawBytes.byteLength > bounds.maxBytes) {
        setDropError(`Rejected ${rawName}: exceeds the ${formatBytes(bounds.maxBytes)} size limit.`);
        return;
      }
      if (hasBinaryBytes(rawBytes)) {
        setDropError(`Rejected ${rawName}: binary or control bytes detected.`);
        return;
      }

      let content;
      try {
        content = UTF8_DECODER_FATAL.decode(rawBytes);
      } catch {
        setDropError(`Rejected ${rawName}: file is not valid UTF-8 text.`);
        return;
      }
      if (hasLoneSurrogate(content) || BINARY_CONTROL_RE.test(content)) {
        setDropError(`Rejected ${rawName}: file contains unsupported binary or control characters.`);
        return;
      }
      if (utf8Bytes(content) > bounds.maxBytes) {
        setDropError(`Rejected ${rawName}: exceeds the ${formatBytes(bounds.maxBytes)} size limit.`);
        return;
      }

      validated.push({ name: rawName, mimeType, content });
    }

    if (bounds.maxFiles === 1) {
      commitFiles([validated[0]]);
      return;
    }

    const merged = [...loadedFiles];
    for (const item of validated) {
      const existingIdx = merged.findIndex((entry) => entry.name === item.name);
      if (existingIdx >= 0) {
        merged[existingIdx] = item;
      } else if (merged.length < bounds.maxFiles) {
        merged.push(item);
      } else {
        setDropError(`At most ${bounds.maxFiles} files can be loaded at once.`);
        return;
      }
    }
    if (merged.reduce((sum, item) => sum + utf8Bytes(item.content), 0) > MAX_DROP_BYTES) {
      setDropError(`Combined attached files exceed the ${formatBytes(MAX_DROP_BYTES)} total size limit.`);
      return;
    }
    commitFiles(merged);
  };

  const applySample = (sample) => {
    if (isLocked || !sample) return;
    const ext = getLowercaseExtension(sample.name);
    if (!isValidPlainBasename(sample.name) || !bounds.extensions.has(ext)) {
      setDropError(`Sample ${sample.name} is not permitted by this app's file limits.`);
      return;
    }
    const baseMime = normalizeBaseMime(sample.mimeType);
    const mimeType = resolveFileMime(ext, baseMime);
    if (!mimeType || typeof sample.content !== 'string' || utf8Bytes(sample.content) > bounds.maxBytes
      || hasLoneSurrogate(sample.content) || BINARY_CONTROL_RE.test(sample.content)) {
      setDropError(`Sample ${sample.name} failed plain UTF-8 validation.`);
      return;
    }
    const entry = { name: sample.name, mimeType, content: sample.content };
    if (bounds.maxFiles === 1) {
      commitFiles([entry]);
      return;
    }
    const idx = loadedFiles.findIndex((f) => f.name === entry.name);
    let next;
    if (idx >= 0) {
      next = [...loadedFiles];
      next[idx] = entry;
    } else if (loadedFiles.length < bounds.maxFiles) {
      next = [...loadedFiles, entry];
    } else {
      setDropError(`At most ${bounds.maxFiles} files can be loaded at once.`);
      return;
    }
    if (next.reduce((sum, item) => sum + utf8Bytes(item.content), 0) > MAX_DROP_BYTES) {
      setDropError(`Combined attached files exceed the ${formatBytes(MAX_DROP_BYTES)} total size limit.`);
      return;
    }
    commitFiles(next);
  };

  const removeAt = (index) => {
    if (isLocked) return;
    const next = loadedFiles.filter((_, idx) => idx !== index);
    commitFiles(next);
  };

  const hintText = hint || `Plain UTF-8 (${bounds.extensionList.join(', ')}) · up to ${formatBytes(bounds.maxBytes)}`;

  return (
    <div
      className="dude-miniapp-dz-field"
      data-a2ui-component-id={node.id}
      data-miniapp-widget="FileDropZone"
    >
      {(label || hintText) && (
        <div className="dude-miniapp-field-hd">
          {label && <span className="dude-miniapp-lbl" id={`${id}-lbl`}>{label}</span>}
          <span className="dude-eyebrow m-0">{hintText}</span>
        </div>
      )}
      <div
        className={cn('dude-miniapp-dz', dragOver && !isLocked && 'dude-miniapp-dz-over')}
        data-disabled={isLocked ? '' : undefined}
        onDragEnter={(event) => {
          if (isLocked) return;
          event.preventDefault();
          setDragOver(true);
        }}
        onDragOver={(event) => {
          if (isLocked) return;
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={(event) => {
          event.preventDefault();
          setDragOver(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          if (isLocked) return;
          void ingestFileList(event.dataTransfer?.files);
        }}
      >
        <input
          ref={inputRef}
          id={`${id}-file`}
          type="file"
          className="dude-visually-hidden"
          accept={bounds.acceptAttr}
          multiple={bounds.maxFiles > 1}
          disabled={isLocked}
          aria-labelledby={label ? `${id}-lbl` : undefined}
          onChange={(event) => {
            const list = event.target.files;
            void ingestFileList(list);
            event.target.value = '';
          }}
        />
        <div className="dude-miniapp-dz-top">
          <div className="dude-miniapp-dz-copy">
            <Upload aria-hidden="true" className="dude-miniapp-dz-ic" />
            <div className="min-w-0 break-words">
              <strong className="block">Drop a plain UTF-8 file</strong>
              <span className="dude-eyebrow block m-0">
                Session memory only. Original workspace files stay untouched on disk.
              </span>
            </div>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={isLocked}
            data-miniapp-choose-file={node.id}
            onClick={() => { if (!isLocked) inputRef.current?.click(); }}
          >
            Choose file
          </Button>
        </div>
        {samples.length > 0 && (
          <div className="dude-miniapp-samples">
            <span className="dude-eyebrow m-0">Local samples:</span>
            {samples.map((sample) => (
              <Button
                key={sample.id}
                type="button"
                variant="secondary"
                size="sm"
                disabled={isLocked}
                data-miniapp-sample={sample.id}
                onClick={() => applySample(sample)}
              >
                {sample.label}
              </Button>
            ))}
          </div>
        )}
      </div>

      {allAlerts.length > 0 && (
        <div className="dude-miniapp-alert" role="alert" data-miniapp-drop-error={node.id}>
          <AlertCircle aria-hidden="true" className="dude-miniapp-alert-ic" />
          <div className="min-w-0 flex-1 break-words">
            {allAlerts.map((msg, idx) => (
              <div key={idx}>{msg}</div>
            ))}
          </div>
        </div>
      )}

      {loadedFiles.length > 0 && (
        <div className="dude-miniapp-files" data-miniapp-file-list={node.id}>
          {loadedFiles.map((file, idx) => {
            const lineCount = file.content ? file.content.split(/\r\n?|\n/).length : 0;
            return (
              <div key={`${file.name}-${idx}`} className="dude-miniapp-file-row" data-miniapp-file={file.name}>
                <div className="dude-miniapp-file-meta">
                  <FileText aria-hidden="true" className="dude-miniapp-file-ic" />
                  <span className="dude-miniapp-file-name">{file.name}</span>
                  <span className="dude-eyebrow m-0">
                    {`${file.mimeType} · ${formatBytes(utf8Bytes(file.content))} · ${lineCount} ${lineCount === 1 ? 'line' : 'lines'} · read-only copy`}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={isLocked}
                  aria-label={`Remove ${file.name}`}
                  data-miniapp-remove-file={file.name}
                  onClick={() => removeAt(idx)}
                >
                  Remove
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function DiffRow({ op, side }) {
  const num = side === 'b' ? op.lineBefore : side === 'a' ? op.lineAfter : (op.lineAfter ?? op.lineBefore);
  const marker = op.type === 'add' ? '+' : op.type === 'del' ? '-' : '=';
  const srPrefix = op.type === 'add' ? 'Added: ' : op.type === 'del' ? 'Removed: ' : 'Unchanged: ';
  return (
    <div className={cn('dude-miniapp-dl', `dude-miniapp-dl-${op.type}`)} data-diff-line={op.type}>
      <span className="dude-miniapp-d-ln" aria-hidden="true">{num !== undefined ? String(num) : ''}</span>
      <span className="dude-miniapp-d-mk" aria-hidden="true">{marker}</span>
      <span className="dude-miniapp-d-code">
        <span className="dude-visually-hidden">{srPrefix}</span>
        {op.text || ' '}
      </span>
    </div>
  );
}

function DiffViewerRenderer({ node, surfaceContext, resolve }) {
  const [layout, setLayout] = useState('split');
  const allowed = Boolean(surfaceContext?.appCapabilities?.output?.includes('diff'));
  const beforeText = allowed ? asText(resolve(node.before)) : '';
  const afterText = allowed ? asText(resolve(node.after)) : '';
  const beforeLabel = allowed && node.beforeLabel !== undefined ? asText(resolve(node.beforeLabel), 'Before') : 'Before';
  const afterLabel = allowed && node.afterLabel !== undefined ? asText(resolve(node.afterLabel), 'After') : 'After';
  const emptyText = allowed && node.emptyText !== undefined ? asText(resolve(node.emptyText), 'No diff lines to display yet.') : 'No diff lines to display yet.';

  const ops = useMemo(() => (allowed ? computeLineDiff(beforeText, afterText) : []), [allowed, beforeText, afterText]);
  const stats = useMemo(() => {
    let added = 0;
    let removed = 0;
    let unchanged = 0;
    for (const op of ops) {
      if (op.type === 'add') added += 1;
      else if (op.type === 'del') removed += 1;
      else unchanged += 1;
    }
    return { added, removed, unchanged };
  }, [ops]);

  if (!allowed) {
    return (
      <CapabilityDegraded
        id={node.id}
        reason="Diff display is not permitted by this mini-app's declared capabilities."
      />
    );
  }

  if (!beforeText || !afterText) {
    return (
      <div
        className="dude-miniapp-empty"
        data-a2ui-component-id={node.id}
        data-miniapp-widget="DiffViewer"
      >
        {emptyText}
      </div>
    );
  }

  return (
    <div
      className="dude-miniapp-diff"
      data-a2ui-component-id={node.id}
      data-miniapp-widget="DiffViewer"
      data-diff-layout={layout}
    >
      <div className="dude-miniapp-diff-head">
        <div className="dude-miniapp-diff-stats">
          <span className="dude-miniapp-diff-stat-add">{`+${stats.added} added`}</span>
          <span className="dude-miniapp-diff-stat-del">{`-${stats.removed} removed`}</span>
          <span className="dude-miniapp-diff-stat-eq">{`=${stats.unchanged} unchanged`}</span>
        </div>
        <div className="dude-miniapp-diff-seg" role="group" aria-label="Diff view layout">
          <button
            type="button"
            className="dude-miniapp-diff-seg-btn"
            aria-pressed={layout === 'unified'}
            data-diff-toggle="unified"
            onClick={() => setLayout('unified')}
          >
            Unified
          </button>
          <button
            type="button"
            className="dude-miniapp-diff-seg-btn"
            aria-pressed={layout === 'split'}
            data-diff-toggle="split"
            onClick={() => setLayout('split')}
          >
            Split
          </button>
        </div>
      </div>

      {layout === 'unified' ? (
        <div className="dude-miniapp-diff-unified">
          {ops.map((op, index) => <DiffRow key={index} op={op} side="u" />)}
        </div>
      ) : (
        <div className="dude-miniapp-diff-split">
          <div className="dude-miniapp-diff-col">
            <div className="dude-miniapp-diff-col-hd">{beforeLabel}</div>
            {ops
              .filter((op) => op.type === 'del' || op.type === 'eq')
              .map((op, index) => <DiffRow key={`b-${index}`} op={op} side="b" />)}
          </div>
          <div className="dude-miniapp-diff-col">
            <div className="dude-miniapp-diff-col-hd">{afterLabel}</div>
            {ops
              .filter((op) => op.type === 'add' || op.type === 'eq')
              .map((op, index) => <DiffRow key={`a-${index}`} op={op} side="a" />)}
          </div>
        </div>
      )}
    </div>
  );
}

function MarkdownPreviewRenderer({ node, resolve }) {
  const content = asText(resolve(node.content));
  const label = node.label !== undefined ? asText(resolve(node.label)) : '';
  const emptyText = node.emptyText !== undefined ? asText(resolve(node.emptyText), 'No notes returned yet.') : 'No notes returned yet.';

  return (
    <div
      className="dude-miniapp-md-wrap"
      data-a2ui-component-id={node.id}
      data-miniapp-widget="MarkdownPreview"
    >
      {label && (
        <div className="dude-miniapp-md-hd">
          <span className="dude-miniapp-lbl">{label}</span>
          <span className="dude-eyebrow m-0">Offline preview · links disabled</span>
        </div>
      )}
      <div className="dude-miniapp-md">
        {content.trim().length > 0
          ? <Markdown text={content} allowLinks={false} />
          : <p className="dude-miniapp-md-empty">{emptyText}</p>}
      </div>
    </div>
  );
}

function CopyActionRenderer({ node, disabled, surfaceContext, resolve }) {
  const [feedback, setFeedback] = useState(null);
  const allowed = Boolean(surfaceContext?.appCapabilities?.output?.includes('copy'));
  if (!allowed) {
    return (
      <CapabilityDegraded
        id={node.id}
        reason="Clipboard copy is not permitted by this mini-app's declared capabilities."
      />
    );
  }

  const isLocked = Boolean(disabled || surfaceContext?.busy);
  const label = asText(resolve(node.label), 'Copy');
  const content = asText(resolve(node.content));

  const handleCopy = async (event) => {
    if (isLocked) return;
    if (!isUserActivatedEvent(event)) {
      setFeedback({ ok: false, text: 'Clipboard copy requires a direct user click.' });
      return;
    }
    if (!content) {
      setFeedback({ ok: false, text: 'Nothing to copy yet.' });
      return;
    }
    const byteCount = utf8Bytes(content);
    if (byteCount > MAX_DROP_BYTES) {
      setFeedback({ ok: false, text: `Copy refused: content exceeds the ${formatBytes(MAX_DROP_BYTES)} limit.` });
      return;
    }
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
      setFeedback({ ok: false, text: 'Clipboard is unavailable in this host. Select the text manually or use Download.' });
      return;
    }
    try {
      await navigator.clipboard.writeText(content);
      setFeedback({
        ok: true,
        text: `Copied to clipboard (${formatBytes(byteCount)}). Original workspace files stay untouched.`,
      });
      surfaceContext?.onCopy?.({ bytes: byteCount });
    } catch {
      setFeedback({ ok: false, text: 'Clipboard permission denied. Select the text manually or use Download.' });
    }
  };

  return (
    <div className="dude-miniapp-action-wrap" data-miniapp-widget="CopyAction">
      <Button
        type="button"
        variant={mapActionVariant(node.variant)}
        disabled={isLocked}
        data-a2ui-component-id={node.id}
        data-miniapp-action="copy"
        className="dude-a2ui-btn"
        onClick={handleCopy}
      >
        <Copy data-icon="inline-start" aria-hidden="true" />
        <span>{label}</span>
      </Button>
      {feedback && (
        <span
          className={cn('dude-miniapp-fb', feedback.ok ? 'dude-miniapp-fb-ok' : 'dude-miniapp-fb-err')}
          role={feedback.ok ? 'status' : 'alert'}
          aria-live={feedback.ok ? 'polite' : 'assertive'}
          data-miniapp-feedback="copy"
        >
          {feedback.text}
        </span>
      )}
    </div>
  );
}

function DownloadActionRenderer({ node, disabled, surfaceContext, resolve }) {
  const [feedback, setFeedback] = useState(null);
  const allowed = Boolean(surfaceContext?.appCapabilities?.output?.includes('download'));
  if (!allowed) {
    return (
      <CapabilityDegraded
        id={node.id}
        reason="File download is not permitted by this mini-app's declared capabilities."
      />
    );
  }

  const isLocked = Boolean(disabled || surfaceContext?.busy);
  const label = asText(resolve(node.label), 'Download');
  const content = asText(resolve(node.content));
  const rawFilename = asText(resolve(node.filename));
  const safeFilename = deriveFilename({ name: rawFilename, suffix: '', fallback: 'output.txt' });
  const rawMime = node.mimeType !== undefined ? asText(resolve(node.mimeType), 'text/plain') : 'text/plain';
  const baseMime = normalizeBaseMime(rawMime);

  const handleDownload = (event) => {
    if (isLocked) return;
    if (!isUserActivatedEvent(event)) {
      setFeedback({ ok: false, text: 'Download requires a direct user click.' });
      return;
    }
    if (!content) {
      setFeedback({ ok: false, text: 'Nothing to download yet.' });
      return;
    }
    const byteCount = utf8Bytes(content);
    if (byteCount > MAX_DROP_BYTES) {
      setFeedback({ ok: false, text: `Download refused: content exceeds the ${formatBytes(MAX_DROP_BYTES)} limit.` });
      return;
    }
    if (hasLoneSurrogate(content) || BINARY_CONTROL_RE.test(content)) {
      setFeedback({ ok: false, text: 'Download refused: content contains invalid UTF-8 or binary control bytes.' });
      return;
    }
    if (!baseMime || !OUTPUT_MIME_SET.has(baseMime)) {
      setFeedback({ ok: false, text: `Download refused: media type "${rawMime}" is not permitted.` });
      return;
    }

    let url = null;
    try {
      const blob = new Blob([content], { type: `${baseMime};charset=utf-8` });
      url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = safeFilename;
      anchor.rel = 'noopener';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => {
        try { URL.revokeObjectURL(url); } catch { /* noop */ }
      }, 250);
      setFeedback({
        ok: true,
        text: `Downloaded ${safeFilename} (${formatBytes(byteCount)}). Original workspace files stay untouched.`,
      });
      surfaceContext?.onDownload?.({ filename: safeFilename, mimeType: baseMime, bytes: byteCount });
    } catch {
      if (url) {
        try { URL.revokeObjectURL(url); } catch { /* noop */ }
      }
      setFeedback({ ok: false, text: 'Download could not start in this host.' });
    }
  };

  return (
    <div className="dude-miniapp-action-wrap" data-miniapp-widget="DownloadAction">
      <Button
        type="button"
        variant={mapActionVariant(node.variant)}
        disabled={isLocked}
        data-a2ui-component-id={node.id}
        data-miniapp-action="download"
        data-miniapp-filename={safeFilename}
        className="dude-a2ui-btn"
        onClick={handleDownload}
      >
        <Download data-icon="inline-start" aria-hidden="true" />
        <span>{label}</span>
      </Button>
      {feedback && (
        <span
          className={cn('dude-miniapp-fb', feedback.ok ? 'dude-miniapp-fb-ok' : 'dude-miniapp-fb-err')}
          role={feedback.ok ? 'status' : 'alert'}
          aria-live={feedback.ok ? 'polite' : 'assertive'}
          data-miniapp-feedback="download"
        >
          {feedback.text}
        </span>
      )}
    </div>
  );
}

export const MINI_APP_PROTOCOL_REGISTRY = createMiniAppA2uiRegistry();

export const MINI_APP_COMPONENT_RENDERERS = Object.freeze({
  FileDropZone: FileDropZoneRenderer,
  DiffViewer: DiffViewerRenderer,
  CopyAction: CopyActionRenderer,
  DownloadAction: DownloadActionRenderer,
  MarkdownPreview: MarkdownPreviewRenderer,
});

export const MINI_APP_RENDERER_REGISTRY = createDefaultA2uiRendererRegistry({
  protocolRegistry: MINI_APP_PROTOCOL_REGISTRY,
  catalogs: {
    [DUDE_MINI_APP_CATALOG_ID]: {
      components: MINI_APP_COMPONENT_RENDERERS,
    },
  },
});
