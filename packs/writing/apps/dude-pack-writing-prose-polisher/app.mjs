import { createPackAppClient, PackAppBridgeError } from '/pack-app-bridge/bridge.mjs';

const ALLOWED_EXTENSIONS = Object.freeze(['.md', '.markdown', '.txt']);
const MAX_FILE_BYTES = 262_144;
const MAX_NOTE_BYTES = 8_192;
const MAX_OUTPUT_BYTES = 262_144;
const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/;
const BINARY_CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

const UTF8_ENCODER = new TextEncoder();
const UTF8_FATAL_DECODER = new TextDecoder('utf-8', { fatal: true });

const MODE_META = Object.freeze({
  full: {
    label: 'Full pass (plain language + remove AI tropes)',
    route: null,
    routeNames: ['dude-pack-writing-style', 'dude-pack-writing-avoid-ai-tropes'],
  },
  plain: {
    label: 'Plain language only',
    route: { kind: 'skill', name: 'dude-pack-writing-style' },
    routeNames: ['dude-pack-writing-style'],
  },
  tropes: {
    label: 'Remove AI tropes only',
    route: { kind: 'skill', name: 'dude-pack-writing-avoid-ai-tropes' },
    routeNames: ['dude-pack-writing-avoid-ai-tropes'],
  },
});

const LOCAL_SAMPLES = Object.freeze({
  release: {
    name: 'release-notes-draft.md',
    mimeType: 'text/markdown',
    content: [
      '# Dude Canvas v0.9',
      '',
      "In today's fast-paced developer ecosystem, we are excited to unveil Dude Canvas v0.9 -- a game-changing, pivotal leap forward that empowers teams to seamlessly leverage structured workflows.",
      "It isn't just a UI update; it's a new way to collaborate with agents.",
      'To be clear, chat still has its place.',
      'We have carefully upgraded Node.js to 24 and added Clearline light as the default theme.',
      'That makes all the difference.',
    ].join('\n'),
  },
  pr: {
    name: 'pr-summary.md',
    mimeType: 'text/markdown',
    content: [
      '# Inbox request layout cleanup',
      '',
      'This PR delves into the Inbox component to fundamentally enhance clarity and foster a more streamlined user experience.',
      'Moreover, it is worth noting that we thoughtfully removed redundant explanation cards, underscoring our commitment to clean design.',
      'All 42 verification checks pass with zero console errors.',
    ].join('\n'),
  },
});

/** @param {string} text */
function utf8ByteLength(text) {
  return UTF8_ENCODER.encode(text).length;
}

/** @param {number} bytes */
function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  return `${kb >= 100 ? Math.round(kb) : kb.toFixed(1)} KiB`;
}

/** @param {string} filename */
function fileExtension(filename) {
  const dot = filename.lastIndexOf('.');
  return dot > 0 ? filename.slice(dot).toLowerCase() : '';
}

/** @param {string} filename */
export function derivePolishedFilename(filename) {
  const safeBase = String(filename || 'draft.md')
    .replace(/[/\\:]/g, '')
    .replace(CONTROL_CHAR_RE, '')
    .trim();
  const base = safeBase && !safeBase.startsWith('.') ? safeBase : 'draft.md';
  const dot = base.lastIndexOf('.');
  if (dot > 0) {
    const ext = base.slice(dot);
    const maxStem = Math.max(1, 128 - '-polished'.length - ext.length);
    return `${base.slice(0, dot).slice(0, maxStem)}-polished${ext}`;
  }
  return `${base.slice(0, Math.max(1, 128 - '-polished.txt'.length))}-polished.txt`;
}

/**
 * Validate a plain UTF-8 text file client-side before invoking Dude.
 * Server-side validation in Canvas remains authoritative.
 * @param {string} name
 * @param {Uint8Array} bytes
 * @returns {{ ok: true, file: { name: string, mimeType: string, content: string, bytes: number } } | { ok: false, error: string }}
 */
function validateTextBytes(name, bytes) {
  if (typeof name !== 'string' || !name.trim() || name.includes('/') || name.includes('\\')
    || name.includes('..') || name.includes(':') || name.startsWith('.') || CONTROL_CHAR_RE.test(name)) {
    return { ok: false, error: 'File name must be a plain file name without directory paths.' };
  }
  const ext = fileExtension(name);
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    return {
      ok: false,
      error: `Unsupported file type "${ext || '(none)'}". Prose Polisher accepts plain UTF-8 text files only: .md, .markdown, or .txt.`,
    };
  }
  if (bytes.byteLength > MAX_FILE_BYTES) {
    return {
      ok: false,
      error: `"${name}" is ${formatBytes(bytes.byteLength)}, which exceeds the 256 KiB plain-text file limit.`,
    };
  }
  let content;
  try {
    content = UTF8_FATAL_DECODER.decode(bytes);
  } catch {
    return { ok: false, error: `"${name}" is not valid UTF-8 text.` };
  }
  if (BINARY_CONTROL_RE.test(content)) {
    return {
      ok: false,
      error: `"${name}" contains NUL or binary control bytes. Drop a plain UTF-8 .md, .markdown, or .txt file.`,
    };
  }
  const mimeType = ext === '.txt' ? 'text/plain' : 'text/markdown';
  return {
    ok: true,
    file: { name: name.trim(), mimeType, content, bytes: bytes.byteLength },
  };
}

/**
 * Compute aligned Before/After line diff rows with bounded memory.
 * @param {string} beforeText
 * @param {string} afterText
 * @returns {{ left: Array<{ kind: string, text: string }>, right: Array<{ kind: string, text: string }> }}
 */
export function computeLineDiff(beforeText, afterText) {
  const before = beforeText.replace(/\r\n/g, '\n').split('\n');
  const after = afterText.replace(/\r\n/g, '\n').split('\n');
  const n = before.length;
  const m = after.length;

  /** @type {Array<{ kind: string, text: string }>} */
  const left = [];
  /** @type {Array<{ kind: string, text: string }>} */
  const right = [];

  if (n * m > 250_000) {
    const maxLen = Math.max(n, m);
    for (let i = 0; i < maxLen; i += 1) {
      const a = i < n ? before[i] : null;
      const b = i < m ? after[i] : null;
      if (a === b && a !== null) {
        left.push({ kind: 'eq', text: a });
        right.push({ kind: 'eq', text: b });
      } else {
        left.push(a !== null ? { kind: 'del', text: a } : { kind: 'gap', text: '' });
        right.push(b !== null ? { kind: 'add', text: b } : { kind: 'gap', text: '' });
      }
    }
    return { left, right };
  }

  const dp = new Uint32Array((n + 1) * (m + 1));
  const stride = m + 1;
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i * stride + j] = before[i] === after[j]
        ? dp[(i + 1) * stride + (j + 1)] + 1
        : Math.max(dp[(i + 1) * stride + j], dp[i * stride + (j + 1)]);
    }
  }

  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && before[i] === after[j]) {
      left.push({ kind: 'eq', text: before[i] });
      right.push({ kind: 'eq', text: after[j] });
      i += 1;
      j += 1;
    } else {
      /** @type {string[]} */
      const dels = [];
      /** @type {string[]} */
      const adds = [];
      while (i < n || j < m) {
        if (i < n && j < m && before[i] === after[j]) break;
        if (i < n && (j === m || dp[(i + 1) * stride + j] >= dp[i * stride + (j + 1)])) {
          dels.push(before[i]);
          i += 1;
        } else {
          adds.push(after[j]);
          j += 1;
        }
      }
      const rows = Math.max(dels.length, adds.length);
      for (let r = 0; r < rows; r += 1) {
        left.push(r < dels.length ? { kind: 'del', text: dels[r] } : { kind: 'gap', text: '' });
        right.push(r < adds.length ? { kind: 'add', text: adds[r] } : { kind: 'gap', text: '' });
      }
    }
  }

  return { left, right };
}

/** @param {string} code @param {string} fallback */
function explainError(code, fallback) {
  switch (code) {
    case 'app_changed':
      return 'The writing pack was refreshed while Prose Polisher was open. Reload the app before sending again.';
    case 'route_unavailable':
      return 'One of the writing pack skill routes is not installed on disk. Check Settings > Packs.';
    case 'file_too_large':
      return 'File exceeds the 256 KiB plain-text drop limit.';
    case 'unsupported_file_type':
      return 'Unsupported file type. Prose Polisher accepts plain UTF-8 .md, .markdown, or .txt files only.';
    case 'binary_content_rejected':
      return 'Binary or NUL control bytes were rejected. Drop a plain UTF-8 text file.';
    case 'invalid_utf8':
      return 'Input must be valid UTF-8 text.';
    case 'external_path_rejected':
      return 'File paths are not accepted; only plain file names and UTF-8 text content are sent.';
    case 'too_many_files':
      return 'Prose Polisher accepts one file per pass.';
    case 'not_initialized':
      return 'Waiting for the Dude Canvas host bridge to finish connecting.';
    case 'clipboard_unavailable':
      return fallback || 'Host clipboard access was unavailable. Select and copy the revised text manually.';
    default:
      return fallback || `Request failed (${code}).`;
  }
}

function initProsePolisher() {
  const dropzone = document.getElementById('dropzone');
  const chooseFileBtn = document.getElementById('choose-file-btn');
  const fileInput = /** @type {HTMLInputElement | null} */ (document.getElementById('file-input'));
  const fileErrorEl = document.getElementById('file-error');
  const loadedFileList = document.getElementById('loaded-file-list');
  const loadedFileName = document.getElementById('loaded-file-name');
  const loadedFileMeta = document.getElementById('loaded-file-meta');
  const removeFileBtn = document.getElementById('remove-file-btn');
  const draftPreview = document.getElementById('draft-preview');
  const focusNote = /** @type {HTMLTextAreaElement | null} */ (document.getElementById('focus-note'));
  const noteCounter = document.getElementById('note-counter');
  const noteErrorEl = document.getElementById('note-error');
  const invokeBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('invoke-btn'));
  const invokeBtnLabel = document.getElementById('invoke-btn-label');
  const invokeHint = document.getElementById('invoke-hint');
  const handoffStatus = document.getElementById('handoff-status');
  const outputSection = document.getElementById('output-section');
  const outputHeading = document.getElementById('output-heading');
  const revisedInput = /** @type {HTMLTextAreaElement | null} */ (document.getElementById('revised-input'));
  const diffPlaceholder = document.getElementById('diff-placeholder');
  const proseDiff = document.getElementById('prose-diff');
  const beforeLineCount = document.getElementById('before-line-count');
  const afterLineCount = document.getElementById('after-line-count');
  const afterColLabel = document.getElementById('after-col-label');
  const diffBeforeLines = document.getElementById('diff-before-lines');
  const diffAfterLines = document.getElementById('diff-after-lines');
  const copyBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('copy-btn'));
  const downloadBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('download-btn'));
  const clearRevisedBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('clear-revised-btn'));
  const outputStatus = document.getElementById('output-status');
  const themeIndicator = document.getElementById('theme-indicator');

  if (!dropzone || !chooseFileBtn || !fileInput || !fileErrorEl || !loadedFileList || !loadedFileName
    || !loadedFileMeta || !removeFileBtn || !draftPreview || !focusNote || !noteCounter || !noteErrorEl
    || !invokeBtn || !invokeBtnLabel || !invokeHint || !handoffStatus || !outputSection || !outputHeading
    || !revisedInput || !diffPlaceholder || !proseDiff || !beforeLineCount || !afterLineCount
    || !afterColLabel || !diffBeforeLines || !diffAfterLines || !copyBtn || !downloadBtn
    || !clearRevisedBtn || !outputStatus || !themeIndicator) {
    return;
  }

  /** @type {{ name: string, mimeType: string, content: string, bytes: number } | null} */
  let loadedFile = null;
  /** @type {'full' | 'plain' | 'tropes'} */
  let selectedMode = 'full';
  let sending = false;
  let hasSentReceipt = false;
  let outputSeq = 0;
  /** @type {Map<string, 'copy' | 'download'>} */
  const pendingOutputs = new Map();

  const client = createPackAppClient();

  /** @param {Record<string, any> | undefined} theme */
  function applyTheme(theme) {
    if (!theme || typeof theme !== 'object') return;
    const appearance = theme.appearance === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.appearance = appearance;
    document.documentElement.style.colorScheme = appearance;
    if (theme.tokens && typeof theme.tokens === 'object') {
      for (const [token, value] of Object.entries(theme.tokens)) {
        if (token.startsWith('--') && typeof value === 'string') {
          document.documentElement.style.setProperty(token, value);
        }
      }
    }
    const labelName = typeof theme.theme === 'string' && theme.theme
      ? theme.theme.charAt(0).toUpperCase() + theme.theme.slice(1)
      : 'Canvas';
    themeIndicator.textContent = `${labelName} ${appearance}`;
  }

  client.onInit((payload) => {
    if (payload?.theme) applyTheme(payload.theme);
    updateControls();
  });

  client.onTheme((themePayload) => {
    applyTheme(themePayload);
  });

  client.onResult((msg) => {
    const intent = pendingOutputs.get(msg.requestId);
    if (!intent) return;
    pendingOutputs.delete(msg.requestId);
    const defaultMsg = intent === 'copy' ? 'Copied revised text to clipboard.' : 'Download started.';
    renderNotice(outputStatus, 'ok', intent === 'copy' ? 'Copied' : 'Download started', msg.payload?.message || defaultMsg);
  });

  client.onError((msg) => {
    if (typeof msg.requestId !== 'string') return;
    const intent = pendingOutputs.get(msg.requestId);
    if (!intent) return;
    pendingOutputs.delete(msg.requestId);
    const title = intent === 'copy' ? 'Copy failed' : 'Download failed';
    renderNotice(outputStatus, 'err', title, explainError(msg.payload?.code || 'error', msg.payload?.message || ''));
  });

  /**
   * @param {HTMLElement} el
   * @param {'ok' | 'warn' | 'err'} intent
   * @param {string} title
   * @param {string} body
   * @param {Array<[string, string]>} [meta]
   */
  function renderNotice(el, intent, title, body, meta) {
    el.className = `notice notice-${intent}`;
    el.textContent = '';
    const titleEl = document.createElement('p');
    titleEl.className = 'notice-title';
    titleEl.textContent = title;
    const bodyEl = document.createElement('p');
    bodyEl.className = 'notice-body';
    bodyEl.textContent = body;
    el.append(titleEl, bodyEl);
    if (meta && meta.length > 0) {
      const metaEl = document.createElement('div');
      metaEl.className = 'receipt-meta';
      for (const [k, v] of meta) {
        const span = document.createElement('span');
        const strong = document.createElement('strong');
        strong.textContent = `${k}: `;
        const code = document.createElement('code');
        code.textContent = v;
        span.append(strong, code);
        metaEl.append(span);
      }
      el.append(metaEl);
    }
    el.hidden = false;
  }

  /** @param {HTMLElement} el */
  function hideNotice(el) {
    el.hidden = true;
    el.textContent = '';
  }

  /** @param {HTMLElement} container @param {Array<{ kind: string, text: string }>} rows */
  function renderDiffColumn(container, rows) {
    container.textContent = '';
    for (const row of rows) {
      const lineEl = document.createElement('div');
      lineEl.className = `diff-line ${row.kind}`;
      const markerEl = document.createElement('span');
      markerEl.className = 'diff-marker';
      markerEl.setAttribute('aria-hidden', 'true');
      const [sym, srLabel] = row.kind === 'del'
        ? ['-', 'Removed: ']
        : row.kind === 'add'
          ? ['+', 'Added: ']
          : row.kind === 'eq'
            ? ['=', 'Unchanged: ']
            : ['·', 'Blank alignment row'];
      markerEl.textContent = sym;

      const textEl = document.createElement('span');
      textEl.className = 'diff-text';
      const srEl = document.createElement('span');
      srEl.className = 'sr-only';
      srEl.textContent = srLabel;
      textEl.append(srEl, document.createTextNode(row.kind === 'gap' ? '—' : (row.text || ' ')));

      lineEl.append(markerEl, textEl);
      container.append(lineEl);
    }
  }

  function currentNoteError() {
    const note = focusNote.value;
    const bytes = utf8ByteLength(note);
    noteCounter.textContent = `${bytes.toLocaleString()} / ${MAX_NOTE_BYTES.toLocaleString()} B`;
    if (BINARY_CONTROL_RE.test(note)) {
      return 'Focus note must not contain NUL or binary control bytes.';
    }
    if (bytes > MAX_NOTE_BYTES) {
      return `Focus note exceeds ${MAX_NOTE_BYTES.toLocaleString()} bytes.`;
    }
    return '';
  }

  function renderOutputWorkspace() {
    const revised = revisedInput.value;
    const hasRevised = revised.trim().length > 0;
    const showOutput = Boolean(loadedFile || hasRevised || hasSentReceipt);
    outputSection.hidden = !showOutput;
    outputHeading.textContent = loadedFile
      ? `Non-destructive output · ${loadedFile.name}`
      : 'Non-destructive output';

    const derivedName = derivePolishedFilename(loadedFile ? loadedFile.name : 'draft.md');
    downloadBtn.textContent = `Download as ${derivedName}`;

    const outputTooBig = utf8ByteLength(revised) > MAX_OUTPUT_BYTES || BINARY_CONTROL_RE.test(revised);
    copyBtn.disabled = !hasRevised || outputTooBig;
    downloadBtn.disabled = !hasRevised || outputTooBig;
    clearRevisedBtn.hidden = !hasRevised;

    if (loadedFile && hasRevised) {
      const diff = computeLineDiff(loadedFile.content, revised);
      renderDiffColumn(diffBeforeLines, diff.left);
      renderDiffColumn(diffAfterLines, diff.right);
      const beforeCount = diff.left.filter((l) => l.kind !== 'gap').length;
      const afterCount = diff.right.filter((l) => l.kind !== 'gap').length;
      beforeLineCount.textContent = `${beforeCount} ${beforeCount === 1 ? 'line' : 'lines'}`;
      afterLineCount.textContent = `${afterCount} ${afterCount === 1 ? 'line' : 'lines'}`;
      afterColLabel.textContent = `After · ${MODE_META[selectedMode].label}`;
      proseDiff.hidden = false;
      diffPlaceholder.hidden = true;
      draftPreview.hidden = true;
    } else {
      proseDiff.hidden = true;
      diffPlaceholder.hidden = false;
      draftPreview.hidden = !loadedFile;
    }
  }

  function updateControls() {
    const noteErr = currentNoteError();
    if (noteErr) {
      noteErrorEl.textContent = noteErr;
      noteErrorEl.hidden = false;
    } else {
      noteErrorEl.textContent = '';
      noteErrorEl.hidden = true;
    }

    if (loadedFile) {
      loadedFileName.textContent = loadedFile.name;
      loadedFileMeta.textContent = `${formatBytes(loadedFile.bytes)} · UTF-8`;
      removeFileBtn.setAttribute('aria-label', `Remove ${loadedFile.name}`);
      draftPreview.textContent = loadedFile.content;
      loadedFileList.hidden = false;
    } else {
      loadedFileList.hidden = true;
      draftPreview.hidden = true;
      draftPreview.textContent = '';
    }

    const canSend = Boolean(loadedFile) && !sending && !noteErr;
    invokeBtn.setAttribute('aria-disabled', canSend ? 'false' : 'true');
    invokeBtnLabel.textContent = sending ? 'Sending to Dude...' : 'Rewrite with Dude';

    if (!loadedFile) {
      invokeHint.textContent = 'Drop a plain UTF-8 file (.md, .markdown, .txt) or choose a local sample draft first.';
      invokeHint.hidden = false;
    } else if (noteErr) {
      invokeHint.textContent = noteErr;
      invokeHint.hidden = false;
    } else {
      invokeHint.textContent = '';
      invokeHint.hidden = true;
    }

    renderOutputWorkspace();
  }

  /** @param {FileList | File[] | null} files */
  async function handleIncomingFiles(files) {
    if (!files || files.length === 0) return;
    if (files.length > 1) {
      renderNotice(fileErrorEl, 'err', 'Too many files', 'Drop one plain UTF-8 file (.md, .markdown, or .txt) at a time.');
      return;
    }
    const raw = files[0];
    if (raw.size > MAX_FILE_BYTES) {
      renderNotice(
        fileErrorEl,
        'err',
        'File rejected',
        `"${raw.name}" is ${formatBytes(raw.size)}, which exceeds the 256 KiB plain-text file limit.`,
      );
      return;
    }
    const buf = new Uint8Array(await raw.arrayBuffer());
    const checked = validateTextBytes(raw.name, buf);
    if (!checked.ok) {
      renderNotice(fileErrorEl, 'err', 'File rejected', checked.error);
      return;
    }
    hideNotice(fileErrorEl);
    hideNotice(outputStatus);
    loadedFile = checked.file;
    updateControls();
  }

  chooseFileBtn.addEventListener('click', () => {
    fileInput.value = '';
    fileInput.click();
  });

  fileInput.addEventListener('change', () => {
    void handleIncomingFiles(fileInput.files);
  });

  dropzone.addEventListener('dragover', (event) => {
    event.preventDefault();
    dropzone.classList.add('is-over');
  });

  dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('is-over');
  });

  dropzone.addEventListener('drop', (event) => {
    event.preventDefault();
    dropzone.classList.remove('is-over');
    void handleIncomingFiles(event.dataTransfer?.files ?? null);
  });

  for (const btn of document.querySelectorAll('.btn-sample')) {
    btn.addEventListener('click', () => {
      const sampleId = btn.getAttribute('data-sample');
      const sample = sampleId && Object.hasOwn(LOCAL_SAMPLES, sampleId)
        ? LOCAL_SAMPLES[/** @type {keyof typeof LOCAL_SAMPLES} */ (sampleId)]
        : null;
      if (!sample) return;
      hideNotice(fileErrorEl);
      hideNotice(outputStatus);
      loadedFile = {
        name: sample.name,
        mimeType: sample.mimeType,
        content: sample.content,
        bytes: utf8ByteLength(sample.content),
      };
      updateControls();
    });
  }

  removeFileBtn.addEventListener('click', () => {
    loadedFile = null;
    hideNotice(fileErrorEl);
    hideNotice(outputStatus);
    updateControls();
  });

  focusNote.addEventListener('input', () => {
    updateControls();
  });

  for (const radio of document.querySelectorAll('input[name="pass-mode"]')) {
    radio.addEventListener('change', (event) => {
      const val = /** @type {HTMLInputElement} */ (event.target).value;
      if (val === 'full' || val === 'plain' || val === 'tropes') {
        selectedMode = val;
        renderOutputWorkspace();
      }
    });
  }

  revisedInput.addEventListener('input', () => {
    hideNotice(outputStatus);
    renderOutputWorkspace();
  });

  clearRevisedBtn.addEventListener('click', () => {
    revisedInput.value = '';
    hideNotice(outputStatus);
    renderOutputWorkspace();
  });

  invokeBtn.addEventListener('click', async () => {
    const noteErr = currentNoteError();
    if (!loadedFile || sending || noteErr) return;
    if (!client.isReady()) {
      renderNotice(handoffStatus, 'warn', 'Host bridge not ready', explainError('not_initialized', ''));
      return;
    }

    const modeInfo = MODE_META[selectedMode];
    const note = focusNote.value;
    /** @type {Record<string, unknown>} */
    const payload = {
      mode: selectedMode,
      ...(modeInfo.route ? { route: modeInfo.route } : {}),
      ...(note.length > 0 ? { input: note } : {}),
      files: [{
        name: loadedFile.name,
        mimeType: loadedFile.mimeType,
        content: loadedFile.content,
      }],
    };

    sending = true;
    updateControls();
    try {
      const result = await client.invoke(payload);
      if (typeof result?.data?.revised === 'string' && result.data.revised.length > 0) {
        revisedInput.value = result.data.revised;
      }

      if (result?.status === 'sent') {
        hasSentReceipt = true;
        renderNotice(
          handoffStatus,
          'ok',
          'Sent to Dude',
          'Delivered to Dude in chat. Delivery is not completion (applied: false). Copy Dude\'s revised prose from chat into the Revised text panel below to compare, copy, or download.',
          [
            ['Receipt', result.receiptId || 'none'],
            ['Status', 'sent'],
            ['Applied', String(result.applied === true)],
            ['Mode', modeInfo.label],
            ['Routes', modeInfo.routeNames.join(', ')],
          ],
        );
      } else if (result?.status === 'blocked_by_pending') {
        renderNotice(
          handoffStatus,
          'warn',
          'Waiting on a pending Inbox request',
          result.message || 'Resolve the pending Dude Inbox request before sending a new rewrite. Your loaded draft is preserved.',
        );
      } else if (result?.status === 'busy') {
        renderNotice(
          handoffStatus,
          'warn',
          'Dude session is busy',
          result.message || 'Wait for the active Dude turn to finish, then try again. Your loaded draft is preserved.',
        );
      } else if (result?.status === 'unavailable') {
        renderNotice(
          handoffStatus,
          'warn',
          'No live Dude session',
          result.message || 'Start or reconnect a Dude chat session to run Prose Polisher. Your loaded draft is preserved.',
        );
      } else if (result?.status === 'uncertain') {
        renderNotice(
          handoffStatus,
          'warn',
          'Delivery could not be confirmed',
          result.message || 'The request outcome is uncertain and was not resent automatically. Check Dude chat before retrying; your loaded draft is preserved.',
        );
      } else {
        renderNotice(
          handoffStatus,
          'ok',
          'Response received',
          result?.message || `Host returned status "${String(result?.status || 'ok')}".`,
        );
      }
    } catch (error) {
      const code = error instanceof PackAppBridgeError ? error.code : 'invoke_failed';
      const msg = error instanceof Error ? error.message : String(error);
      renderNotice(handoffStatus, 'err', 'Request refused', explainError(code, msg));
    } finally {
      sending = false;
      updateControls();
    }
  });

  copyBtn.addEventListener('click', () => {
    const content = revisedInput.value;
    if (!content.trim()) return;
    if (!client.isReady()) {
      renderNotice(outputStatus, 'warn', 'Host bridge not ready', explainError('not_initialized', ''));
      return;
    }
    const mimeType = loadedFile?.mimeType || 'text/markdown';
    const requestId = `out-${++outputSeq}`;
    pendingOutputs.set(requestId, 'copy');
    try {
      client.output({ intent: 'copy', content, mimeType }, { requestId });
    } catch (error) {
      pendingOutputs.delete(requestId);
      const code = error instanceof PackAppBridgeError ? error.code : 'copy_failed';
      renderNotice(outputStatus, 'err', 'Copy refused', explainError(code, error instanceof Error ? error.message : String(error)));
    }
  });

  downloadBtn.addEventListener('click', () => {
    const content = revisedInput.value;
    if (!content.trim()) return;
    if (!client.isReady()) {
      renderNotice(outputStatus, 'warn', 'Host bridge not ready', explainError('not_initialized', ''));
      return;
    }
    const mimeType = loadedFile?.mimeType || 'text/markdown';
    const filename = derivePolishedFilename(loadedFile ? loadedFile.name : 'draft.md');
    const requestId = `out-${++outputSeq}`;
    pendingOutputs.set(requestId, 'download');
    try {
      client.output({ intent: 'download', content, filename, mimeType }, { requestId });
    } catch (error) {
      pendingOutputs.delete(requestId);
      const code = error instanceof PackAppBridgeError ? error.code : 'download_failed';
      renderNotice(outputStatus, 'err', 'Download refused', explainError(code, error instanceof Error ? error.message : String(error)));
    }
  });

  updateControls();
}

if (typeof document !== 'undefined') {
  initProsePolisher();
}
