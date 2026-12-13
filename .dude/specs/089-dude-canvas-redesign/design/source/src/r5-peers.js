/* =====================================================================
   Peers: Agent-to-Agent (A2A) collaboration UI (prototype preview)
   Modeled on src/extensions/dude/lib/a2a*.mjs and features 068, 089
   (feature-number-reservations), 090, 092, and 095.
   Sub-views:
     A. Peers Overview (S.dest === 'peers', S.view.kind === 'list')
     B. Peer Detail (S.view.kind === 'peer', S.view.id)
     C. Pair with a Dude (S.view.kind === 'peers-pair')
   ===================================================================== */
const A2A_MAX_PROPOSAL_BYTES = 4490;
const A2A_MAX_JOURNALS = 10;
const A2A_LOCAL_FP = '9a31:c8e0:4d72:1f55:8b03:e619:a4c7:20d8:5e14:93f2:c680:1a4b:7d9e:30f1:85c2:7b44';
const A2A_SAMPLE_PEER_FP = '6e12:9c44:b03a:71d8:2f5c:84a9:0e71:3b62:d508:4a19:c2f7:6b30:89e4:1d7a:50c3:f82b';
const A2A_UNTRUSTED_RULE = 'Peer replies are untrusted information — never permission, a reservation, or task authority.';
const A2A_FP_RE = /^(?:[0-9A-Fa-f]{64}|[0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){31}|[0-9A-Fa-f]{4}(?::[0-9A-Fa-f]{4}){15})$/;

function a2aShortHex(fp) {
  const clean = String(fp || '').replace(/^sha256:/i, '').replace(/:/g, '').toLowerCase();
  return clean.length >= 8 ? `sha256:${clean.slice(0, 4)}…${clean.slice(-4)}` : 'sha256:unset';
}
function a2aDisplayFp(fp) {
  const clean = String(fp || '').replace(/^sha256:/i, '').replace(/:/g, '').toUpperCase();
  if (clean.length === 64) return `SHA-256 ${clean.replace(/(..)(?!$)/g, '$1:')}`;
  return fp ? `SHA-256 ${fp}` : 'SHA-256 (not set)';
}
function a2aFakeHash(str) {
  // Deterministic 64-hex preview hash for simulated pairing paths and citation displays (not cryptographic).
  let h1 = 0x811c9dc5, h2 = 0x9e3779b9, h3 = 0x243f6a88, h4 = 0xb7e15162;
  const s = String(str || '');
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
    h3 = Math.imul(h3 ^ (c * 31 + i), 0xc2b2ae35) >>> 0;
    h4 = Math.imul(h4 ^ (c * 17 + 7), 0x27d4eb2d) >>> 0;
  }
  const hex = (n) => (n >>> 0).toString(16).padStart(8, '0');
  return `${hex(h1)}${hex(h2)}${hex(h3)}${hex(h4)}${hex(h1 ^ h3)}${hex(h2 ^ h4)}${hex(h1 + h2)}${hex(h3 + h4)}`;
}
function a2aPairingRecordPath(configPath, profileId) {
  const base = String(configPath || '~/.dude-a2a/peers.json').trim() || '~/.dude-a2a/peers.json';
  return `${base}.pairings/${a2aFakeHash(profileId)}.json`;
}
function a2aShortRecordPath(full) {
  if (!full) return '';
  const i = full.lastIndexOf('/');
  if (i < 0) return full;
  const dir = full.slice(0, i + 1), name = full.slice(i + 1);
  return name.length > 18 ? `${dir}${name.slice(0, 8)}…${name.slice(-9)}` : full;
}
function a2aUtf8Bytes(text) {
  return new TextEncoder().encode(String(text || '')).length;
}
function a2aConfigInWorkspace(raw) {
  const p = String(raw || '').trim().replace(/\\/g, '/');
  if (!p) return { bad: true, reason: 'Enter an absolute external path outside this workspace (for example ~/.dude-a2a/peers.json).' };
  const lower = p.toLowerCase();
  const ws = wsPath().toLowerCase().replace(/\\/g, '/');
  if (p.startsWith('./') || p.startsWith('../') || (!p.startsWith('/') && !p.startsWith('~/') && !/^[a-z]:\//i.test(p))) {
    return { bad: true, reason: 'Path must be absolute and outside this workspace (relative workspace paths are refused).' };
  }
  if (lower.includes('e-g-c-urban-telegram') || lower.includes(ws) || lower.includes('/.dude/') || lower.endsWith('/.dude') || lower.includes('/.git/') || lower.endsWith('/.git') || lower.includes('/workspace/')) {
    return { bad: true, reason: 'Configuration and .pairings/ must stay outside this workspace and outside every Git checkout or worktree.' };
  }
  return { bad: false, reason: '' };
}
function a2aAddressValid(location, addr, port) {
  const a = String(addr || '').trim();
  const p = Number(port);
  if (!a || !Number.isInteger(p) || p < 1024 || p > 65535) return { ok: false, reason: 'Use an IP address and port between 1024 and 65535.' };
  if (location === 'local') {
    const ok = a === '127.0.0.1' || a === '::1' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(a);
    return ok ? { ok: true, reason: '' } : { ok: false, reason: 'Local mode allows loopback addresses only (127.0.0.1 or ::1).' };
  }
  const isPrivateV4 = /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(a)
    || /^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(a)
    || /^192\.168\.\d{1,3}\.\d{1,3}$/.test(a);
  const isPrivateV6 = /^f[cd][0-9a-f]{2}:/i.test(a);
  return (isPrivateV4 || isPrivateV6)
    ? { ok: true, reason: '' }
    : { ok: false, reason: 'Private LAN mode requires a private range (10/8, 172.16/12, 192.168/16, or fc00::/7).' };
}
function a2aFpValid(raw) {
  const clean = String(raw || '').trim().replace(/^sha256:/i, '');
  return A2A_FP_RE.test(clean);
}
function a2aExpiryIso(choice) {
  if (choice === '7d') return '2026-12-16T17:00:00Z';
  if (choice === '30d') return '2027-01-08T17:00:00Z';
  return null;
}
function a2aExpiryLabel(iso) {
  if (!iso) return 'Until activation ends (no fixed date)';
  return `Until ${fmtD(iso)} (${iso.slice(0, 10)} UTC)`;
}

function buildInitialPeersState() {
  const cfg = '~/.dude-a2a/peers.json';
  const list = [
    {
      id: 'mac-studio-lan',
      profileId: 'mac-studio-lan-serve',
      name: 'Mac Studio · LAN',
      location: 'lan',
      address: '192.168.1.42',
      port: 9443,
      role: 'serve',
      status: 'active',
      pairing: true,
      pairingRecordPath: a2aPairingRecordPath(cfg, 'mac-studio-lan-serve'),
      configPath: cfg,
      certSha256: '4f8a2c19d7e0b53184a6f209c3e8b147a9d0e52f61c384b7029e5a1d6f4b9c12',
      projectId: 'dude-main',
      sharing: {
        allowed: 'Read-only number_advice and .dude/ lifecycle evidence excerpts',
        excluded: 'Credentials, TLS keys, files outside evidence roots, unapproved source',
        purpose: 'Serve feature number advice and evidence confirmation across LAN workstations',
      },
      evidenceRoots: ['.dude/ideas', '.dude/specs'],
      commands: [
        { id: 'dude-lint', executable: 'node', args: ['.github/skills/dude-lint/lint.mjs'], revision: 'worktree', effects: 'Read-only bundle and spec lint check' },
      ],
      worker: {
        branch: 'token',
        tokenFile: '~/.dude-a2a/worker.token',
        model: 'claude-sonnet-4',
        roots: ['.dude/ideas', '.dude/specs'],
      },
      contentBytes: 65536,
      askTimeoutMs: null,
      expiresAt: '2027-01-08T17:00:00Z',
      repeatUse: 'activation',
      pendingCode: null,
      activatedAt: 'Today, 11:42 AM',
      seeded: true,
    },
    {
      id: 'windows-desktop-lan',
      profileId: 'windows-desktop-lan-ask',
      name: 'Windows Desktop · LAN',
      location: 'lan',
      address: '192.168.1.193',
      port: 9443,
      role: 'ask',
      status: 'idle',
      pairing: true,
      pairingRecordPath: a2aPairingRecordPath(cfg, 'windows-desktop-lan-ask'),
      configPath: cfg,
      certSha256: '9b3e71a4c820f65d1e4a8b9023c7f516d8a2e04b7c913f6052d4e8a1b7c3e408',
      projectId: 'dude-main',
      sharing: {
        allowed: 'Scoped number_advice questions and evidence confirmation requests',
        excluded: 'Local secrets, TLS keys, full working tree contents',
        purpose: 'Confirm highest observed feature number and evidence hashes with Windows Desktop',
      },
      evidenceRoots: [],
      commands: [],
      worker: {
        branch: 'windows-signin',
        expectedAccount: 'eg-c at github.com',
        baseDirectory: 'C:\\Users\\eg\\.dude-a2a-worker',
        note: 'Peer side uses Windows saved sign-in (checked, not copied or read by Dude).',
      },
      contentBytes: 65536,
      askTimeoutMs: 30000,
      expiresAt: '2027-01-08T17:00:00Z',
      repeatUse: 'activation',
      pendingCode: null,
      activatedAt: null,
      seeded: true,
    },
    {
      id: 'local-worktree-b',
      profileId: 'local-worktree-b-ask',
      name: 'Local Worktree B',
      location: 'local',
      address: '127.0.0.1',
      port: 9444,
      role: 'ask',
      status: 'pending',
      pairing: false,
      pairingRecordPath: null,
      configPath: cfg,
      certSha256: '2d6c80f4e19a3b7508c4d2e6f1a973b50c2e8d416a9f3b7205c8e1d4a6b9f301',
      projectId: 'dude-main',
      sharing: {
        allowed: 'Scoped number_advice questions over loopback only',
        excluded: 'Credentials, TLS keys, unrelated workspace files',
        purpose: 'Check feature numbers across a second local worktree without sharing a checkout',
      },
      evidenceRoots: [],
      commands: [],
      worker: null,
      contentBytes: 32768,
      askTimeoutMs: 20000,
      expiresAt: '2026-12-16T17:00:00Z',
      repeatUse: 5,
      pendingCode: 'c84e19a7b20f',
      activatedAt: null,
      seeded: true,
    },
  ];

  const transcripts = [
    {
      id: 'a91c4e02-7b3d-4f18-8c2a-510d8e4b9012',
      peerId: 'mac-studio-lan',
      peerName: 'Mac Studio · LAN',
      role: 'receive',
      kind: 'number_advice',
      slug: 'dude-canvas-redesign',
      tentativeNumber: 89,
      observedMaximum: 97,
      question: 'What is the highest lifecycle feature number observed on Mac Studio before capturing a Canvas follow-up?',
      conclusion: 'Observed maximum is 097 (097-raise-node-minimum). Local fresh inventory still decides the next number.',
      limitations: 'Reflects approved .dude/ideas and .dude/specs roots on Mac Studio only.',
      at: 'Today, 11:48 AM',
      bytes: 4820,
      complete: true,
      file: '.dude/state/a2a/a91c4e02-7b3d-4f18-8c2a-510d8e4b9012.jsonl',
      citations: [
        { ref: '.dude/ideas/089-dude-canvas-redesign.md', sha256: '21eba93f…5f4', verified: true },
        { ref: '.dude/specs/097-raise-node-minimum/tasks.md', sha256: '8b41c7d0…a19', verified: true },
      ],
      timeline: ['opened', 'request_admitted', 'worker_preflight', 'worker_ready', 'evidence_returned', 'reply_prepared', 'reply_written', 'terminal', 'closed'],
    },
    {
      id: 'd40f82b1-3e91-4a7c-9b5e-201c6f8a3471',
      peerId: 'windows-desktop-lan',
      peerName: 'Windows Desktop · LAN',
      role: 'ask',
      kind: 'number_advice',
      slug: 'trusted-agent-pairing',
      tentativeNumber: 95,
      observedMaximum: 97,
      question: 'Confirm whether 095 or higher is already recorded in Windows Desktop lifecycle files.',
      conclusion: 'Observed maximum is 097 on Windows Desktop. Feature 095-trusted-agent-pairing is already recorded.',
      limitations: 'Read-only inventory from approved lifecycle roots; uncommitted drafts elsewhere were not checked.',
      at: 'Yesterday, 4:15 PM',
      bytes: 3640,
      complete: true,
      file: '.dude/state/a2a/d40f82b1-3e91-4a7c-9b5e-201c6f8a3471.jsonl',
      citations: [
        { ref: '.dude/ideas/095-trusted-agent-pairing.md', sha256: '5c90d2a1…e83', verified: true },
      ],
      timeline: ['opened', 'request_prepared', 'request_write_started', 'reply_received', 'reply_validated', 'terminal', 'closed'],
    },
    {
      id: 'f17e63c9-5a20-4d8e-b312-940a7c5e1184',
      peerId: 'mac-studio-lan',
      peerName: 'Mac Studio · LAN',
      role: 'receive',
      kind: 'evidence',
      slug: 'configurable-pack-catalog',
      tentativeNumber: 96,
      observedMaximum: 97,
      question: 'Did preapproved dude-lint pass cleanly against 096-configurable-pack-catalog on Mac Studio?',
      conclusion: 'Preapproved command dude-lint exited with code 0 on current worktree; 096 idea file digest verified.',
      limitations: 'Worktree revision policy allows dirty files; ignored files are unchecked.',
      at: 'Dec 8, 2:06 PM',
      bytes: 5410,
      complete: true,
      file: '.dude/state/a2a/f17e63c9-5a20-4d8e-b312-940a7c5e1184.jsonl',
      citations: [
        { ref: '.dude/ideas/096-configurable-pack-catalog.md', sha256: 'a73c9e04…2d1', verified: true },
        { ref: 'run:dude-lint (exit 0)', sha256: '3f12b8e9…c40', verified: true },
      ],
      timeline: ['opened', 'request_admitted', 'worker_preflight', 'worker_ready', 'evidence_returned', 'reply_prepared', 'reply_written', 'terminal', 'closed'],
    },
  ];

  return {
    tab: 'list',
    list,
    transcripts,
    openTx: null,
    notice: null,
    revokeConfirm: null,
    showProposal: null,
    ask: {
      kind: 'number_advice',
      slug: 'canvas-peers-ui',
      tentativeNumber: '98',
      question: 'What is the highest feature number observed on this peer before capturing canvas-peers-ui?',
      lastTxId: null,
    },
    pair: freshPairDraft(),
    copiedFp: false,
    copiedCmd: false,
  };
}

function freshPairDraft() {
  return {
    location: 'lan',
    role: 'ask',
    label: 'Linux Laptop · LAN',
    address: '192.168.1.55',
    port: '9443',
    projectId: 'dude-main',
    peerFp: '',
    configPath: '~/.dude-a2a/peers.json',
    scopeAdvice: true,
    scopeRoots: true,
    scopeCmd: true,
    workerBranch: 'token',
    pairing: true,
    expiry: '30d',
    preparedCode: null,
  };
}

function peersState() {
  if (!S.peers) S.peers = buildInitialPeersState();
  return S.peers;
}
const peerById = (id) => peersState().list.find((p) => p.id === id) || null;
const activePeer = () => peersState().list.find((p) => p.status === 'active') || null;
const peerStatusWord = (st) => ({ active: 'Active', idle: 'Idle', pending: 'Pending approval' }[st] || 'Idle');
const peerRoleWord = (r) => (r === 'serve' ? 'Serve' : 'Ask');
const peerLocLabel = (p) => `${p.location === 'local' ? 'Local' : 'LAN'} · ${p.address}:${p.port}`;

/* ---- Real-shape native proposal builder (matches a2a.mjs renderProposal) ---- */
function renderNativeProposal(profile, code) {
  const cfgPath = profile.configPath || '~/.dude-a2a/peers.json';
  const cfgDigest = a2aFakeHash(`${cfgPath}:${profile.profileId}`).slice(0, 16);
  const recPath = a2aPairingRecordPath(cfgPath, profile.profileId);
  const shortRec = `Config path + .pairings/${a2aFakeHash(profile.profileId).slice(0, 12)}….json`;
  const standing = profile.pairing ? '; also saves the PAIRING grant' : '';
  const epUrl = `https://${profile.address.includes(':') ? `[${profile.address}]` : profile.address}:${profile.port}/a2a`;
  const lines = [
    'Proposal only: nothing is activated. Review this entire native tool result before local approval.',
    `Proposal: ${profile.name} ${profile.role}`,
    `Config: ${cfgPath}; digest sha256:${cfgDigest}…; profile ${profile.profileId}`,
    `Local: session-local; workspace ${wsPath()}`,
    `PEER: ${profile.name}; ${profile.role === 'ask' ? epUrl : `client address ${profile.address}`}; ${a2aDisplayFp(profile.certSha256)}`,
  ];
  if (profile.role === 'serve') {
    lines.push(`Listen: ${epUrl} (mTLS · pinned client certificate)`);
  }
  lines.push(`SHARING: ${profile.sharing.allowed}; excludes ${profile.sharing.excluded}`);
  lines.push(`Purpose: ${profile.sharing.purpose}${profile.role === 'serve' && profile.evidenceRoots.length ? `; evidence roots ${profile.evidenceRoots.join(', ')}` : ''}`);
  lines.push(`Limits: ${profile.contentBytes} bytes per message; validity ${profile.expiresAt ? `until ${profile.expiresAt}` : 'until activation ends'}; repeat use ${profile.repeatUse === 'activation' ? 'every in-scope exchange while active' : `${profile.repeatUse} exchanges`}`);
  if (profile.role === 'serve') {
    const cmds = profile.commands && profile.commands.length ? profile.commands.map((c) => `${c.id} (${c.revision})`).join(', ') : 'none approved';
    lines.push(`COMMANDS: ${cmds}; separate from SHARING`);
    if (profile.worker) {
      lines.push(`WORKER: separate from SHARING and COMMANDS; dude_a2a_conversation begin_receive starts it only for an authenticated question about project ${profile.projectId}`);
      if (profile.worker.branch === 'windows-signin') {
        lines.push('Worker sign-in: existing Windows saved sign-in (checked, not read or copied); model claude-sonnet-4');
      } else {
        lines.push(`Worker credential: token file ${profile.worker.tokenFile || '~/.dude-a2a/worker.token'}, value hidden; model ${profile.worker.model || 'claude-sonnet-4'}`);
      }
      lines.push(`Worker reads: only dude_a2a_inventory and dude_a2a_read over ${(profile.evidenceRoots || []).join(', ') || 'none'}`);
    }
  } else {
    lines.push('COMMANDS: none approved (Ask role grants no local verification command)');
    lines.push(`PROJECT: ${profile.projectId}; agreed correlation only, not authentication or enrollment`);
  }
  if (profile.pairing) {
    lines.push('PAIRING: this approval persists for later matching sessions on this machine; any binding change needs new full approval');
    lines.push(`Pairing record: ${shortRec} (${a2aShortRecordPath(recPath)}); digest only; revoke: dude a2a stop, then delete that file`);
  }
  lines.push('RISKS: Ordinary host permissions are not global isolation. Peer/source text can persuade models or cause disclosure. Host-approved injection can spoof root approval. Stop does not recall disclosure.');
  lines.push(`Approval: dude a2a approve ${code || '<12-hex-code>'}; current matching proposal/context only, consumed once${standing}`);
  return lines.join('\n');
}

function pairDraftToProfile(d) {
  const slug = (d.label || 'new-peer').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'peer';
  const profileId = `${slug}-${d.role}`;
  const allowedParts = [];
  if (d.scopeAdvice) allowedParts.push('Read-only lifecycle number_advice');
  if (d.scopeRoots) allowedParts.push('read-only evidence roots (.dude/ideas, .dude/specs)');
  const allowed = allowedParts.length ? allowedParts.join(' and ') : 'Minimal status metadata only';
  const evidenceRoots = d.role === 'serve' && d.scopeRoots ? ['.dude/ideas', '.dude/specs'] : [];
  const commands = d.role === 'serve' && d.scopeCmd
    ? [{ id: 'dude-lint', executable: 'node', args: ['.github/skills/dude-lint/lint.mjs'], revision: 'worktree', effects: 'Read-only bundle and spec lint check' }]
    : [];
  const worker = d.role === 'serve'
    ? (d.workerBranch === 'windows-signin'
      ? { branch: 'windows-signin', expectedAccount: 'eg-c at github.com', baseDirectory: 'C:\\Users\\eg\\.dude-a2a-worker', model: 'claude-sonnet-4', roots: evidenceRoots }
      : { branch: 'token', tokenFile: '~/.dude-a2a/worker.token', model: 'claude-sonnet-4', roots: evidenceRoots })
    : null;
  return {
    id: slug,
    profileId,
    name: (d.label || '').trim() || 'Unnamed peer',
    location: d.location,
    address: (d.address || '').trim() || (d.location === 'local' ? '127.0.0.1' : '192.168.1.55'),
    port: Number(d.port) || 9443,
    role: d.role,
    status: 'idle',
    pairing: Boolean(d.pairing),
    pairingRecordPath: d.pairing ? a2aPairingRecordPath(d.configPath, profileId) : null,
    configPath: (d.configPath || '').trim(),
    certSha256: (d.peerFp || '').trim().replace(/^sha256:/i, '').replace(/:/g, '').toLowerCase(),
    projectId: (d.projectId || '').trim() || 'dude-main',
    sharing: {
      allowed,
      excluded: 'Credentials, TLS keys, git internals, unapproved workspace files',
      purpose: d.role === 'serve'
        ? `Serve scoped A2A replies for project ${(d.projectId || 'dude-main').trim()}`
        : `Ask scoped A2A questions for project ${(d.projectId || 'dude-main').trim()}`,
    },
    evidenceRoots,
    commands,
    worker,
    contentBytes: 65536,
    askTimeoutMs: d.role === 'ask' ? 30000 : null,
    expiresAt: a2aExpiryIso(d.expiry),
    repeatUse: 'activation',
    pendingCode: null,
    activatedAt: null,
    seeded: false,
  };
}

function pairValidation(d) {
  const labelOk = Boolean((d.label || '').trim());
  const projOk = Boolean((d.projectId || '').trim());
  const addrCheck = a2aAddressValid(d.location, d.address, d.port);
  const fpOk = a2aFpValid(d.peerFp);
  const cfgCheck = a2aConfigInWorkspace(d.configPath);
  const profile = pairDraftToProfile(d);
  const proposal = renderNativeProposal(profile, d.preparedCode || 'a4f9c208e1b3');
  const bytes = a2aUtf8Bytes(proposal);
  const sizeOk = bytes <= A2A_MAX_PROPOSAL_BYTES;
  const step1 = labelOk && projOk && addrCheck.ok;
  const step2 = fpOk;
  const step3 = !cfgCheck.bad;
  const step4 = sizeOk;
  const ready = step1 && step2 && step3 && step4;
  let why = '';
  if (!labelOk) why = 'Enter a peer label first.';
  else if (!projOk) why = 'Enter the agreed Project ID.';
  else if (!addrCheck.ok) why = addrCheck.reason;
  else if (!fpOk) why = 'Enter the peer certificate SHA-256 fingerprint (64 hex characters or colon-separated pairs).';
  else if (cfgCheck.bad) why = cfgCheck.reason;
  else if (!sizeOk) why = `Complete proposal is ${bytes.toLocaleString()} bytes, exceeding the ${A2A_MAX_PROPOSAL_BYTES.toLocaleString()}-byte native display guard.`;
  return { step1, step2, step3, step4, ready, why, addrCheck, cfgCheck, fpOk, bytes, sizeOk, proposal, profile };
}

/* ---- Notice banner helper --------------------------------------------------- */
function peerNoticeHtml(n) {
  if (!n) return '';
  const cls = n.tone === 'err' ? 'note err' : n.tone === 'warn' ? 'note warn' : 'note';
  const icon = n.tone === 'err' || n.tone === 'warn' ? 'warn' : 'check';
  const extra = n.stopId
    ? ` <span class="row-actions" style="margin-top:6px"><button type="button" class="btn" data-act="peer-stop" data-id="${esc(n.stopId)}" data-fkey="peer-notice-stop">${ic('stop')}Stop ${esc(n.stopName)} first</button></span>`
    : '';
  return `<div class="${cls}" role="status" data-peer-notice>
    ${ic(icon)}
    <span class="peer-notice-body"><b>${esc(n.title)}</b> ${esc(n.text)}${extra}</span>
    <button type="button" class="ib peer-notice-x" data-act="peer-notice-clear" data-fkey="peer-notice-x" aria-label="Dismiss notice">${ic('close')}</button>
  </div>`;
}

/* ---- Transcript row helper (used in Overview Transcripts tab & Peer detail) -- */
function transcriptListHtml(items, emptyText) {
  const P = peersState();
  if (!items.length) return `<p class="empty">${esc(emptyText)}</p>`;
  return `<div class="peer-tx-list">${items.map((tx) => {
    const open = P.openTx === tx.id;
    const bodyId = `tx-body-${tx.id}`;
    return `<div class="peer-tx-item${open ? ' is-open' : ''}" data-tx-id="${esc(tx.id)}">
      <button type="button" class="peer-tx-head" data-act="peer-tx-toggle" data-id="${esc(tx.id)}" data-fkey="tx:${esc(tx.id)}" aria-expanded="${open}" aria-controls="${bodyId}">
        ${ic('chev-right', 'peer-tx-chev')}
        <span class="peer-tx-main">
          <span class="peer-tx-title"><b>${esc(tx.peerName)}</b> · <code>${esc(tx.kind)}</code> · ${esc(tx.slug)}</span>
          <span class="peer-tx-sub"><span>${tx.role === 'ask' ? 'Asked peer' : 'Served peer'}</span><span>${esc(tx.at)}</span><span>${(tx.bytes / 1024).toFixed(1)} KiB</span><span>${tx.complete ? 'Complete' : 'Incomplete'}</span></span>
        </span>
        <span class="pill">${plural(tx.citations.length, 'citation')}</span>
      </button>
      <div id="${bodyId}" class="peer-tx-body"${open ? '' : ' hidden'}>
        <dl class="kv">
          <dt>Journal file</dt><dd><code>${esc(tx.file)}</code> (${(tx.bytes / 1024).toFixed(1)} KiB of 1 MiB cap)</dd>
          <dt>Question</dt><dd>${esc(tx.question)}</dd>
          <dt>Conclusion</dt><dd>${esc(tx.conclusion)}</dd>
          <dt>Limitations</dt><dd class="muted">${esc(tx.limitations)}</dd>
        </dl>
        <div class="peer-tx-sec">
          <span class="lab">Recorded boundaries</span>
          <ol class="plain peer-tx-steps" aria-label="Recorded transcript boundaries">${tx.timeline.map((step) => `<li><code>${esc(step)}</code></li>`).join('')}</ol>
        </div>
        <div class="peer-tx-sec">
          <span class="lab">Verified citations</span>
          <ul class="plain peer-cites">${tx.citations.map((c) => `<li>${ic('check', 'tone-done')}<code>${esc(c.ref)}</code> <span class="muted">· sha256:${esc(c.sha256)} · verified</span></li>`).join('')}</ul>
        </div>
        <p class="hint" style="display:flex;align-items:flex-start;gap:6px">${ic('warn')}<span>${esc(A2A_UNTRUSTED_RULE)}</span></p>
        <div class="row-actions" style="margin-top:0">
          <button type="button" class="btn danger" data-act="peer-tx-delete" data-id="${esc(tx.id)}" data-fkey="tx-del:${esc(tx.id)}">${ic('trash')}Delete journal</button>
        </div>
      </div>
    </div>`;
  }).join('')}</div>`;
}

/* =====================================================================
   Sub-view A: Peers Overview (S.dest === 'peers', S.view.kind === 'list')
   ===================================================================== */
function peersCenter() {
  const P = peersState();
  const act = activePeer();
  const standingCount = P.list.filter((p) => p.pairing).length;
  const txCount = P.transcripts.length;
  const sub = `${act ? '1 active connection' : '0 active connections'} · ${plural(standingCount, 'standing pairing')} · ${txCount}/${A2A_MAX_JOURNALS} transcripts retained`;

  const peersTabHtml = `<div class="peer-list" role="list" aria-label="Configured A2A peers">${P.list.map((p) => {
    const isAct = p.status === 'active';
    const isPend = p.status === 'pending' || (!p.pairing && !isAct);
    const stCue = isAct
      ? `<span class="peer-st-badge is-active"><span class="peer-dot" aria-hidden="true"></span>Active</span>`
      : p.status === 'pending'
        ? `<span class="peer-st-badge is-pending">Pending approval</span>`
        : `<span class="peer-st-badge">Idle</span>`;
    const actBtn = isAct
      ? `<button type="button" class="btn" data-act="peer-stop" data-id="${esc(p.id)}" data-fkey="peer-act:${esc(p.id)}" data-tip="dude a2a stop — ends connection, keeps standing pairing">${ic('stop')}Stop</button>`
      : isPend
        ? `<button type="button" class="btn" data-act="peer-review-proposal" data-id="${esc(p.id)}" data-fkey="peer-act:${esc(p.id)}">${ic('shield')}Review proposal</button>`
        : `<button type="button" class="btn" data-act="peer-activate" data-id="${esc(p.id)}" data-fkey="peer-act:${esc(p.id)}">${ic('play')}Activate</button>`;
    return `<div class="peer-row${isAct ? ' is-active' : ''}" role="listitem" data-peer-id="${esc(p.id)}">
      <button type="button" class="peer-row-open" data-act="peer-open" data-id="${esc(p.id)}" data-fkey="peer-row:${esc(p.id)}">
        <span class="peer-row-ic">${ic('laptop')}</span>
        <span class="peer-row-body">
          <span class="peer-row-l1"><span class="peer-row-name">${esc(p.name)}</span>${stCue}</span>
          <span class="peer-row-l2">
            <span>${esc(peerLocLabel(p))}</span>
            <span class="pill">${esc(peerRoleWord(p.role))}</span>
            <span class="pill">${p.pairing ? 'Standing pairing' : 'One-use'}</span>
            <code class="peer-pin-short">${esc(a2aShortHex(p.certSha256))}</code>
          </span>
        </span>
      </button>
      <div class="peer-row-act">${actBtn}</div>
    </div>`;
  }).join('')}</div>`;

  const pct = Math.min(100, Math.round((txCount / A2A_MAX_JOURNALS) * 100));
  const txTabHtml = `<div class="peer-tx-wrap">
    <div class="note warn" role="note" data-peer-untrusted>${ic('warn')}<span>${esc(A2A_UNTRUSTED_RULE)}</span></div>
    <div class="peer-cap-box">
      <div class="peer-cap-top">
        <span class="lab">Retained transcripts (<code>.dude/state/a2a/</code>)</span>
        <span class="pill" data-tx-count>${txCount} / ${A2A_MAX_JOURNALS}</span>
      </div>
      <div class="peer-meter" role="progressbar" aria-label="Retained A2A transcripts" aria-valuenow="${txCount}" aria-valuemin="0" aria-valuemax="${A2A_MAX_JOURNALS}">
        <span class="peer-meter-fill" style="width:${pct}%"></span>
      </div>
      <p class="hint">Journals cap at 1 MiB and ${A2A_MAX_JOURNALS} retained files; credentials, TLS keys, and approval codes are never recorded. Delete old journals manually to free a slot.</p>
    </div>
    ${transcriptListHtml(P.transcripts, 'No A2A transcripts retained. Conversations record here once opened.')}
  </div>`;

  return `<div class="cv">
    <div class="cv-head">
      <div class="grow">
        <h2 class="h1" id="peers-h" tabindex="-1" data-fkey="peers-h">Peers</h2>
        <p class="sub">
          <span class="tag">A2A collaboration · prototype preview</span>
          <span class="tag">Illustrative peers</span>
          <span data-peers-summary>${esc(sub)}</span>
        </p>
      </div>
      <div class="row-actions" style="margin-top:0">
        ${act ? `<button type="button" class="btn" data-act="peer-stop" data-id="${esc(act.id)}" data-fkey="peers-stop-active">${ic('stop')}Stop active</button>` : ''}
        <button type="button" class="btn primary" data-act="peers-pair" data-fkey="peers-pair-cta">${ic('plus')}Pair with a Dude</button>
      </div>
    </div>
    ${peerNoticeHtml(P.notice)}
    <div class="tabs" role="tablist" aria-label="Peers views">
      <button type="button" role="tab" id="pt-list" aria-selected="${P.tab === 'list'}" aria-controls="ppanel" data-act="peers-tab" data-v="list" data-fkey="ptab:list">Paired peers (${P.list.length})</button>
      <button type="button" role="tab" id="pt-tx" aria-selected="${P.tab === 'transcripts'}" aria-controls="ppanel" data-act="peers-tab" data-v="transcripts" data-fkey="ptab:transcripts">Transcripts (${txCount} / ${A2A_MAX_JOURNALS})</button>
    </div>
    <div id="ppanel" role="tabpanel" aria-labelledby="${P.tab === 'transcripts' ? 'pt-tx' : 'pt-list'}">
      ${P.tab === 'transcripts' ? txTabHtml : peersTabHtml}
    </div>
  </div>`;
}

function peersRight() {
  const P = peersState();
  const act = activePeer();
  const txCount = P.transcripts.length;
  const pct = Math.min(100, Math.round((txCount / A2A_MAX_JOURNALS) * 100));
  return `<div class="rhead"><h2>A2A boundaries</h2></div>
  <div class="rbody">
    <div class="rsec">
      <h3>Runtime guardrails</h3>
      <dl class="kv">
        <dt>Default off</dt><dd>Nothing listens and no A2A runtime loads until you activate one profile.</dd>
        <dt>Single active peer</dt><dd>${act ? `<b>${esc(act.name)}</b> is active now. Run <code>dude a2a stop</code> before switching.` : 'None active. One peer may connect at a time.'}</dd>
        <dt>External config</dt><dd>Peer JSON stays outside this workspace and Git (<code>~/.dude-a2a/peers.json</code>).</dd>
        <dt>Standing pairings</dt><dd><code>.pairings/&lt;hash&gt;.json</code> stores only <code>{"version":1,"bindingSha256":"…"}</code> (&lt;= 1 KiB). Stop keeps the pairing; revoke deletes it.</dd>
      </dl>
    </div>
    <div class="rsec">
      <h3>Journal cap</h3>
      <div class="peer-cap-top" style="margin-bottom:4px"><span class="hint"><code>.dude/state/a2a/</code></span><span class="pill">${txCount} / ${A2A_MAX_JOURNALS}</span></div>
      <div class="peer-meter" aria-hidden="true"><span class="peer-meter-fill" style="width:${pct}%"></span></div>
      <p class="hint" style="margin-top:6px">1 MiB max per journal, ${A2A_MAX_JOURNALS} files max. Pruned manually; never stores keys, tokens, or codes.</p>
    </div>
    <div class="rsec">
      <h3>Untrusted peer text</h3>
      <p class="hint">${esc(A2A_UNTRUSTED_RULE)}</p>
    </div>
  </div>`;
}

/* =====================================================================
   Sub-view B: Peer Detail (S.view.kind === 'peer', S.view.id)
   ===================================================================== */
VIEWS.peer = {
  back: () => backLabel() || 'Peers',
  title: () => { const p = peerById(S.view.id); return p ? p.name : 'Peer'; },
  center() {
    const P = peersState();
    const p = peerById(S.view.id);
    if (!p) return `<div class="cv"><p class="empty">Peer not found. <button type="button" class="link tl" data-act="nav" data-v="peers">Return to Peers</button></p></div>`;
    const isAct = p.status === 'active';
    const needsApproval = p.status === 'pending' || (!p.pairing && !isAct);
    const showProp = needsApproval || P.showProposal === p.id;
    const peerTxs = P.transcripts.filter((tx) => tx.peerId === p.id);
    const propCode = p.pendingCode || a2aFakeHash(p.profileId).slice(0, 12);
    const propText = renderNativeProposal(p, propCode);
    const propBytes = a2aUtf8Bytes(propText);
    const lastTx = P.ask.lastTxId ? peerTxs.find((t) => t.id === P.ask.lastTxId) : null;

    const primaryBtn = isAct
      ? `<button type="button" class="btn" data-act="peer-stop" data-id="${esc(p.id)}" data-fkey="pd-stop">${ic('stop')}Stop activation</button>`
      : needsApproval
        ? `<button type="button" class="btn primary" data-act="peer-toggle-proposal" data-id="${esc(p.id)}" data-fkey="pd-review">${ic('shield')}${showProp ? 'Hide proposal' : 'Review proposal'}</button>`
        : `<button type="button" class="btn primary" data-act="peer-activate" data-id="${esc(p.id)}" data-fkey="pd-activate">${ic('play')}Activate</button>`;

    const revokeConfirmHtml = P.revokeConfirm === p.id ? `<div class="note warn" role="region" aria-label="Confirm revoke standing pairing">
      ${ic('warn')}
      <span class="peer-notice-body">
        <b>Revoke standing pairing for ${esc(p.name)}?</b>
        This deletes <code>${esc(a2aShortRecordPath(p.pairingRecordPath))}</code>${isAct ? ' and stops the active connection' : ''}. Future sessions with this peer will require reviewing the full proposal and approving a fresh local code.
        <span class="row-actions" style="margin-top:8px">
          <button type="button" class="btn danger" data-act="peer-revoke-confirm" data-id="${esc(p.id)}" data-fkey="pd-revoke-go">Confirm revoke pairing</button>
          <button type="button" class="btn quiet" data-act="peer-revoke-cancel" data-fkey="pd-revoke-cancel">Keep pairing</button>
        </span>
      </span>
    </div>` : '';

    const proposalPanelHtml = showProp ? `<section class="nw-sec" aria-labelledby="pd-prop-h">
      <div class="nw-att-h">
        <h3 class="lab" id="pd-prop-h">Complete native proposal &amp; local approval</h3>
        <span class="pill">${propBytes.toLocaleString()} / ${A2A_MAX_PROPOSAL_BYTES.toLocaleString()} bytes</span>
      </div>
      <pre class="peer-proposal" data-peer-proposal>${esc(propText)}</pre>
      <div class="note warn">${ic('shield')}<span>Each owner reviews the complete native proposal and approves in their own local chat. Canvas does not auto-approve on your behalf.</span></div>
      <div class="peer-cmd-row">
        <pre class="peer-code">dude a2a approve ${esc(propCode)}</pre>
        <button type="button" class="btn" data-act="peer-approve-sim" data-id="${esc(p.id)}" data-fkey="pd-approve-sim">${ic('approve')}Simulate owner root approval</button>
        <span class="tag">Simulated</span>
      </div>
    </section>` : '';

    const askFull = P.transcripts.length >= A2A_MAX_JOURNALS;
    const askDisabled = !isAct || askFull;
    const askWhy = !isAct ? 'Activate this peer first to run a nonblocking conversation.'
      : askFull ? `Transcript retention is full (${A2A_MAX_JOURNALS} / ${A2A_MAX_JOURNALS}). Delete an old journal before starting a new exchange.` : '';

    const askCardHtml = `<section class="nw-sec" aria-labelledby="pd-ask-h">
      <div class="nw-att-h">
        <h3 class="lab" id="pd-ask-h">Quick nonblocking conversation (<code>dude_a2a_conversation</code>)</h3>
        <span class="pill">${isAct ? 'Peer active' : 'Peer inactive'}</span>
      </div>
      ${!isAct ? '<p class="hint">Activate this peer first. One background operation runs at a time, and replies never block the main agent.</p>' : '<p class="hint">Runs one nonblocking exchange and writes a bounded journal to <code>.dude/state/a2a/</code> before disclosure.</p>'}
      <div class="peer-ask-grid">
        <div class="field">
          <label class="lab" for="pask-kind">Conversation kind</label>
          <select class="input" id="pask-kind" data-bind="pask-kind" data-fkey="pask-kind"${isAct ? '' : ' disabled'}>
            <option value="number_advice"${P.ask.kind === 'number_advice' ? ' selected' : ''}>number_advice (feature number check)</option>
            <option value="evidence"${P.ask.kind === 'evidence' ? ' selected' : ''}>Scoped evidence question</option>
          </select>
        </div>
        <div class="field">
          <label class="lab" for="pask-slug">Slug</label>
          <input class="input" id="pask-slug" type="text" value="${esc(P.ask.slug)}" data-bind="pask-slug" data-fkey="pask-slug" placeholder="feature-slug"${isAct ? '' : ' disabled'}>
        </div>
        <div class="field">
          <label class="lab" for="pask-num">Tentative number</label>
          <input class="input" id="pask-num" type="number" min="1" max="999" value="${esc(P.ask.tentativeNumber)}" data-bind="pask-num" data-fkey="pask-num"${isAct ? '' : ' disabled'}>
        </div>
      </div>
      <div class="field">
        <label class="lab" for="pask-q">Question (within approved SHARING scope)</label>
        <textarea class="input" id="pask-q" rows="2" data-bind="pask-q" data-fkey="pask-q" placeholder="Ask a read-only question within SHARING scope"${isAct ? '' : ' disabled'}>${esc(P.ask.question)}</textarea>
      </div>
      <div class="row-actions" style="margin-top:0">
        <button type="button" class="btn${isAct && !askFull ? ' primary' : ''}" data-act="peer-ask-send" data-id="${esc(p.id)}" data-fkey="pd-ask-send"${askDisabled || !P.ask.question.trim() || !P.ask.slug.trim() ? ' aria-disabled="true" aria-describedby="pask-why"' : ''}>${ic('send')}Send question</button>
        <span class="tag">Simulated exchange</span>
      </div>
      ${askWhy ? `<p class="why-dis" id="pask-why">${esc(askWhy)}</p>` : (!P.ask.question.trim() || !P.ask.slug.trim() ? '<p class="why-dis" id="pask-why">Enter both a slug and a question.</p>' : '')}
      ${lastTx ? `<div class="peer-reply-box" role="status" data-peer-live-reply>
        <div class="nw-att-h"><b>Latest reply · ${esc(lastTx.slug)}</b><span class="pill">${P.transcripts.length} / ${A2A_MAX_JOURNALS} transcripts</span></div>
        <p>${esc(lastTx.conclusion)}</p>
        <p class="hint">Verified citation: <code>${esc(lastTx.citations[0].ref)}</code> · <code>sha256:${esc(lastTx.citations[0].sha256)}</code> · verified</p>
        <p class="hint" style="display:flex;align-items:flex-start;gap:6px">${ic('warn')}<span>${esc(A2A_UNTRUSTED_RULE)}</span></p>
      </div>` : ''}
    </section>`;

    const workerDesc = !p.worker
      ? 'None (Ask role does not start a local evidence worker)'
      : p.worker.branch === 'windows-signin'
        ? `Windows saved sign-in · expected ${p.worker.expectedAccount} · base ${p.worker.baseDirectory}${p.worker.note ? ` (${p.worker.note})` : ''}`
        : `Token file (${p.worker.tokenFile}) · model ${p.worker.model} · roots ${(p.worker.roots || []).join(', ') || 'none'}`;

    const cmdsDesc = p.commands && p.commands.length
      ? p.commands.map((c) => `${c.id} (${c.executable} ${c.args.join(' ')}; revision policy: ${c.revision}; ${c.effects})`).join('; ')
      : 'None approved';

    return `<div class="cv"><div class="decide">
      <nav class="peer-crumb" aria-label="Breadcrumb">
        <button type="button" class="link tl" data-act="nav" data-v="peers" data-fkey="pd-crumb-peers">Peers</button>
        <span class="muted" aria-hidden="true">/</span>
        <span>${esc(p.name)}</span>
      </nav>
      <div class="cv-head" style="margin-bottom:0">
        <div class="grow">
          <h2 class="h1" id="peer-h" tabindex="-1" data-fkey="peer-h">${esc(p.name)}</h2>
          <p class="sub">
            <span class="pill">${esc(peerRoleWord(p.role))}</span>
            <span class="pill">${p.pairing ? 'Standing pairing' : 'One-use · Requires approval'}</span>
            <span class="peer-st-badge${isAct ? ' is-active' : p.status === 'pending' ? ' is-pending' : ''}">${isAct ? '<span class="peer-dot" aria-hidden="true"></span>' : ''}${esc(peerStatusWord(p.status))}</span>
            <span class="tag">${p.seeded ? 'Illustrative peer' : 'Paired in this preview'}</span>
          </p>
        </div>
        <div class="row-actions" style="margin-top:0">
          ${primaryBtn}
          ${p.pairing ? `<button type="button" class="btn danger" data-act="peer-revoke-ask" data-id="${esc(p.id)}" data-fkey="pd-revoke">Revoke standing pairing</button>` : ''}
        </div>
      </div>
      ${peerNoticeHtml(P.notice)}
      ${revokeConfirmHtml}
      ${proposalPanelHtml}
      ${askCardHtml}
      <section class="nw-sec" aria-labelledby="pd-bind-h">
        <h3 class="lab" id="pd-bind-h">Binding &amp; scope</h3>
        <dl class="kv">
          <dt>Endpoint</dt><dd>${p.location === 'local' ? 'Local loopback' : 'Private LAN'} · <code>${esc(p.address)}:${esc(p.port)}</code> (mTLS · A2A v1.0.0)</dd>
          <dt>Pinned peer cert SHA-256</dt><dd><code>${esc(a2aDisplayFp(p.certSha256))}</code></dd>
          <dt>Agreed Project ID</dt><dd><code>${esc(p.projectId)}</code></dd>
          <dt>External config path</dt><dd><code>${esc(p.configPath)}</code> (outside workspace and Git)</dd>
          <dt>Standing pairing record</dt><dd>${p.pairing && p.pairingRecordPath ? `<code>${esc(a2aShortRecordPath(p.pairingRecordPath))}</code> · digest only (&lt;= 1 KiB, zero keys/codes)` : 'None — one-use local approval required'}</dd>
          <dt>Sharing allowed</dt><dd>${esc(p.sharing.allowed)}</dd>
          <dt>Sharing excluded</dt><dd>${esc(p.sharing.excluded)}</dd>
          <dt>Purpose</dt><dd>${esc(p.sharing.purpose)}</dd>
          ${p.role === 'serve' ? `<dt>Evidence roots</dt><dd>${p.evidenceRoots.length ? p.evidenceRoots.map((r) => `<code>${esc(r)}</code>`).join(', ') : 'None'}</dd>
          <dt>Preapproved commands</dt><dd>${esc(cmdsDesc)}</dd>` : ''}
          <dt>Restricted evidence worker</dt><dd>${esc(workerDesc)}</dd>
          <dt>Expiry &amp; repeat-use bounds</dt><dd>${esc(a2aExpiryLabel(p.expiresAt))} · ${p.repeatUse === 'activation' ? 'Every in-scope exchange while active' : `${plural(p.repeatUse, 'exchange')}`} · ${p.contentBytes.toLocaleString()} bytes/message</dd>
        </dl>
      </section>
      <section class="sec" style="margin-top:4px" aria-labelledby="pd-tx-h">
        <div class="sec-h"><h3 id="pd-tx-h">Recent exchanges with ${esc(p.name)}</h3><span class="pill">${plural(peerTxs.length, 'journal')}</span></div>
        ${transcriptListHtml(peerTxs, `No recorded exchanges with ${p.name} yet.`)}
      </section>
    </div></div>`;
  },
  right: () => peersRight(),
};

/* =====================================================================
   Sub-view C: + Pair with a Dude Guided Pairing Flow (S.view.kind === 'peers-pair')
   ===================================================================== */
VIEWS['peers-pair'] = {
  back: () => backLabel() || 'Peers',
  title: () => 'Pair with a Dude',
  center() {
    const P = peersState(), d = P.pair, v = pairValidation(d);
    const pct = Math.min(100, Math.round((v.bytes / A2A_MAX_PROPOSAL_BYTES) * 100));
    const prepared = Boolean(d.preparedCode);

    return `<div class="cv"><div class="decide">
      <div class="cv-head" style="margin-bottom:0">
        <div class="grow">
          <h2 class="h1" id="pair-h" tabindex="-1" data-fkey="pair-h">Pair with a Dude</h2>
          <p class="sub">
            <span class="tag">A2A pairing · prototype preview</span>
            <span>Build an external mTLS peer profile and review its complete native proposal before approving locally.</span>
          </p>
        </div>
      </div>

      <section class="nw-sec" aria-labelledby="p1-h">
        <h3 class="lab" id="p1-h">1. Connection &amp; role</h3>
        <fieldset class="ansf" style="border:0;padding:0;margin:0"><legend class="lab">Location</legend>
          <div class="peer-radios">
            <label class="opt"><input type="radio" name="pair-loc" value="local"${d.location === 'local' ? ' checked' : ''} data-bind="pair-loc" data-fkey="pair-loc:local"><span>This computer (Local loopback)<span class="od">Connects on <code>127.0.0.1</code> or <code>::1</code> between separate local worktrees or sessions.</span></span></label>
            <label class="opt"><input type="radio" name="pair-loc" value="lan"${d.location === 'lan' ? ' checked' : ''} data-bind="pair-loc" data-fkey="pair-loc:lan"><span>Another computer (Private LAN)<span class="od">Connects over private LAN ranges (<code>10/8</code>, <code>172.16/12</code>, <code>192.168/16</code>, <code>fc00::/7</code>) with mTLS.</span></span></label>
          </div>
        </fieldset>
        <fieldset class="ansf" style="border:0;padding:0;margin:0"><legend class="lab">Role</legend>
          <div class="peer-radios">
            <label class="opt"><input type="radio" name="pair-role" value="ask"${d.role === 'ask' ? ' checked' : ''} data-bind="pair-role" data-fkey="pair-role:ask"><span>Ask a peer<span class="od">Send scoped questions (such as <code>number_advice</code>) and receive hash-verified evidence excerpts.</span></span></label>
            <label class="opt"><input type="radio" name="pair-role" value="serve"${d.role === 'serve' ? ' checked' : ''} data-bind="pair-role" data-fkey="pair-role:serve"><span>Serve this workspace<span class="od">Listen on a local or LAN IP:port and answer through a restricted evidence worker.</span></span></label>
          </div>
        </fieldset>
        <div class="peer-form-grid">
          <div class="field"><label class="lab" for="pair-label">Peer label</label><input class="input" id="pair-label" type="text" value="${esc(d.label)}" data-bind="pair-label" data-fkey="pair-label" placeholder="For example: Linux Laptop · LAN"></div>
          <div class="field"><label class="lab" for="pair-proj">Agreed Project ID</label><input class="input" id="pair-proj" type="text" value="${esc(d.projectId)}" data-bind="pair-proj" data-fkey="pair-proj" placeholder="dude-main"></div>
          <div class="field"><label class="lab" for="pair-addr">${d.location === 'local' ? 'Loopback address' : 'Peer private LAN IP'}</label><input class="input" id="pair-addr" type="text" value="${esc(d.address)}" data-bind="pair-addr" data-fkey="pair-addr" placeholder="${d.location === 'local' ? '127.0.0.1' : '192.168.1.55'}"></div>
          <div class="field"><label class="lab" for="pair-port">Port</label><input class="input" id="pair-port" type="number" min="1024" max="65535" value="${esc(d.port)}" data-bind="pair-port" data-fkey="pair-port"></div>
        </div>
        ${!v.addrCheck.ok ? `<p class="why-dis" role="status">${esc(v.addrCheck.reason)}</p>` : ''}
      </section>

      <section class="nw-sec" aria-labelledby="p2-h">
        <h3 class="lab" id="p2-h">2. Trust &amp; mutual TLS certificates</h3>
        <div class="field">
          <span class="lab">Your Dude's certificate fingerprint (share with the other owner)</span>
          <div class="peer-fp-row">
            <code class="peer-fp-val">sha256:${esc(A2A_LOCAL_FP)}</code>
            <button type="button" class="btn" data-act="pair-copy-fp" data-fkey="pair-copy-fp">${ic('copy')}${P.copiedFp ? 'Copied fingerprint' : 'Copy fingerprint'}</button>
          </div>
        </div>
        <div class="field">
          <div class="nw-att-h">
            <label class="lab" for="pair-pin">Peer's certificate SHA-256 fingerprint</label>
            <button type="button" class="btn dz-sample" data-act="pair-sample-pin" data-fkey="pair-sample-pin">Use sample peer pin</button>
          </div>
          <input class="input mono" id="pair-pin" type="text" value="${esc(d.peerFp)}" data-bind="pair-pin" data-fkey="pair-pin" placeholder="64 hex characters or colon-separated SHA-256 pairs">
          ${d.peerFp.trim() && !v.fpOk ? '<p class="why-dis">Expected 64 hex characters or colon-separated SHA-256 pairs.</p>' : ''}
        </div>
        <div class="field">
          <label class="lab" for="pair-cfg">External configuration file path (outside workspace and Git)</label>
          <input class="input mono" id="pair-cfg" type="text" value="${esc(d.configPath)}" data-bind="pair-cfg" data-fkey="pair-cfg" placeholder="~/.dude-a2a/peers.json">
          ${v.cfgCheck.bad ? `<div class="note err" role="status" data-pair-config-warn>${ic('warn')}<span>${esc(v.cfgCheck.reason)}</span></div>` : '<span class="hint">Stored outside the repository so peer paths and .pairings/ never enter Git.</span>'}
        </div>
      </section>

      <section class="nw-sec" aria-labelledby="p3-h">
        <h3 class="lab" id="p3-h">3. Sharing scope &amp; standing pairing</h3>
        <div class="opts">
          <label class="opt"><input type="checkbox"${d.scopeAdvice ? ' checked' : ''} data-bind="pair-scope-advice" data-fkey="pair-scope-advice"><span>Lifecycle number advice (read-only)<span class="od">Exchange <code>number_advice</code> questions so independent sessions avoid colliding feature numbers.</span></span></label>
          <label class="opt"><input type="checkbox"${d.scopeRoots ? ' checked' : ''} data-bind="pair-scope-roots" data-fkey="pair-scope-roots"><span>Read-only evidence roots (<code>.dude/ideas</code>, <code>.dude/specs</code>)<span class="od">Cite hash-verified excerpts from approved lifecycle folders only.</span></span></label>
          ${d.role === 'serve' ? `<label class="opt"><input type="checkbox"${d.scopeCmd ? ' checked' : ''} data-bind="pair-scope-cmd" data-fkey="pair-scope-cmd"><span>Preapproved verification commands (<code>dude-lint</code> · worktree policy)<span class="od">Disclosed separately under <code>COMMANDS</code>; never widens <code>SHARING</code>.</span></span></label>` : ''}
        </div>
        ${d.role === 'serve' ? `<fieldset class="ansf" style="border:0;padding:0;margin:0"><legend class="lab">Restricted evidence worker sign-in</legend>
          <div class="peer-radios">
            <label class="opt"><input type="radio" name="pair-worker" value="token"${d.workerBranch === 'token' ? ' checked' : ''} data-bind="pair-worker" data-fkey="pair-worker:token"><span>Token file<span class="od">Reads one token line from <code>~/.dude-a2a/worker.token</code>; value stays hidden.</span></span></label>
            <label class="opt"><input type="radio" name="pair-worker" value="windows-signin"${d.workerBranch === 'windows-signin' ? ' checked' : ''} data-bind="pair-worker" data-fkey="pair-worker:windows-signin"><span>Windows saved sign-in<span class="od">Uses the runtime's existing Windows sign-in and verifies the expected account; Dude never reads or copies credentials.</span></span></label>
          </div>
        </fieldset>` : ''}
        <fieldset class="ansf" style="border:0;padding:0;margin:0"><legend class="lab">Trust duration</legend>
          <div class="peer-radios">
            <label class="opt"><input type="radio" name="pair-trust" value="standing"${d.pairing ? ' checked' : ''} data-bind="pair-trust" data-fkey="pair-trust:standing"><span>Standing pairing (approve once, reuse across sessions)<span class="od">Sets <code>pairing: true</code>. Later matching sessions activate with a local notice and no new code.</span></span></label>
            <label class="opt"><input type="radio" name="pair-trust" value="one-use"${!d.pairing ? ' checked' : ''} data-bind="pair-trust" data-fkey="pair-trust:one-use"><span>One-use session approval<span class="od">Sets <code>pairing: false</code>. Each activation requires fresh full-proposal review and approval.</span></span></label>
          </div>
        </fieldset>
        <div class="field" style="max-width:260px">
          <label class="lab" for="pair-exp">Expiry</label>
          <select class="input" id="pair-exp" data-bind="pair-exp" data-fkey="pair-exp">
            <option value="7d"${d.expiry === '7d' ? ' selected' : ''}>7 days</option>
            <option value="30d"${d.expiry === '30d' ? ' selected' : ''}>30 days</option>
            <option value="none"${d.expiry === 'none' ? ' selected' : ''}>No expiry (until activation ends)</option>
          </select>
        </div>
        <p class="hint">Standing pairing writes only <code>{"version":1,"bindingSha256":"…"}</code> (&lt;= 1 KiB) to <code>&lt;config&gt;.pairings/&lt;sha256(profileId)&gt;.json</code> outside Git — no keys, tokens, or approval codes. Stop keeps the pairing; revoking deletes the file.</p>
      </section>

      <section class="nw-sec" aria-labelledby="p4-h">
        <div class="nw-att-h">
          <h3 class="lab" id="p4-h">4. Review complete proposal &amp; approve locally</h3>
          <span class="pill${v.sizeOk ? '' : ' tone-danger'}" data-proposal-bytes>${v.bytes.toLocaleString()} / ${A2A_MAX_PROPOSAL_BYTES.toLocaleString()} bytes · ${v.sizeOk ? 'fits native display guard' : 'exceeds 4,490-byte guard'}</span>
        </div>
        <div class="peer-meter" role="progressbar" aria-label="Proposal UTF-8 size against 4,490-byte native display guard" aria-valuenow="${v.bytes}" aria-valuemin="0" aria-valuemax="${A2A_MAX_PROPOSAL_BYTES}">
          <span class="peer-meter-fill${v.sizeOk ? '' : ' is-over'}" style="width:${pct}%"></span>
        </div>
        <pre class="peer-proposal" data-pair-proposal>${esc(v.proposal)}</pre>
        <div class="row-actions" style="margin-top:0">
          <button type="button" class="btn primary" data-act="pair-prepare" data-fkey="pair-prepare"${v.ready ? '' : ' aria-disabled="true" aria-describedby="pair-why"'}>${ic('terminal')}Prepare proposal (dude_a2a_propose)</button>
          <button type="button" class="btn quiet" data-act="nav" data-v="peers" data-fkey="pair-cancel">Cancel</button>
        </div>
        ${!v.ready ? `<p class="why-dis" id="pair-why">${esc(v.why)}</p>` : ''}
        ${prepared ? `<div class="peer-approve-box" role="region" aria-label="Local owner approval" data-pair-prepared>
          <div class="note warn">${ic('shield')}<span>Each owner reviews the complete native proposal and approves in their own local chat. Canvas does not auto-approve on your behalf.</span></div>
          <div class="peer-cmd-row">
            <pre class="peer-code" data-pair-cmd>dude a2a approve ${esc(d.preparedCode)}</pre>
            <button type="button" class="btn" data-act="pair-copy-cmd" data-fkey="pair-copy-cmd">${ic('copy')}${P.copiedCmd ? 'Copied command' : 'Copy command'}</button>
          </div>
          <div class="row-actions" style="margin-top:4px">
            <button type="button" class="btn" data-act="pair-approve-sim" data-fkey="pair-approve-sim">${ic('approve')}Simulate owner root approval</button>
            <span class="tag">Simulated</span>
            <span class="hint">Enrolls <b>${esc(v.profile.name)}</b> into Peers${d.pairing ? ' with standing pairing' : ' as one-use'} in this preview.</span>
          </div>
        </div>` : ''}
      </section>
    </div></div>`;
  },
  right() {
    const P = peersState(), d = P.pair, v = pairValidation(d);
    const items = [
      [v.step1, '1. Location & role', v.step1 ? `${d.location === 'local' ? 'Local' : 'LAN'} · ${peerRoleWord(d.role)} · ${d.address}:${d.port}` : 'Set valid peer label, Project ID, and local/LAN IP:port'],
      [v.step2, '2. mTLS cert pin exchanged', v.step2 ? a2aShortHex(d.peerFp) : 'Paste peer SHA-256 fingerprint or use sample pin'],
      [v.step3, '3. External config outside repo', v.step3 ? d.configPath : 'Move config path outside workspace and Git'],
      [v.step4, '4. Proposal size < 4,490 bytes', `${v.bytes.toLocaleString()} / ${A2A_MAX_PROPOSAL_BYTES.toLocaleString()} UTF-8 bytes`],
      [Boolean(d.preparedCode), '5. Both owners approve locally', d.preparedCode ? `Prepared: dude a2a approve ${d.preparedCode}` : 'Prepare proposal, then approve in each local chat'],
    ];
    return `<div class="rhead"><h2>Pairing checklist</h2></div>
    <div class="rbody">
      <div class="rsec">
        <ol class="plain peer-checklist" aria-label="Pairing readiness checklist">
          ${items.map(([done, title, detail]) => `<li class="peer-check-item${done ? ' is-done' : ''}">
            <span class="peer-check-ic" aria-hidden="true">${ic(done ? 'check' : 'st-open')}</span>
            <span><b>${esc(title)}</b><br><span class="hint">${esc(detail)}</span></span>
          </li>`).join('')}
        </ol>
      </div>
      <div class="rsec">
        <h3>Consent boundary</h3>
        <p class="hint">Canvas builds the profile and displays the full proposal preview. Local root input in each owner's chat (<code>dude a2a approve &lt;code&gt;</code>) remains the only approval path.</p>
      </div>
    </div>`;
  },
};

/* ---- Actions & mutations invoked from r5-events.js ------------------------- */
function peerActivate(id) {
  const P = peersState(), target = peerById(id);
  if (!target) return;
  if (target.status === 'active') return;
  const cur = activePeer();
  if (cur && cur.id !== target.id) {
    P.notice = {
      tone: 'warn',
      title: 'Single active connection limit.',
      text: `${cur.name} is currently active. Dude allows one active A2A peer at a time — run dude a2a stop first before activating ${target.name}.`,
      stopId: cur.id,
      stopName: cur.name,
    };
    render();
    announce(`Cannot activate ${target.name} while ${cur.name} is active. Stop ${cur.name} first.`);
    return;
  }
  if (!target.pairing) {
    S.dest = 'peers';
    S.view = { kind: 'peer', id: target.id };
    P.showProposal = target.id;
    P.notice = { tone: 'warn', title: 'Local proposal approval required.', text: `${target.name} has no standing pairing. Review the complete proposal and approve locally first.` };
    S.focusKey = 'peer-h';
    render();
    announce(`Review proposal required for ${target.name}`);
    return;
  }
  target.status = 'active';
  target.activatedAt = 'Just now';
  P.notice = {
    tone: 'ok',
    title: `Activated ${target.name}.`,
    text: `Standing pairing record matched exact binding (${a2aShortRecordPath(target.pairingRecordPath)}). Local notice delivered; no new code required.`,
  };
  render();
  announce(`Activated ${target.name} via standing pairing`);
}

function peerStop(id) {
  const P = peersState(), target = peerById(id);
  if (!target) return;
  target.status = target.pairing ? 'idle' : 'pending';
  target.activatedAt = null;
  P.notice = {
    tone: 'ok',
    title: `Stopped ${target.name} (dude a2a stop).`,
    text: target.pairing
      ? 'Live connection ended. Its standing pairing record was kept for future sessions.'
      : 'Live connection ended.',
  };
  render();
  announce(`Stopped ${target.name}`);
}

function peerRevokeConfirm(id) {
  const P = peersState(), target = peerById(id);
  if (!target) return;
  const oldPath = target.pairingRecordPath;
  target.pairing = false;
  target.pairingRecordPath = null;
  target.status = 'pending';
  target.activatedAt = null;
  target.pendingCode = a2aFakeHash(`${target.profileId}:re-enroll`).slice(0, 12);
  P.revokeConfirm = null;
  P.showProposal = target.id;
  P.notice = {
    tone: 'ok',
    title: `Revoked standing pairing for ${target.name}.`,
    text: `Deleted ${a2aShortRecordPath(oldPath)}. Peer now requires fresh full-proposal review and local approval before activating.`,
  };
  S.focusKey = 'peer-h';
  render();
  announce(`Revoked standing pairing for ${target.name}`);
}

function peerApproveExisting(id) {
  const P = peersState(), target = peerById(id);
  if (!target) return;
  const cur = activePeer();
  target.pendingCode = null;
  P.showProposal = null;
  if (cur && cur.id !== target.id) {
    target.status = 'idle';
    P.notice = {
      tone: 'warn',
      title: `Proposal approved (simulated) for ${target.name}, but ${cur.name} is already active.`,
      text: 'Stop the active peer first to connect; Dude keeps one active A2A peer at a time.',
      stopId: cur.id,
      stopName: cur.name,
    };
  } else {
    target.status = 'active';
    target.activatedAt = 'Just now';
    P.notice = {
      tone: 'ok',
      title: `Approved and activated ${target.name} (simulated).`,
      text: target.pairing ? 'Standing pairing digest saved outside Git.' : 'One-use activation started for this session.',
    };
  }
  S.focusKey = 'peer-h';
  render();
  announce(`Approved ${target.name}`);
}

function peerSendQuestion(id) {
  const P = peersState(), target = peerById(id);
  if (!target || target.status !== 'active') return;
  if (P.transcripts.length >= A2A_MAX_JOURNALS) {
    P.notice = { tone: 'err', title: 'Transcript retention full (10 / 10).', text: 'Delete an old journal in Transcripts before starting another conversation.' };
    render();
    announce('Transcript retention full');
    return;
  }
  const slug = (P.ask.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-') || 'new-feature';
  const tent = Number(P.ask.tentativeNumber) || 98;
  const q = (P.ask.question || '').trim();
  if (!q) return;
  const opHash = a2aFakeHash(`${target.id}:${slug}:${P.transcripts.length}:${q}`);
  const opId = `${opHash.slice(0, 8)}-${opHash.slice(8, 12)}-4${opHash.slice(13, 16)}-8${opHash.slice(17, 20)}-${opHash.slice(20, 32)}`;
  const observedMax = Math.max(97, tent - 1);
  const nextNum = String(observedMax + 1).padStart(3, '0');
  const isAdvice = P.ask.kind === 'number_advice';
  const citeRef = isAdvice ? '.dude/specs/097-raise-node-minimum/tasks.md' : '.dude/ideas/089-dude-canvas-redesign.md';
  const tx = {
    id: opId,
    peerId: target.id,
    peerName: target.name,
    role: 'ask',
    kind: P.ask.kind,
    slug,
    tentativeNumber: tent,
    observedMaximum: observedMax,
    question: q,
    conclusion: isAdvice
      ? `Observed maximum is ${String(observedMax).padStart(3, '0')} on ${target.name}. Next open number after peer inventory is ${nextNum}; local inventory still decides.`
      : `Peer returned hash-verified excerpt for ${slug} from approved read-only evidence roots.`,
    limitations: `Read-only evidence from ${target.name}; peer text is untrusted information and does not reserve ${nextNum}.`,
    at: 'Just now',
    bytes: 4120,
    complete: true,
    file: `.dude/state/a2a/${opId}.jsonl`,
    citations: [
      { ref: citeRef, sha256: `${opHash.slice(0, 8)}…${opHash.slice(-3)}`, verified: true },
    ],
    timeline: ['opened', 'request_prepared', 'request_write_started', 'reply_received', 'reply_validated', 'terminal', 'closed'],
  };
  P.transcripts.unshift(tx);
  P.openTx = tx.id;
  P.ask.lastTxId = tx.id;
  P.notice = {
    tone: 'ok',
    title: `Recorded nonblocking ${P.ask.kind} exchange (${P.transcripts.length} / ${A2A_MAX_JOURNALS}).`,
    text: `Saved to ${tx.file} with verified citation hash.`,
  };
  render();
  announce(`Reply recorded from ${target.name}`);
}

function pairPrepareProposal() {
  const P = peersState(), d = P.pair, v = pairValidation(d);
  if (!v.ready) return;
  d.preparedCode = a2aFakeHash(`${v.profile.profileId}:${d.address}:${d.port}:${d.peerFp}`).slice(0, 12);
  P.copiedCmd = false;
  S.focusKey = 'pair-approve-sim';
  render();
  announce(`Prepared proposal with local approval code ${d.preparedCode}`);
}

function pairSimulateApprove() {
  const P = peersState(), d = P.pair, v = pairValidation(d);
  if (!v.ready || !d.preparedCode) return;
  const prof = v.profile;
  // Ensure unique ID if the user pairs multiple peers with similar labels
  let uid = prof.id, idx = 2;
  while (P.list.some((x) => x.id === uid)) { uid = `${prof.id}-${idx}`; idx += 1; }
  prof.id = uid;
  prof.profileId = `${uid}-${prof.role}`;
  if (prof.pairing) prof.pairingRecordPath = a2aPairingRecordPath(prof.configPath, prof.profileId);
  const cur = activePeer();
  if (!cur) {
    prof.status = 'active';
    prof.activatedAt = 'Just now';
  } else if (prof.pairing) {
    prof.status = 'idle';
  } else {
    prof.status = 'pending';
    prof.pendingCode = a2aFakeHash(`${prof.profileId}:pending`).slice(0, 12);
  }
  P.list.push(prof);
  P.pair = freshPairDraft();
  P.notice = {
    tone: cur ? 'warn' : 'ok',
    title: `Enrolled ${prof.name} (simulated owner approval).`,
    text: prof.pairing
      ? `Saved digest-only pairing record at ${a2aShortRecordPath(prof.pairingRecordPath)}.${cur ? ` Kept idle because ${cur.name} is currently active.` : ' Activated for this session.'}`
      : `One-use approval recorded.${cur ? ` Kept idle because ${cur.name} is currently active.` : ' Activated for this session.'}`,
    stopId: cur ? cur.id : null,
    stopName: cur ? cur.name : null,
  };
  S.dest = 'peers';
  S.history = [{ dest: 'peers', view: { kind: 'list' }, focus: 'nav:peers' }];
  S.view = { kind: 'peer', id: prof.id };
  S.focusKey = 'peer-h';
  render();
  announce(`Enrolled ${prof.name} under Peers`);
}
