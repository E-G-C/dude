// @ts-check
/**
 * Unit tests for Feature 099 T002 `src/extensions/dude/lib/new-work-intake.mjs`.
 *
 * Covers pure-Node `.git/config` + worktree `commondir` remote detection,
 * direct bounded `api.github.com` issue/comment reads and closed fallbacks,
 * single-issue reference parsing, safe bounded workspace file listing, and
 * session-scoped OS temp upload staging + manifest interoperability with
 * `readStagedAttachmentManifest`.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  NEW_WORK_FILE_LIMITS,
  NewWorkIntakeError,
  createIntakeStagingStore,
  decodeAttachmentFilenameHeader,
  detectWorkspaceGitHubRepo,
  listWorkspaceFiles,
  parseSingleIssueReference,
  precheckAttachmentUpload,
  precheckImageReplaceContentType,
  readIssueComments,
  readOpenIssues,
} from './lib/new-work-intake.mjs';
import { GitHubAccess } from '../../skills/dude-engine/lib/github-content.mjs';
import {
  ATTACHMENT_LIMITS,
  readStagedAttachmentManifest,
} from '../../skills/dude-feature-definition/attachments.mjs';

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const VALID_JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const VALID_WEBP = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
  Buffer.from([0x56, 0x50, 0x38, 0x20]),
]);

/** @returns {string} */
function makeTempDir(prefix = 'dude-nwi-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

/** @param {string} root @param {string} rel @param {string | Buffer} content */
function writeFile(root, rel, content) {
  const abs = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
  return abs;
}

/** @param {string} root @param {string} originUrl */
function writeGitConfig(root, originUrl) {
  writeFile(root, '.git/config', [
    '[core]',
    '\trepositoryformatversion = 0',
    '[remote "upstream"]',
    '\turl = https://github.com/other/upstream.git',
    '[remote "origin"]',
    `\turl = ${originUrl}`,
    '\tfetch = +refs/heads/*:refs/remotes/origin/*',
    '',
  ].join('\n'));
}

/** @param {unknown} payload @param {number} [status] @param {Record<string, string>} [headers] */
function jsonResponse(payload, status = 200, headers = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  });
}

test('099 T002 detectWorkspaceGitHubRepo parses HTTPS, SCP SSH, ssh://, linked worktree commondir, non-GitHub host, and missing/oversized configs without subprocesses', async () => {
  const sandbox = makeTempDir();
  try {
    // 1. Standard .git/config formats
    const cases = [
      ['https://github.com/octo/demo.git', { state: 'github', owner: 'octo', repo: 'demo', fullName: 'octo/demo' }],
      ['https://github.com/octo/demo', { state: 'github', owner: 'octo', repo: 'demo', fullName: 'octo/demo' }],
      ['git@github.com:octo/demo.git', { state: 'github', owner: 'octo', repo: 'demo', fullName: 'octo/demo' }],
      ['git@github.com:octo/demo', { state: 'github', owner: 'octo', repo: 'demo', fullName: 'octo/demo' }],
      ['ssh://git@github.com/octo/demo.git', { state: 'github', owner: 'octo', repo: 'demo', fullName: 'octo/demo' }],
      ['ssh://git@github.com:22/octo/.github.git', { state: 'github', owner: 'octo', repo: '.github', fullName: 'octo/.github' }],
      ['"https://github.com/octo/quoted-repo.git" # inline comment', { state: 'github', owner: 'octo', repo: 'quoted-repo', fullName: 'octo/quoted-repo' }],
      ['https://gitlab.com/org/proj.git', { state: 'unsupported_host', host: 'gitlab.com', reason: 'non_github_host' }],
      ['git@github.enterprise.local:org/proj.git', { state: 'unsupported_host', host: 'github.enterprise.local', reason: 'non_github_host' }],
      ['ssh://git@bitbucket.org/org/proj.git', { state: 'unsupported_host', host: 'bitbucket.org', reason: 'non_github_host' }],
      ['https://github.com.evil.example/octo/demo.git', { state: 'unsupported_host', host: 'github.com.evil.example', reason: 'non_github_host' }],
      ['/srv/git/local-repo.git', { state: 'unavailable', reason: 'no_github_remote' }],
      ['file:///tmp/local-repo.git', { state: 'unavailable', reason: 'no_github_remote' }],
    ];
    for (let i = 0; i < cases.length; i += 1) {
      const [remoteUrl, expected] = cases[i];
      const dir = path.join(sandbox, `case-${i}`);
      writeGitConfig(dir, /** @type {string} */ (remoteUrl));
      assert.deepEqual(detectWorkspaceGitHubRepo(dir), expected, `origin=${remoteUrl}`);
    }

    // 2. Linked worktree with `.git` file -> `<gitdir>/commondir` -> `<commondir>/config`
    const mainRepo = path.join(sandbox, 'main-repo');
    writeGitConfig(mainRepo, 'git@github.com:E-G-C/dude.git');
    const wtMeta = path.join(mainRepo, '.git', 'worktrees', 'wt-alpha');
    fs.mkdirSync(wtMeta, { recursive: true });
    fs.writeFileSync(path.join(wtMeta, 'commondir'), '../..\n');
    const worktreeRoot = path.join(sandbox, 'linked-wt');
    fs.mkdirSync(worktreeRoot, { recursive: true });
    fs.writeFileSync(path.join(worktreeRoot, '.git'), `gitdir: ${wtMeta}\n`);
    assert.deepEqual(detectWorkspaceGitHubRepo(worktreeRoot), {
      state: 'github',
      owner: 'E-G-C',
      repo: 'dude',
      fullName: 'E-G-C/dude',
    });

    // 3. Linked worktree whose `<gitdir>/config` overrides origin directly
    fs.writeFileSync(path.join(wtMeta, 'config'), '[remote "origin"]\n\turl = https://github.com/custom/override.git\n');
    assert.deepEqual(detectWorkspaceGitHubRepo(worktreeRoot), {
      state: 'github',
      owner: 'custom',
      repo: 'override',
      fullName: 'custom/override',
    });

    // 4. Missing .git, oversized .git/config (> 64 KiB), and symlinked .git fail closed
    const noGit = path.join(sandbox, 'no-git');
    fs.mkdirSync(noGit);
    assert.deepEqual(detectWorkspaceGitHubRepo(noGit), { state: 'unavailable', reason: 'no_github_remote' });

    const oversized = path.join(sandbox, 'oversized');
    writeFile(oversized, '.git/config', `${'#'.repeat(65 * 1024)}\n[remote "origin"]\n\turl = https://github.com/a/b.git\n`);
    assert.deepEqual(detectWorkspaceGitHubRepo(oversized), { state: 'unavailable', reason: 'no_github_remote' });

    const symlinkGit = path.join(sandbox, 'symlink-git');
    fs.mkdirSync(symlinkGit);
    fs.symlinkSync(path.join(mainRepo, '.git'), path.join(symlinkGit, '.git'));
    assert.deepEqual(detectWorkspaceGitHubRepo(symlinkGit), { state: 'unavailable', reason: 'no_github_remote' });
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test('099 T002 readOpenIssues & readIssueComments filter PRs, enforce budgets/headers/token isolation, and map all closed fallback states', async () => {
  const sandbox = makeTempDir();
  try {
    const repoRoot = path.join(sandbox, 'gh-repo');
    writeGitConfig(repoRoot, 'https://github.com/octo/demo.git');

    // 1. Open issues list filters out pull_request entries and constructs verified github.com URLs
    const seen = [];
    const token = `gho_${randomUUID().replaceAll('-', '')}`;
    const access = new GitHubAccess(token);
    const listRes = await readOpenIssues(repoRoot, {
      access,
      login: 'octocat',
      fetchImpl: async (url, init) => {
        seen.push({ url: String(url), init });
        return jsonResponse([
          {
            number: 42,
            title: 'Fix timeout',
            labels: [{ name: 'bug', color: 'D73A4A' }, { name: 'triage', color: 'not-hex' }],
            user: { login: 'octocat' },
            created_at: '2026-12-01T10:00:00Z',
            updated_at: '2026-12-10T15:30:00Z',
            comments: 3,
            html_url: 'https://evil.example/hijacked',
            body: 'Body text',
          },
          {
            number: 43,
            title: 'A pull request',
            pull_request: { url: 'https://api.github.com/repos/octo/demo/pulls/43' },
            body: 'Should be filtered out',
          },
          {
            number: 44,
            title: 'Null body issue',
            labels: [],
            user: null,
            created_at: '2026-12-02T10:00:00Z',
            updated_at: '2026-12-09T10:00:00Z',
            comments: 0,
            body: null,
          },
        ]);
      },
    });
    assert.equal(seen.length, 1);
    assert.equal(seen[0].url, 'https://api.github.com/repos/octo/demo/issues?state=open&per_page=30&sort=updated&direction=desc');
    assert.equal(seen[0].init?.redirect, 'error');
    assert.equal(seen[0].init?.credentials, 'omit');
    assert.equal(new Headers(seen[0].init?.headers).get('authorization'), `Bearer ${token}`);
    assert.equal(new Headers(seen[0].init?.headers).get('accept'), 'application/vnd.github+json');
    assert.equal(listRes.state, 'ok');
    assert.deepEqual(listRes.repo, { owner: 'octo', repo: 'demo', fullName: 'octo/demo' });
    assert.equal(listRes.githubLogin, 'octocat');
    assert.equal(listRes.signInHelps, false);
    assert.equal(listRes.message, null);
    assert.deepEqual(listRes.issues, [
      {
        number: 42,
        title: 'Fix timeout',
        labels: [{ name: 'bug', color: 'd73a4a' }, { name: 'triage', color: null }],
        author: 'octocat',
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-10T15:30:00Z',
        comments: 3,
        url: 'https://github.com/octo/demo/issues/42',
        body: 'Body text',
      },
      {
        number: 44,
        title: 'Null body issue',
        labels: [],
        author: null,
        createdAt: '2026-12-02T10:00:00Z',
        updatedAt: '2026-12-09T10:00:00Z',
        comments: 0,
        url: 'https://github.com/octo/demo/issues/44',
        body: '',
      },
    ]);
    assert.equal(JSON.stringify(listRes).includes(token), false, 'token never appears in response');

    // 2. Comments reader hits exact URL and normalizes comments
    const commentSeen = [];
    const commentsRes = await readIssueComments(repoRoot, 42, {
      access,
      login: 'octocat',
      fetchImpl: async (url) => {
        commentSeen.push(String(url));
        return jsonResponse([
          {
            id: 9001,
            user: { login: 'mona' },
            created_at: '2026-12-10T15:30:00Z',
            updated_at: '2026-12-10T15:30:00Z',
            body: 'Reproduced on macOS.',
          },
          {
            id: 9002,
            user: null,
            created_at: '2026-12-10T16:00:00Z',
            updated_at: '2026-12-10T16:00:00Z',
            body: null,
          },
        ]);
      },
    });
    assert.deepEqual(commentSeen, ['https://api.github.com/repos/octo/demo/issues/42/comments?per_page=10&sort=created&direction=desc']);
    assert.equal(commentsRes.state, 'ok');
    assert.equal(commentsRes.number, 42);
    assert.deepEqual(commentsRes.comments, [
      { id: 9001, author: 'mona', createdAt: '2026-12-10T15:30:00Z', updatedAt: '2026-12-10T15:30:00Z', body: 'Reproduced on macOS.' },
      { id: 9002, author: null, createdAt: '2026-12-10T16:00:00Z', updatedAt: '2026-12-10T16:00:00Z', body: '' },
    ]);

    // 3. Fallback: 404 signed out (signInHelps=true) vs signed in (signInHelps=false)
    const privateSignedOut = await readOpenIssues(repoRoot, {
      fetchImpl: async () => jsonResponse({ message: 'Not Found' }, 404),
    });
    assert.equal(privateSignedOut.state, 'private_or_not_found');
    assert.equal(privateSignedOut.signInHelps, true);
    assert.equal(privateSignedOut.githubLogin, null);
    assert.deepEqual(privateSignedOut.issues, []);

    const privateSignedIn = await readOpenIssues(repoRoot, {
      access,
      login: 'octocat',
      fetchImpl: async () => jsonResponse({ message: 'Not Found' }, 404),
    });
    assert.equal(privateSignedIn.state, 'private_or_not_found');
    assert.equal(privateSignedIn.signInHelps, false);
    assert.equal(privateSignedIn.githubLogin, 'octocat');

    // 4. Fallback: rate_limited (403 x-ratelimit-remaining:0 and 429)
    const anonRate = await readOpenIssues(repoRoot, {
      fetchImpl: async () => jsonResponse({}, 403, { 'x-ratelimit-remaining': '0' }),
    });
    assert.equal(anonRate.state, 'rate_limited');
    assert.equal(anonRate.signInHelps, true);
    assert.match(anonRate.message ?? '', /60 requests\/hour/);

    const authRate = await readIssueComments(repoRoot, 42, {
      access,
      login: 'octocat',
      fetchImpl: async () => jsonResponse({}, 429, { 'retry-after': '60' }),
    });
    assert.equal(authRate.state, 'rate_limited');
    assert.equal(authRate.signInHelps, false);
    assert.match(authRate.message ?? '', /@octocat/);

    // 5. Fallback: 401 with access calls onRejected and returns credential_rejected (signInHelps=true)
    const rejectedCalls = [];
    const rejectedRes = await readOpenIssues(repoRoot, {
      access,
      login: 'octocat',
      onRejected: (acc) => rejectedCalls.push(acc),
      fetchImpl: async () => jsonResponse({ message: 'Bad credentials' }, 401),
    });
    assert.equal(rejectedRes.state, 'credential_rejected');
    assert.equal(rejectedRes.signInHelps, true);
    assert.deepEqual(rejectedCalls, [access]);

    // 6. Fallback: unreachable on network error, > 256 KiB response, or malformed payload
    const netErr = await readOpenIssues(repoRoot, {
      fetchImpl: async () => { throw new TypeError('fetch failed'); },
    });
    assert.equal(netErr.state, 'unreachable');
    assert.equal(netErr.signInHelps, false);

    const oversizedRes = await readOpenIssues(repoRoot, {
      fetchImpl: async () => new Response('x'.repeat(256 * 1024 + 10), { status: 200 }),
    });
    assert.equal(oversizedRes.state, 'unreachable');

    const malformedRes = await readOpenIssues(repoRoot, {
      fetchImpl: async () => jsonResponse({ not: 'an-array' }),
    });
    assert.equal(malformedRes.state, 'unreachable');

    // 7. Non-github.com host and no remote make ZERO outbound HTTP requests
    const gitlabRoot = path.join(sandbox, 'gitlab-repo');
    writeGitConfig(gitlabRoot, 'https://gitlab.com/org/proj.git');
    let outboundCalls = 0;
    const nonGh = await readOpenIssues(gitlabRoot, {
      fetchImpl: async () => { outboundCalls += 1; return jsonResponse([]); },
    });
    assert.equal(nonGh.state, 'non_github_host');
    assert.equal(nonGh.host, 'gitlab.com');
    assert.equal(nonGh.repo, null);
    assert.equal(nonGh.signInHelps, false);

    const noRemoteRoot = path.join(sandbox, 'no-remote');
    fs.mkdirSync(noRemoteRoot);
    const noRemote = await readIssueComments(noRemoteRoot, 7, {
      fetchImpl: async () => { outboundCalls += 1; return jsonResponse([]); },
    });
    assert.equal(noRemote.state, 'no_github_remote');
    assert.equal(noRemote.repo, null);
    assert.equal(noRemote.signInHelps, false);
    assert.equal(outboundCalls, 0, 'zero outbound HTTP requests for non-github.com or missing remote');

    // 8. Caller abort propagates (so canvas-server maps sign-out to 409 cancelled)
    const ac = new AbortController();
    ac.abort(new Error('signed out'));
    await assert.rejects(() => readOpenIssues(repoRoot, { signal: ac.signal }));
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test('099 T002 parseSingleIssueReference accepts valid single references and rejects empty, malformed, PR, and multi-issue inputs', () => {
  const detected = { state: /** @type {const} */ ('github'), owner: 'octo', repo: 'demo', fullName: 'octo/demo' };

  assert.deepEqual(parseSingleIssueReference('#42', detected), {
    raw: '#42',
    number: 42,
    owner: 'octo',
    repo: 'demo',
    url: 'https://github.com/octo/demo/issues/42',
  });
  assert.deepEqual(parseSingleIssueReference('  #7  ', null), {
    raw: '#7',
    number: 7,
    owner: null,
    repo: null,
    url: null,
  });
  assert.deepEqual(parseSingleIssueReference('acme/app#109'), {
    raw: 'acme/app#109',
    number: 109,
    owner: 'acme',
    repo: 'app',
    url: 'https://github.com/acme/app/issues/109',
  });
  assert.deepEqual(parseSingleIssueReference('https://github.com/acme/app/issues/55'), {
    raw: 'https://github.com/acme/app/issues/55',
    number: 55,
    owner: 'acme',
    repo: 'app',
    url: 'https://github.com/acme/app/issues/55',
  });
  assert.deepEqual(parseSingleIssueReference('https://github.enterprise.local/org/repo/issues/9'), {
    raw: 'https://github.enterprise.local/org/repo/issues/9',
    number: 9,
    owner: 'org',
    repo: 'repo',
    url: 'https://github.enterprise.local/org/repo/issues/9',
  });

  const invalid = [
    '',
    '   ',
    '#0',
    '#01',
    '#-5',
    '#abc',
    '#1 #2',
    '#1, #2',
    '#1\n#2',
    'octo/demo#1 octo/demo#2',
    'https://github.com/octo/demo/pull/42',
    'https://github.com/octo/demo/issues/42?tab=1',
    'https://github.com/octo/demo/issues/42#issuecomment-1',
    'http://github.com/octo/demo/issues/42',
    'https://user:pass@github.com/octo/demo/issues/42',
    'https://github.com:8443/octo/demo/issues/42',
    '../etc/passwd#1',
    'octo/..#1',
    'javascript:alert(1)',
    42,
    null,
  ];
  for (const candidate of invalid) {
    assert.throws(
      () => parseSingleIssueReference(candidate, detected),
      (err) => err instanceof NewWorkIntakeError && err.code === 'invalid_issue_ref' && err.status === 422,
      `rejects ${JSON.stringify(candidate)}`,
    );
  }
});

test('099 T002 listWorkspaceFiles skips excluded dirs, rejects symlinks and hardlinks, enforces depth/result bounds, and sorts deterministically', async () => {
  const sandbox = makeTempDir();
  const root = path.join(sandbox, 'workspace');
  const outside = path.join(sandbox, 'outside');
  fs.mkdirSync(root);
  fs.mkdirSync(outside);
  try {
    writeFile(root, 'README.md', '# Hello\n');
    writeFile(root, 'src/app.mjs', 'export const ok = true;\n');
    writeFile(root, '.dude/ideas/001-alpha.md', '# idea\n');
    // Excluded directories
    writeFile(root, '.git/config', '[core]\n');
    writeFile(root, 'node_modules/pkg/index.js', 'module.exports = 1;\n');
    writeFile(root, 'packages/ui/node_modules/x/index.js', 'module.exports = 2;\n');
    writeFile(root, 'dist/bundle.js', 'console.log(1);\n');
    writeFile(root, '.dude/state/task-state.json', '{}');

    // Symlinked file & directory (must never be followed)
    writeFile(outside, 'secret.txt', 'outside secret\n');
    fs.symlinkSync(path.join(outside, 'secret.txt'), path.join(root, 'linked-secret.txt'));
    fs.symlinkSync(outside, path.join(root, 'linked-dir'));

    // Hard-linked file (nlink === 2, must be skipped)
    const orig = writeFile(root, 'hard-orig.txt', 'shared\n');
    fs.linkSync(orig, path.join(root, 'hard-copy.txt'));

    // Depth-8 file (included) vs depth-9 file (truncated & excluded)
    writeFile(root, 'd1/d2/d3/d4/d5/d6/d7/at-depth-8.txt', 'ok\n');
    writeFile(root, 'd1/d2/d3/d4/d5/d6/d7/d8/at-depth-9.txt', 'too-deep\n');

    const listed = await listWorkspaceFiles(root, '');
    assert.equal(listed.query, '');
    assert.equal(listed.truncated, true, 'depth-8 directory sets truncated=true');
    const paths = listed.files.map((f) => f.path);
    assert.deepEqual(paths, [
      '.dude/ideas/001-alpha.md',
      'README.md',
      'd1/d2/d3/d4/d5/d6/d7/at-depth-8.txt',
      'src/app.mjs',
    ]);

    // Case-insensitive query filter
    const filtered = await listWorkspaceFiles(root, 'APP.MJS');
    assert.deepEqual(filtered.files.map((f) => f.path), ['src/app.mjs']);

    // Result cap at 50
    const manyRoot = path.join(sandbox, 'many');
    fs.mkdirSync(manyRoot);
    for (let i = 0; i < 65; i += 1) {
      writeFile(manyRoot, `file-${String(i).padStart(3, '0')}.txt`, 'x\n');
    }
    const capped = await listWorkspaceFiles(manyRoot, '');
    assert.equal(capped.files.length, NEW_WORK_FILE_LIMITS.maxResults);
    assert.equal(capped.truncated, true);
    assert.equal(capped.files[0].path, 'file-000.txt');
    assert.equal(capped.files[49].path, 'file-049.txt');

    // Invalid query rejected with 400
    await assert.rejects(
      () => listWorkspaceFiles(root, 'bad\x00query'),
      (err) => err instanceof NewWorkIntakeError && err.code === 'invalid_input' && err.status === 400,
    );
    await assert.rejects(
      () => listWorkspaceFiles(root, 'a'.repeat(257)),
      (err) => err instanceof NewWorkIntakeError && err.code === 'invalid_input' && err.status === 400,
    );
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test('099 T002 createIntakeStagingStore stages lazily, validates bytes/collisions/caps, re-verifies on submit, writes compatible manifests, and cleans up on dispose', () => {
  const sandbox = makeTempDir();
  const root = path.join(sandbox, 'workspace');
  fs.mkdirSync(root);
  writeFile(root, 'src/main.mjs', 'export default 1;\n');
  writeFile(root, '.git/config', '[core]\n');
  const outside = writeFile(sandbox, 'outside.txt', 'nope\n');
  fs.symlinkSync(outside, path.join(root, 'symlink.txt'));
  const hardA = writeFile(root, 'hard-a.txt', 'hl\n');
  fs.linkSync(hardA, path.join(root, 'hard-b.txt'));

  const store = createIntakeStagingStore({ root, maxStagedFiles: 3, maxStagedBytes: 1024 * 1024 });
  try {
    // Filename header decoding & precheck
    assert.equal(decodeAttachmentFilenameHeader('error%20log.txt'), 'error log.txt');
    assert.equal(precheckAttachmentUpload('Report.PNG', 'image/png; charset=binary').maxBytes, ATTACHMENT_LIMITS.maxImageBytes);
    assert.equal(precheckAttachmentUpload('trace.log', 'text/plain; charset=utf-8').maxBytes, ATTACHMENT_LIMITS.maxTextBytes);

    // Stage text + image + collision suffix; public response never contains tempPath
    const first = store.stageUpload({
      rawFilename: '../../dir/Error Log.TXT',
      contentType: 'text/plain; charset=utf-8',
      bytes: Buffer.from('line 1\nline 2\n', 'utf8'),
    });
    assert.equal(first.name, 'error-log.txt');
    assert.equal(first.kind, 'text');
    assert.equal(Object.hasOwn(first, 'tempPath'), false);

    const second = store.stageUpload({
      rawFilename: 'Error Log.TXT',
      contentType: 'text/plain',
      bytes: Buffer.from('second copy\n', 'utf8'),
    });
    assert.equal(second.name, 'error-log-2.txt');

    const img = store.stageUpload({
      rawFilename: 'shot.png',
      contentType: 'image/png',
      bytes: VALID_PNG,
    });
    assert.equal(img.kind, 'image');
    assert.equal(img.mime, 'image/png');

    // Session staging cap enforced without evicting existing valid uploads
    assert.throws(
      () => store.stageUpload({ rawFilename: 'fourth.jpg', contentType: 'image/jpeg', bytes: VALID_JPG }),
      (err) => err instanceof NewWorkIntakeError && err.code === 'staging_limit_reached' && err.status === 409,
    );

    // Forged SVG disguised as PNG & invalid UTF-8 text rejected
    store.removeUpload(second.attachmentId);
    assert.throws(
      () => store.stageUpload({ rawFilename: 'fake.png', contentType: 'image/png', bytes: Buffer.from('<svg></svg>') }),
      (err) => err instanceof NewWorkIntakeError && err.code === 'signature_mismatch' && err.status === 422,
    );
    assert.throws(
      () => store.stageUpload({ rawFilename: 'nul.txt', contentType: 'text/plain', bytes: Buffer.from('a\x00b') }),
      (err) => err instanceof NewWorkIntakeError && err.code === 'invalid_utf8' && err.status === 422,
    );
    const webp = store.stageUpload({ rawFilename: 'ok.webp', contentType: 'image/webp', bytes: VALID_WEBP });
    assert.equal(webp.mime, 'image/webp');

    // Resolve submission attachments (with tempPaths) and verify manifest is accepted by readStagedAttachmentManifest!
    const receiptId = randomUUID();
    const resolved = store.resolveSubmissionAttachments([
      { kind: 'upload', attachmentId: first.attachmentId },
      { kind: 'upload', attachmentId: img.attachmentId },
      { kind: 'repo_path', path: 'src/main.mjs' },
    ], { receiptId, includeTempPaths: true });

    assert.ok(resolved.manifestPath, 'manifest written when uploads exist');
    assert.equal(resolved.repoPaths.length, 1);
    assert.equal(resolved.uploads.length, 2);
    assert.ok(resolved.uploads[0].tempPath);
    const stagedDir = path.dirname(resolved.manifestPath);
    assert.equal(fs.existsSync(stagedDir), true);

    const parsedByPublisher = readStagedAttachmentManifest(resolved.manifestPath, { workspaceRoot: root });
    assert.equal(parsedByPublisher.length, 2);
    assert.equal(parsedByPublisher[0].name, 'error-log.txt');
    assert.equal(parsedByPublisher[0].sha256, first.sha256);
    assert.equal(parsedByPublisher[1].name, 'shot.png');
    assert.equal(parsedByPublisher[1].sha256, img.sha256);

    // Rejects > 5 attachments
    assert.throws(
      () => store.resolveSubmissionAttachments([
        { kind: 'repo_path', path: 'a' },
        { kind: 'repo_path', path: 'b' },
        { kind: 'repo_path', path: 'c' },
        { kind: 'repo_path', path: 'd' },
        { kind: 'repo_path', path: 'e' },
        { kind: 'repo_path', path: 'f' },
      ]),
      (err) => err instanceof NewWorkIntakeError && err.code === 'attachment_limit_exceeded' && err.status === 413,
    );

    // Rejects symlink, hardlink, missing, escaping, and .git repo_paths
    for (const badPath of ['symlink.txt', 'hard-a.txt', 'missing.txt', '../outside.txt', '.git/config']) {
      assert.throws(
        () => store.resolveSubmissionAttachments([{ kind: 'repo_path', path: badPath }]),
        (err) => err instanceof NewWorkIntakeError && err.code === 'invalid_repo_path' && err.status === 422,
        `rejects repo_path ${badPath}`,
      );
    }

    // Detects tampered staged upload on disk (sha256 mismatch)
    fs.writeFileSync(/** @type {string} */ (resolved.uploads[0].tempPath), 'tampered!\n');
    assert.throws(
      () => store.resolveSubmissionAttachments([{ kind: 'upload', attachmentId: first.attachmentId }]),
      (err) => err instanceof NewWorkIntakeError && err.code === 'attachment_invalid' && err.status === 422,
    );

    // Dispose removes the entire OS temp directory cleanly and closes store
    store.dispose();
    assert.equal(fs.existsSync(stagedDir), false, 'dispose removes dude-intake-* temp directory');
    assert.throws(
      () => store.stageUpload({ rawFilename: 'after.txt', contentType: 'text/plain', bytes: Buffer.from('x') }),
      (err) => err instanceof NewWorkIntakeError && err.code === 'intake_unavailable' && err.status === 503,
    );
  } finally {
    store.dispose();
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test('099 T002 createIntakeStagingStore enforces 10 MiB aggregate upload cap per submission', () => {
  const sandbox = makeTempDir();
  const root = path.join(sandbox, 'workspace');
  fs.mkdirSync(root);
  const store = createIntakeStagingStore({ root });
  try {
    const bigPng = Buffer.concat([VALID_PNG, Buffer.alloc(4 * 1024 * 1024 - VALID_PNG.length, 0x41)]);
    const u1 = store.stageUpload({ rawFilename: 'a.png', contentType: 'image/png', bytes: bigPng });
    const u2 = store.stageUpload({ rawFilename: 'b.png', contentType: 'image/png', bytes: bigPng });
    const u3 = store.stageUpload({ rawFilename: 'c.png', contentType: 'image/png', bytes: bigPng });

    assert.throws(
      () => store.resolveSubmissionAttachments([
        { kind: 'upload', attachmentId: u1.attachmentId },
        { kind: 'upload', attachmentId: u2.attachmentId },
        { kind: 'upload', attachmentId: u3.attachmentId },
      ]),
      (err) => err instanceof NewWorkIntakeError && err.code === 'attachment_limit_exceeded' && err.status === 413,
    );
  } finally {
    store.dispose();
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test('114 T001 readImageUpload re-verifies regular single-link PNG/JPEG/WebP staged files and refuses text, unknown, invalid UUID, and tampered files without leaking tempPath', () => {
  const sandbox = makeTempDir();
  const root = path.join(sandbox, 'workspace');
  fs.mkdirSync(root);
  const store = createIntakeStagingStore({ root });
  try {
    const png = store.stageUpload({ rawFilename: 'shot.png', contentType: 'image/png', bytes: VALID_PNG });
    const jpg = store.stageUpload({ rawFilename: 'photo.jpeg', contentType: 'image/jpeg', bytes: VALID_JPG });
    const webp = store.stageUpload({ rawFilename: 'clip.webp', contentType: 'image/webp', bytes: VALID_WEBP });
    const txt = store.stageUpload({ rawFilename: 'notes.txt', contentType: 'text/plain', bytes: Buffer.from('hello\n') });

    // Reads PNG, JPEG, and WebP with exact bytes and zero tempPath exposure
    const readPng = store.readImageUpload(png.attachmentId);
    assert.deepEqual(Object.keys(readPng).sort(), ['attachmentId', 'buffer', 'bytes', 'mime', 'name', 'sha256']);
    assert.equal(Object.hasOwn(readPng, 'tempPath'), false);
    assert.equal(readPng.attachmentId, png.attachmentId);
    assert.equal(readPng.name, 'shot.png');
    assert.equal(readPng.mime, 'image/png');
    assert.equal(readPng.bytes, VALID_PNG.length);
    assert.equal(readPng.sha256, png.sha256);
    assert.deepEqual(readPng.buffer, VALID_PNG);

    const readJpg = store.readImageUpload(jpg.attachmentId);
    assert.equal(readJpg.mime, 'image/jpeg');
    assert.deepEqual(readJpg.buffer, VALID_JPG);

    const readWebp = store.readImageUpload(webp.attachmentId);
    assert.equal(readWebp.mime, 'image/webp');
    assert.deepEqual(readWebp.buffer, VALID_WEBP);

    // Invalid UUID -> 400, unknown UUID -> 404, text upload -> 415
    for (const badId of ['', 'not-a-uuid', png.attachmentId.toUpperCase(), null, 123]) {
      assert.throws(
        () => store.readImageUpload(badId),
        (err) => err instanceof NewWorkIntakeError && err.code === 'invalid_input' && err.status === 400,
      );
    }
    assert.throws(
      () => store.readImageUpload(randomUUID()),
      (err) => err instanceof NewWorkIntakeError && err.code === 'unknown_attachment' && err.status === 404,
    );
    assert.throws(
      () => store.readImageUpload(txt.attachmentId),
      (err) => err instanceof NewWorkIntakeError && err.code === 'unsupported_type' && err.status === 415,
    );

    // Inspect temp paths via resolveSubmissionAttachments (test-only internal check)
    const resolved = store.resolveSubmissionAttachments([
      { kind: 'upload', attachmentId: png.attachmentId },
      { kind: 'upload', attachmentId: jpg.attachmentId },
      { kind: 'upload', attachmentId: webp.attachmentId },
    ], { includeTempPaths: true, writeManifest: false });
    const pngPath = /** @type {string} */ (resolved.uploads[0].tempPath);
    const jpgPath = /** @type {string} */ (resolved.uploads[1].tempPath);
    const webpPath = /** @type {string} */ (resolved.uploads[2].tempPath);
    const tempDir = path.dirname(pngPath);

    // Tampered bytes (same size -> sha256 mismatch) -> 422 attachment_invalid without leaking tempDir
    const tamperedPng = Buffer.from(VALID_PNG);
    tamperedPng[tamperedPng.length - 1] ^= 0xff;
    fs.writeFileSync(pngPath, tamperedPng);
    assert.throws(
      () => store.readImageUpload(png.attachmentId),
      (err) => err instanceof NewWorkIntakeError && err.code === 'attachment_invalid' && err.status === 422
        && !err.message.includes(tempDir),
    );

    // Hard-linked temp file (nlink === 2) -> 422 attachment_invalid
    fs.linkSync(jpgPath, path.join(tempDir, 'extra-link.jpg'));
    assert.throws(
      () => store.readImageUpload(jpg.attachmentId),
      (err) => err instanceof NewWorkIntakeError && err.code === 'attachment_invalid' && err.status === 422
        && !err.message.includes(tempDir),
    );

    // Symlinked temp file -> 422 attachment_invalid
    const outsideWebp = writeFile(sandbox, 'outside.webp', VALID_WEBP);
    fs.rmSync(webpPath);
    fs.symlinkSync(outsideWebp, webpPath);
    assert.throws(
      () => store.readImageUpload(webp.attachmentId),
      (err) => err instanceof NewWorkIntakeError && err.code === 'attachment_invalid' && err.status === 422
        && !err.message.includes(tempDir),
    );

    // Deleted temp file -> 422 attachment_invalid
    fs.rmSync(webpPath);
    assert.throws(
      () => store.readImageUpload(webp.attachmentId),
      (err) => err instanceof NewWorkIntakeError && err.code === 'attachment_invalid' && err.status === 422,
    );

    // Disposed store -> 503 intake_unavailable
    store.dispose();
    assert.throws(
      () => store.readImageUpload(png.attachmentId),
      (err) => err instanceof NewWorkIntakeError && err.code === 'intake_unavailable' && err.status === 503,
    );
  } finally {
    store.dispose();
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test('114 T001 replaceImageUpload atomically swaps staged bytes under same attachmentId, normalizes extensions with collision suffixes, unlinks superseded files, enforces caps/signatures, and keeps prior state intact on any refusal', () => {
  const sandbox = makeTempDir();
  const root = path.join(sandbox, 'workspace');
  fs.mkdirSync(root);

  // Content-Type precheck helper
  assert.deepEqual(precheckImageReplaceContentType('IMAGE/PNG; charset=binary'), {
    mime: 'image/png',
    ext: '.png',
    maxBytes: ATTACHMENT_LIMITS.maxImageBytes,
  });
  assert.equal(precheckImageReplaceContentType('image/jpeg').ext, '.jpg');
  assert.equal(precheckImageReplaceContentType('image/webp').ext, '.webp');
  for (const badMime of [undefined, '', 'text/plain', 'application/json', 'image/svg+xml', 'image/gif', 'image/png\r\n']) {
    assert.throws(
      () => precheckImageReplaceContentType(badMime),
      (err) => err instanceof NewWorkIntakeError && err.code === 'unsupported_type' && err.status === 415,
      `rejects Content-Type ${JSON.stringify(badMime)}`,
    );
  }

  // Tight cap store to verify net-delta byte accounting and in-place replacement when maxStagedFiles is full
  const tight = createIntakeStagingStore({ root, maxStagedFiles: 2, maxStagedBytes: 200 });
  try {
    const imgA = tight.stageUpload({
      rawFilename: 'alpha.png',
      contentType: 'image/png',
      bytes: Buffer.concat([VALID_PNG, Buffer.alloc(104, 0x11)]), // 120 B
    });
    const imgB = tight.stageUpload({
      rawFilename: 'beta.jpg',
      contentType: 'image/jpeg',
      bytes: Buffer.concat([VALID_JPG, Buffer.alloc(54, 0x22)]), // 60 B -> total 180 B / 200 B
    });

    // Net-delta fits (180 - 120 + 140 = 200 <= 200) AND entries.size stays 2 (== maxStagedFiles)
    const biggerA = Buffer.concat([VALID_PNG, Buffer.alloc(124, 0x33)]); // 140 B
    const replacedA = tight.replaceImageUpload({
      attachmentId: imgA.attachmentId,
      contentType: 'image/png',
      bytes: biggerA,
    });
    assert.equal(replacedA.attachmentId, imgA.attachmentId);
    assert.equal(replacedA.bytes, 140);
    assert.equal(Object.hasOwn(replacedA, 'tempPath'), false);

    // Net-delta exceeds cap (200 - 140 + 141 = 201 > 200) -> 409 staging_limit_reached, prior file intact
    const overCapA = Buffer.concat([VALID_PNG, Buffer.alloc(125, 0x44)]); // 141 B
    assert.throws(
      () => tight.replaceImageUpload({
        attachmentId: imgA.attachmentId,
        contentType: 'image/png',
        bytes: overCapA,
      }),
      (err) => err instanceof NewWorkIntakeError && err.code === 'staging_limit_reached' && err.status === 409,
    );
    assert.deepEqual(tight.readImageUpload(imgA.attachmentId).buffer, biggerA);
    assert.equal(tight.readImageUpload(imgB.attachmentId).bytes, 60);
  } finally {
    tight.dispose();
  }

  // Full replacement, extension normalization, collision suffixing, unlinking, manifest compatibility, and error preservation
  const store = createIntakeStagingStore({ root });
  try {
    const png1 = store.stageUpload({ rawFilename: 'photo.png', contentType: 'image/png', bytes: VALID_PNG });
    const jpg1 = store.stageUpload({ rawFilename: 'photo.jpg', contentType: 'image/jpeg', bytes: VALID_JPG });
    const jpegKeep = store.stageUpload({ rawFilename: 'keep.jpeg', contentType: 'image/jpeg', bytes: VALID_JPG });
    const longStem = `${'a'.repeat(76)}.jpg`; // exact 80 chars
    const longImg = store.stageUpload({ rawFilename: longStem, contentType: 'image/jpeg', bytes: VALID_JPG });
    const txt = store.stageUpload({ rawFilename: 'log.txt', contentType: 'text/plain', bytes: Buffer.from('abc\n') });

    const beforeResolve = store.resolveSubmissionAttachments([
      { kind: 'upload', attachmentId: png1.attachmentId },
      { kind: 'upload', attachmentId: jpg1.attachmentId },
    ], { includeTempPaths: true, writeManifest: false });
    const oldPngPath = /** @type {string} */ (beforeResolve.uploads[0].tempPath);
    const oldJpgPath = /** @type {string} */ (beforeResolve.uploads[1].tempPath);
    const stagedDir = path.dirname(oldPngPath);
    assert.equal(fs.existsSync(oldPngPath), true);
    assert.equal(fs.existsSync(oldJpgPath), true);

    // 1. Same-MIME PNG replacement keeps exact name (no self-collision), swaps file, unlinks old temp file
    const editedPng = Buffer.concat([VALID_PNG, Buffer.from('redacted-layer-v2')]);
    const rPng = store.replaceImageUpload({
      attachmentId: png1.attachmentId,
      contentType: 'image/png; charset=binary',
      bytes: editedPng,
    });
    assert.equal(rPng.attachmentId, png1.attachmentId);
    assert.equal(rPng.name, 'photo.png');
    assert.equal(rPng.kind, 'image');
    assert.equal(rPng.mime, 'image/png');
    assert.equal(rPng.bytes, editedPng.length);
    assert.notEqual(rPng.sha256, png1.sha256);
    assert.equal(Object.hasOwn(rPng, 'tempPath'), false);
    assert.equal(fs.existsSync(oldPngPath), false, 'superseded temp file unlinked on commit');
    assert.deepEqual(store.readImageUpload(png1.attachmentId).buffer, editedPng);

    // 2. Same-MIME .jpeg replacement preserves .jpeg extension
    const editedJpeg = Buffer.concat([VALID_JPG, Buffer.from('jpeg-v2')]);
    const rKeep = store.replaceImageUpload({
      attachmentId: jpegKeep.attachmentId,
      contentType: 'image/jpeg',
      bytes: editedJpeg,
    });
    assert.equal(rKeep.name, 'keep.jpeg');
    assert.equal(rKeep.mime, 'image/jpeg');

    // 3. Format conversion photo.jpg -> image/png collides with existing photo.png -> deterministic photo-2.png
    const convertedPng = Buffer.concat([VALID_PNG, Buffer.from('converted-from-jpg')]);
    const rJpgToPng = store.replaceImageUpload({
      attachmentId: jpg1.attachmentId,
      contentType: 'image/png',
      bytes: convertedPng,
    });
    assert.equal(rJpgToPng.attachmentId, jpg1.attachmentId);
    assert.equal(rJpgToPng.name, 'photo-2.png');
    assert.equal(rJpgToPng.mime, 'image/png');
    assert.equal(fs.existsSync(oldJpgPath), false, 'superseded jpg temp file unlinked');

    // 4. Third image with same stem converted to PNG gets deterministic photo-3.png
    const webpPhoto = store.stageUpload({ rawFilename: 'photo.webp', contentType: 'image/webp', bytes: VALID_WEBP });
    const rWebpToPng = store.replaceImageUpload({
      attachmentId: webpPhoto.attachmentId,
      contentType: 'image/png',
      bytes: VALID_PNG,
    });
    assert.equal(rWebpToPng.name, 'photo-3.png');

    // 5. Converting 80-char .jpg -> .webp truncates stem cleanly within 80-char limit, then -> .jpg works cleanly
    const rLongWebp = store.replaceImageUpload({
      attachmentId: longImg.attachmentId,
      contentType: 'image/webp',
      bytes: VALID_WEBP,
    });
    assert.equal(rLongWebp.name.endsWith('.webp'), true);
    assert.ok(rLongWebp.name.length <= ATTACHMENT_LIMITS.maxFilenameLength);

    // 6. Exact 4 MiB image succeeds; 4 MiB + 1 byte rejected with 413 file_too_large leaving prior bytes intact
    const exactMaxPng = Buffer.concat([VALID_PNG, Buffer.alloc(ATTACHMENT_LIMITS.maxImageBytes - VALID_PNG.length, 0x55)]);
    const rMax = store.replaceImageUpload({
      attachmentId: png1.attachmentId,
      contentType: 'image/png',
      bytes: exactMaxPng,
    });
    assert.equal(rMax.bytes, ATTACHMENT_LIMITS.maxImageBytes);

    const overMaxPng = Buffer.concat([VALID_PNG, Buffer.alloc(ATTACHMENT_LIMITS.maxImageBytes - VALID_PNG.length + 1, 0x66)]);
    const filesBeforeRefusals = fs.readdirSync(stagedDir).sort();
    assert.throws(
      () => store.replaceImageUpload({ attachmentId: png1.attachmentId, contentType: 'image/png', bytes: overMaxPng }),
      (err) => err instanceof NewWorkIntakeError && err.code === 'file_too_large' && err.status === 413,
    );

    // 7. Signature mismatch (forged SVG as PNG, PNG bytes as JPEG, empty buffer) -> 422 signature_mismatch
    for (const [mime, bytes] of [
      ['image/png', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')],
      ['image/jpeg', VALID_PNG],
      ['image/webp', Buffer.from('<html></html>')],
      ['image/png', Buffer.alloc(0)],
    ]) {
      assert.throws(
        () => store.replaceImageUpload({ attachmentId: png1.attachmentId, contentType: mime, bytes }),
        (err) => err instanceof NewWorkIntakeError && err.code === 'signature_mismatch' && err.status === 422,
      );
    }

    // 8. Unsupported Content-Type, text attachment, unknown ID, malformed UUID -> 415/415/404/400
    assert.throws(
      () => store.replaceImageUpload({ attachmentId: png1.attachmentId, contentType: 'image/svg+xml', bytes: VALID_PNG }),
      (err) => err instanceof NewWorkIntakeError && err.code === 'unsupported_type' && err.status === 415,
    );
    assert.throws(
      () => store.replaceImageUpload({ attachmentId: txt.attachmentId, contentType: 'image/png', bytes: VALID_PNG }),
      (err) => err instanceof NewWorkIntakeError && err.code === 'unsupported_type' && err.status === 415,
    );
    assert.throws(
      () => store.replaceImageUpload({ attachmentId: randomUUID(), contentType: 'image/png', bytes: VALID_PNG }),
      (err) => err instanceof NewWorkIntakeError && err.code === 'unknown_attachment' && err.status === 404,
    );
    assert.throws(
      () => store.replaceImageUpload({ attachmentId: 'not-a-uuid', contentType: 'image/png', bytes: VALID_PNG }),
      (err) => err instanceof NewWorkIntakeError && err.code === 'invalid_input' && err.status === 400,
    );

    // All refusals left prior staged bytes and temp directory entries 100% untouched
    assert.deepEqual(fs.readdirSync(stagedDir).sort(), filesBeforeRefusals);
    assert.equal(store.readImageUpload(png1.attachmentId).sha256, rMax.sha256);

    // 9. Replace back to small PNG and verify publisher manifest compatibility with replaced entries
    const finalPng = Buffer.concat([VALID_PNG, Buffer.from('final-annotated')]);
    const rFinal = store.replaceImageUpload({
      attachmentId: png1.attachmentId,
      contentType: 'image/png',
      bytes: finalPng,
    });
    const receiptId = randomUUID();
    const submitted = store.resolveSubmissionAttachments([
      { kind: 'upload', attachmentId: png1.attachmentId },
      { kind: 'upload', attachmentId: jpg1.attachmentId },
    ], { receiptId });
    const manifestEntries = readStagedAttachmentManifest(/** @type {string} */ (submitted.manifestPath), { workspaceRoot: root });
    assert.equal(manifestEntries.length, 2);
    assert.equal(manifestEntries[0].name, 'photo.png');
    assert.equal(manifestEntries[0].sha256, rFinal.sha256);
    assert.deepEqual(manifestEntries[0].content, finalPng);
    assert.equal(manifestEntries[1].name, 'photo-2.png');
    assert.deepEqual(manifestEntries[1].content, convertedPng);

    // 10. Temp write failure (e.g. removed tempDir) throws 503 intake_unavailable and keeps entry intact
    fs.rmSync(stagedDir, { recursive: true, force: true });
    assert.throws(
      () => store.replaceImageUpload({ attachmentId: png1.attachmentId, contentType: 'image/png', bytes: VALID_PNG }),
      (err) => err instanceof NewWorkIntakeError && err.code === 'intake_unavailable' && err.status === 503,
    );

    // 11. Disposed store -> 503 intake_unavailable
    store.dispose();
    assert.throws(
      () => store.replaceImageUpload({ attachmentId: png1.attachmentId, contentType: 'image/png', bytes: VALID_PNG }),
      (err) => err instanceof NewWorkIntakeError && err.code === 'intake_unavailable' && err.status === 503,
    );
  } finally {
    store.dispose();
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test('107 T001 writeRequest writes a private file of its own for each receipt, and dispose removes it', () => {
  const root = makeTempDir();
  const store = createIntakeStagingStore({ root });
  try {
    const receiptId = randomUUID();
    const request = { name: 'A "quoted" name', goal: 'First line\r\n\tSecond line 🙂\n' };
    const file = store.writeRequest(receiptId, request);
    assert.equal(path.basename(file), `request-${receiptId}.json`);
    assert.throws(
      () => store.writeRequest(receiptId, {}),
      (err) => err instanceof NewWorkIntakeError && err.code === 'intake_unavailable' && err.status === 503,
    );
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), request);
    if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    store.dispose();
    assert.equal(fs.existsSync(path.dirname(file)), false);
  } finally {
    store.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
