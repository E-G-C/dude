// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PACKS_PATH, readProjectPacksPath, resolvePackCatalog } from '../dude-engine/lib/pack-catalog.mjs';

const SCRIPT = fileURLToPath(new URL('./lint.mjs', import.meta.url));
const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const PACKAGED_CONFIG_REL = '.github/skills/dude-engine/config/agent-models.json';
const PACKAGED_CONFIG_BYTES = fs.readFileSync(
  fileURLToPath(new URL('../../config/agent-models.json', import.meta.url)),
);
const ENGINE_SKILL_DOCUMENT = '---\nname: dude-engine\ndescription: "Fixture engine skill."\n---\n';
/** Agent Smith's source, relative to this repository's configured pack catalog. */
const AGENT_SMITH_IN_CATALOG = ['authoring', 'agents', 'dude-pack-authoring-agent-smith.agent.md'];
const APPROVED_AGENT_SMITH_FRONTMATTER_SHA256 = 'd244e430c83596e6a0be64a09350e0ff682494e3072eb560f647921b88dd0a55';

/** @returns {string} */
function rootWithManifest() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-lint-layout-'));
  fs.mkdirSync(path.join(root, '.dude/ideas'), { recursive: true });
  write(
    root,
    '.dude/metadata/bundle-manifest.md',
    '# Bundle Manifest\n\n```json\n{"source_repo":"x","source_ref":"main","installed_ref":"main"}\n```\n',
  );
  write(root, '.dude/metadata/profile.md', profileDocument({ installed: {} }));
  write(root, '.github/skills/dude-engine/SKILL.md', ENGINE_SKILL_DOCUMENT);
  write(root, PACKAGED_CONFIG_REL, PACKAGED_CONFIG_BYTES);
  return root;
}

/** @param {Record<string, unknown>} payload @returns {string} */
function profileDocument(payload) {
  return `# Install Profile\n\n\`\`\`json\n${JSON.stringify(payload, null, 2)}\n\`\`\`\n`;
}

const PACK_SOURCES_REL = '.dude/metadata/pack-sources.md';

/** @param {string} json @returns {string} */
function packSourcesDocument(json) {
  return `# Pack Sources\n\n\`\`\`json\n${json}\n\`\`\`\n`;
}

/**
 * A valid sources document of exactly `size` bytes: the JSON block between
 * Markdown prose, padded with three-byte characters so its character count is
 * lower than its byte count.
 * @param {number} size
 * @returns {string}
 */
function packSourcesDocumentOfSize(size) {
  const head = '# Pack Sources\n\nNotes kept beside the list, \u00e9\u00e8\u00ea included.\n\n';
  const block = '```json\n{"sources":[]}\n```\n';
  const padding = size - Buffer.byteLength(head) - Buffer.byteLength(block) - 1;
  assert.ok(padding >= 0, 'the size must leave room for the document');
  return `${head}${block}\n${'\u20ac'.repeat(Math.floor(padding / 3))}${'x'.repeat(padding % 3)}`;
}

/** @returns {Record<string, unknown>} */
function canonicalProfile() {
  const artifactPath = '.github/prompts/dude-pack-demo-review.prompt.md';
  return {
    installed: {
      demo: {
        files: [artifactPath],
        source: { type: 'local', location: '/catalog' },
      },
    },
  };
}

/** @returns {Record<string, any>} */
function completePredecessorProfile() {
  const artifactPath = '.github/prompts/dude-pack-demo-review.prompt.md';
  const inventory = {
    version: 1,
    pack: 'demo',
    source: { type: 'library', location: '/catalog', ref: '' },
    manifest_sha256: '1'.repeat(64),
    artifacts: [{
      path: artifactPath,
      kind: 'prompts',
      source: 'prompts/dude-pack-demo-review.prompt.md',
      source_sha256: '2'.repeat(64),
      installed_sha256: '3'.repeat(64),
    }],
    digest: '',
  };
  inventory.digest = createHash('sha256').update(JSON.stringify({
    version: inventory.version,
    pack: inventory.pack,
    source: inventory.source,
    manifest_sha256: inventory.manifest_sha256,
    artifacts: inventory.artifacts,
  })).digest('hex');
  return {
    enabled_packs: ['demo'],
    installed: {
      demo: {
        files: [artifactPath],
        installed_at: '2026-07-13T00:00:00.000Z',
        inventory,
      },
    },
  };
}

/** @param {string} root @param {string} relPath @param {string} content */
function write(root, relPath, content) {
  const absolutePath = path.join(root, relPath);
  fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
  fs.writeFileSync(absolutePath, content);
}

/** @param {string} root @param {string} [script] */
function lint(root, script = SCRIPT) {
  const result = spawnSync(process.execPath, [script, root], { encoding: 'utf8' });
  return { code: result.status, output: `${result.stdout || ''}${result.stderr || ''}` };
}

/**
 * @param {{ slug?: string, status?: string, specPath?: string, intakeHeading?: string }} [options]
 * @returns {string}
 */
function ledger(options = {}) {
  const status = options.status || 'draft';
  const specPath = options.specPath || '';
  const intakeHeading = options.intakeHeading || 'Idea';
  return [
    '---',
    `slug: ${options.slug || 'x'}`,
    `status: ${status}`,
    `spec_path: ${specPath}`,
    '---',
    '',
    `## ${intakeHeading}`,
    '',
    'Intake body.',
    '',
    '## Coordinator Log',
    '',
  ].join('\n');
}

/** @param {string} root @param {string} number @param {string} slug */
function writeDefinedIdea(root, number, slug) {
  const feature = `${number}-${slug}`;
  const specPath = `.dude/specs/${feature}/spec.md`;
  write(root, specPath, `# Spec: ${feature}\n`);
  write(root, `.dude/ideas/${feature}.md`, ledger({ slug, status: 'defined', specPath }));
}

const TASK_BOARD_START = '<!-- dude:board:start -->';
const TASK_BOARD_NOTICE =
  '<!-- generated by @dude — do not hand-edit; regenerated on every status/define refresh -->';
const TASK_BOARD_END = '<!-- dude:board:end -->';
const TASK_CANONICAL_NOTICE =
  '<!-- canonical task units — edit task descriptions here, but let @dude mutate state glyphs -->';
const COORDINATOR_PARAGRAPH =
  '**Coordinator-only artifacts:** do not edit `## Coordinator Log`, task-state ' +
  'glyphs in `tasks.md`, fenced regions (`<!-- dude:managed:* -->`, ' +
  '`<!-- dude:board:* -->`), or `status:` / `spec_path:` frontmatter. Report ' +
  'changes back to `@dude` instead.';

/**
 * @param {{ name?: string, includeBoundary?: boolean, scopeBodies?: string[], eol?: string }} [options]
 * @returns {string}
 */
function agentDocument(options = {}) {
  const eol = options.eol || '\n';
  const lines = [
    '---',
    `name: ${options.name || 'Fixture Agent'}`,
    'description: "Agent fixture"',
    '---',
  ];
  if (options.includeBoundary !== false) lines.push('', COORDINATOR_PARAGRAPH);
  for (const scopeBody of options.scopeBodies ?? ['- Fixture responsibility.']) {
    lines.push('', '## Scope', '', ...scopeBody.split('\n'));
  }
  lines.push('', '## Boundaries', '', '- Fixture boundary.', '');
  return lines.join(eol);
}

/** @param {string} idea @returns {string} */
function ideaAudit(idea) {
  return `<!-- audit log: .dude/ideas/${idea}.md#coordinator-log -->`;
}

/**
 * @param {string} audit
 * @param {{ rendered?: boolean, body?: string }} [options]
 * @returns {string}
 */
function taskDocument(audit, options = {}) {
  const body = options.body || '';
  if (!options.rendered) return `${audit}${body ? `\n${body}` : ''}\n`;
  return [
    TASK_BOARD_START,
    TASK_BOARD_NOTICE,
    '### Ready Now',
    TASK_BOARD_END,
    TASK_CANONICAL_NOTICE,
    audit,
    body,
    '',
  ].filter((line, index, lines) => line || index === lines.length - 1).join('\n');
}

test('067 Work type: valid or absent classification values do not warn or change ledger bytes', () => {
  const root = rootWithManifest();
  try {
    const files = new Map();
    for (const [index, lines] of [
      '',
      'work_intent: create\nwork_domain: code\n',
      'work_intent: fix\nwork_domain: design\n',
      'work_intent: maintain\nwork_domain: writing\n',
      'work_intent: explore\nwork_domain: video\n',
    ].entries()) {
      const slug = `idea-${index}`;
      const relative = `.dude/ideas/${String(index + 1).padStart(3, '0')}-${slug}.md`;
      const text = ledger({ slug }).replace('---\n\n## Idea', `${lines}---\n\n## Idea`);
      write(root, relative, text);
      files.set(relative, Buffer.from(text));
    }

    const result = lint(root);

    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /0 warning\(s\), 0 failure\(s\)/);
    for (const [relative, bytes] of files) assert.deepEqual(fs.readFileSync(path.join(root, relative)), bytes);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('067 Work type: each empty or unrecognized scalar gives one warning and no failure', () => {
  for (const [key, allowed, other] of [
    ['work_intent', 'create, fix, maintain, explore', 'work_domain: code\n'],
    ['work_domain', 'code, design, writing, video', 'work_intent: fix\n'],
  ]) {
    for (const value of ['', '""', 'unknown', 'Fix']) {
      const root = rootWithManifest();
      try {
        const relative = '.dude/ideas/001-invalid.md';
        const text = ledger({ slug: 'invalid' }).replace(
          '---\n\n## Idea', `${key}: ${value}\n${other}---\n\n## Idea`,
        );
        write(root, relative, text);
        const healthy = ledger({ slug: 'healthy' });
        write(root, '.dude/ideas/002-healthy.md', healthy);

        const result = lint(root);

        assert.equal(result.code, 0, result.output);
        assert.deepEqual(result.output.split('\n').filter((line) => line.startsWith('[WARN]')), [
          `[WARN]  ${relative}  ${key} is empty or unrecognized (valid: ${allowed})`,
        ]);
        assert.match(result.output, /1 warning\(s\), 0 failure\(s\)/);
        assert.deepEqual(fs.readFileSync(path.join(root, relative)), Buffer.from(text));
        assert.deepEqual(fs.readFileSync(path.join(root, '.dude/ideas/002-healthy.md')), Buffer.from(healthy));
      } finally {
        fs.rmSync(root, { recursive: true, force: true });
      }
    }
  }
});

test('067 Work type: two invalid scalars warn once each and malformed ledgers add no classification warning', () => {
  for (const [lines, warnings, failures] of [
    ['work_intent:\nwork_domain: unknown\n', 2, 0],
    ['work_intent:\nwork_domain: [code]\n', 0, 1],
    ['work_intent:\nwork_intent: fix\n', 0, 1],
    ['work_intent:\npriority: urgent\n', 0, 1],
  ]) {
    const root = rootWithManifest();
    try {
      write(root, '.dude/ideas/001-invalid.md', ledger({ slug: 'invalid' })
        .replace('---\n\n## Idea', `${lines}---\n\n## Idea`));

      const result = lint(root);

      assert.equal(result.code, failures ? 1 : 0, result.output);
      assert.equal(result.output.split('\n').filter((line) => line.startsWith('[WARN]')).length, warnings, result.output);
      assert.match(result.output, new RegExp(`${warnings} warning\\(s\\), ${failures} failure\\(s\\)`));
      if (failures) assert.match(result.output, /FEATURE_FRONTMATTER_MALFORMED/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('lint accepts canonical draft and defined ideas and reports idea counts', () => {
  const root = rootWithManifest();
  try {
    write(root, '.dude/specs/002-x/spec.md', '# Spec\n');
    write(
      root,
      '.dude/ideas/001-draft.md',
      '---\nslug: draft\nstatus: draft\nspec_path:\n---\n\n## Idea\n\nDraft.\n\n## Coordinator Log\n',
    );
    write(
      root,
      '.dude/ideas/002-x.md',
      '---\nslug: x\nstatus: defined\nspec_path: .dude/specs/002-x/spec.md\n---\n\n## Idea\n\nDefined.\n\n## Coordinator Log\n',
    );
    write(root, '.dude/state/task-state.json', '{".dude/specs/002-x/tasks.md":{"glyphs":{},"updated_at":"2026-01-01T00:00:00.000Z"}}\n');
    const result = lint(root);
    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /Scanned: 2 idea\(s\)/);
    assert.match(result.output, /0 warning\(s\), 0 failure\(s\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint accepts exact agent and skill frontmatter under LF and CRLF', () => {
  const root = rootWithManifest();
  try {
    // Arrange
    write(
      root,
      '.github/agents/dude-local-lf.agent.md',
      agentDocument({ name: 'LF Agent' }),
    );
    write(
      root,
      '.github/agents/dude-local-crlf.agent.md',
      agentDocument({ name: 'CRLF Agent', eol: '\r\n' }),
    );
    write(
      root,
      '.github/skills/dude-local-lf-skill/SKILL.md',
      '---\nname: dude-local-lf-skill\ndescription: "LF skill"\n---\nLF body.\n',
    );
    write(
      root,
      '.github/skills/dude-local-release-notes/SKILL.md',
      [
        '---',
        '# preserved source metadata comment',
        'name: dude-local-release-notes',
        'description: "Rewritten CRLF skill"',
        '---',
        'CRLF body remains unchanged.',
        '',
      ].join('\r\n'),
    );

    // Act
    const result = lint(root);

    // Assert
    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /0 warning\(s\), 0 failure\(s\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint excludes roster references in every node_modules subtree but reports a sibling orphan', () => {
  const root = rootWithManifest();
  try {
    // Arrange
    write(root, '.github/node_modules/direct-dependency/README.md', '# @direct-dependency\n');
    write(
      root,
      '.github/extensions/extension-name/node_modules/@napi-rs/canvas/README.md',
      '# @napi-rs/canvas\n',
    );
    write(root, '.github/extensions/extension-name/README.md', '# @real-orphan\n');

    // Act
    const result = lint(root);

    // Assert
    assert.equal(result.code, 1, result.output);
    assert.match(
      result.output,
      /orphan @real-orphan reference in \.github\/extensions\/extension-name\/README\.md/,
    );
    assert.doesNotMatch(result.output, /@direct-dependency/);
    assert.doesNotMatch(result.output, /@napi-rs/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint accepts a non-exempt direct agent with one non-empty Scope and coordinator boundary', () => {
  const root = rootWithManifest();
  try {
    write(root, '.github/agents/dude-local-canonical.agent.md', agentDocument());

    const result = lint(root);

    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /0 warning\(s\), 0 failure\(s\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint rejects a non-exempt direct agent with no Scope section', () => {
  const root = rootWithManifest();
  try {
    write(
      root,
      '.github/agents/dude-local-missing-scope.agent.md',
      agentDocument({ scopeBodies: [] }),
    );

    const result = lint(root);

    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /missing exact level-2 '## Scope' section/);
    assert.doesNotMatch(result.output, /missing '\*\*Coordinator-only artifacts:\*\*' boundary block/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint rejects duplicate Scope sections in a non-exempt direct agent', () => {
  const root = rootWithManifest();
  try {
    write(
      root,
      '.github/agents/dude-local-duplicate-scope.agent.md',
      agentDocument({ scopeBodies: ['- First responsibility.', '- Second responsibility.'] }),
    );

    const result = lint(root);

    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /duplicate level-2 '## Scope' sections \(found 2; expected exactly one\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint rejects a whitespace-only Scope section before the next level-2 heading', () => {
  const root = rootWithManifest();
  try {
    write(
      root,
      '.github/agents/dude-local-empty-scope.agent.md',
      agentDocument({ scopeBodies: [' \t'] }),
    );

    const result = lint(root);

    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /empty '## Scope' section/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint treats one-to-three-space level-2 headings as Scope terminators', () => {
  for (const indentation of [1, 2, 3]) {
    const root = rootWithManifest();
    try {
      const boundary = `${' '.repeat(indentation)}## Boundaries`;
      write(
        root,
        '.github/agents/dude-local-indented-boundary.agent.md',
        agentDocument({ scopeBodies: [''] }).replace('\n## Boundaries\n', `\n${boundary}\n`),
      );

      const result = lint(root);

      assert.equal(result.code, 1, `${indentation}-space heading\n${result.output}`);
      assert.match(result.output, /empty '## Scope' section/, `${indentation}-space heading`);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('lint rejects duplicate Scope sections indented one to three spaces', () => {
  for (const indentation of [1, 2, 3]) {
    const root = rootWithManifest();
    try {
      const secondScope = `${' '.repeat(indentation)}## Scope \t`;
      write(
        root,
        '.github/agents/dude-local-indented-duplicate.agent.md',
        agentDocument({ scopeBodies: ['- First responsibility.'] }).replace(
          '\n## Boundaries\n',
          `\n${secondScope}\n\n- Second responsibility.\n\n## Boundaries\n`,
        ),
      );

      const result = lint(root);

      assert.equal(result.code, 1, `${indentation}-space heading\n${result.output}`);
      assert.match(
        result.output,
        /duplicate level-2 '## Scope' sections \(found 2; expected exactly one\)/,
        `${indentation}-space heading`,
      );
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('lint ignores indented Scope headings inside matching backtick and tilde fences', () => {
  const root = rootWithManifest();
  try {
    write(
      root,
      '.github/agents/dude-local-fenced-scope.agent.md',
      agentDocument({
        scopeBodies: [[
          '- Real responsibility.',
          ' ```md',
          ' ## Scope',
          '   ```',
          '  ~~~~md',
          '   ## Scope',
          ' ~~~~',
        ].join('\n')],
      }),
    );

    const result = lint(root);

    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /0 warning\(s\), 0 failure\(s\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint does not recognize four-space-indented or level-3 Scope headings', () => {
  for (const heading of ['    ## Scope', '### Scope']) {
    const root = rootWithManifest();
    try {
      write(
        root,
        '.github/agents/dude-local-noncanonical-scope.agent.md',
        agentDocument({ scopeBodies: [] }).replace(
          '\n## Boundaries\n',
          `\n${heading}\n\n- Fake responsibility.\n\n## Boundaries\n`,
        ),
      );

      const result = lint(root);

      assert.equal(result.code, 1, `${heading}\n${result.output}`);
      assert.match(result.output, /missing exact level-2 '## Scope' section/, heading);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('lint keeps four-space-indented heading text as nonempty Scope content', () => {
  const root = rootWithManifest();
  try {
    write(
      root,
      '.github/agents/dude-local-indented-content.agent.md',
      agentDocument({ scopeBodies: ['    ## Boundaries'] }),
    );

    const result = lint(root);

    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /0 warning\(s\), 0 failure\(s\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint retains the coordinator-boundary requirement for non-exempt direct agents', () => {
  const root = rootWithManifest();
  try {
    write(
      root,
      '.github/agents/dude-local-missing-boundary.agent.md',
      agentDocument({ includeBoundary: false }),
    );

    const result = lint(root);

    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /missing '\*\*Coordinator-only artifacts:\*\*' boundary block/);
    assert.doesNotMatch(result.output, /(?:missing|duplicate|empty).*'## Scope'/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint exempts Dude from Scope and boundary while requiring Scope on boundary-exempt Spec Lead', () => {
  const root = rootWithManifest();
  try {
    write(
      root,
      '.github/agents/dude.agent.md',
      agentDocument({ name: 'Dude', includeBoundary: false, scopeBodies: [] }),
    );
    write(
      root,
      '.github/agents/dude-spec-lead.agent.md',
      agentDocument({ name: 'Spec Lead', includeBoundary: false }),
    );

    const accepted = lint(root);
    assert.equal(accepted.code, 0, accepted.output);

    write(
      root,
      '.github/agents/dude-spec-lead.agent.md',
      agentDocument({ name: 'Spec Lead', includeBoundary: false, scopeBodies: [] }),
    );
    const rejected = lint(root);

    assert.equal(rejected.code, 1, rejected.output);
    assert.match(
      rejected.output,
      /\.github\/agents\/dude-spec-lead\.agent\.md  missing exact level-2 '## Scope' section/,
    );
    assert.doesNotMatch(rejected.output, /missing '\*\*Coordinator-only artifacts:\*\*' boundary block/);
    assert.doesNotMatch(rejected.output, /dude\.agent\.md  .*'## Scope'/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint rejects malformed delimiters and bare CR for agents and skills', () => {
  const cases = [
    {
      name: 'agent malformed opener',
      relPath: '.github/agents/dude-local-bad.agent.md',
      content: `--- # metadata\nname: Bad Agent\ndescription: "Bad opener"\n---\n${COORDINATOR_PARAGRAPH}\n`,
    },
    {
      name: 'agent malformed closer',
      relPath: '.github/agents/dude-local-bad.agent.md',
      content: `---\nname: Bad Agent\ndescription: "Bad closer"\n ---\n${COORDINATOR_PARAGRAPH}\n`,
    },
    {
      name: 'agent malformed closer before later exact closer',
      relPath: '.github/agents/dude-local-bad.agent.md',
      content: `---\nname: Bad Agent\ndescription: "Bad closer"\n--- # metadata\nignored: metadata\n---\n${COORDINATOR_PARAGRAPH}\n`,
    },
    {
      name: 'agent bare CR',
      relPath: '.github/agents/dude-local-bad.agent.md',
      content: `---\rname: Bad Agent\rdescription: "Bare CR"\r---\r${COORDINATOR_PARAGRAPH}\r`,
    },
    {
      name: 'skill malformed opener',
      relPath: '.github/skills/dude-local-bad/SKILL.md',
      content: '--- # metadata\nname: dude-local-bad\ndescription: "Bad opener"\n---\nBody.\n',
    },
    {
      name: 'skill malformed closer',
      relPath: '.github/skills/dude-local-bad/SKILL.md',
      content: '---\nname: dude-local-bad\ndescription: "Bad closer"\n ---\nBody.\n',
    },
    {
      name: 'skill malformed closer before later exact closer',
      relPath: '.github/skills/dude-local-bad/SKILL.md',
      content: '---\nname: dude-local-bad\ndescription: "Bad closer"\n----\nignored: metadata\n---\nBody.\n',
    },
    {
      name: 'skill bare CR',
      relPath: '.github/skills/dude-local-bad/SKILL.md',
      content: '---\rname: dude-local-bad\rdescription: "Bare CR"\r---\rBody.\r',
    },
  ];

  for (const fixture of cases) {
    const root = rootWithManifest();
    try {
      // Arrange
      write(root, fixture.relPath, fixture.content);

      // Act
      const result = lint(root);

      // Assert
      assert.equal(result.code, 1, `${fixture.name}\n${result.output}`);
      assert.match(
        result.output,
        new RegExp(fixture.relPath.replaceAll('.', '\\.')),
        fixture.name,
      );
      assert.match(result.output, /missing or malformed YAML frontmatter/, fixture.name);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('lint preserves namespaced skill name equality after frontmatter parsing', () => {
  const root = rootWithManifest();
  try {
    // Arrange
    write(
      root,
      '.github/skills/dude-local-release-notes/SKILL.md',
      '---\r\nname: dude-pack-release-notes\r\ndescription: "Mismatched namespace"\r\n---\r\nBody.\r\n',
    );

    // Act
    const result = lint(root);

    // Assert
    assert.equal(result.code, 1, result.output);
    assert.match(
      result.output,
      /frontmatter name 'dude-pack-release-notes' must match directory 'dude-local-release-notes'/,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint rejects skill frontmatter with a missing or empty description', () => {
  const cases = [
    {
      name: 'no description key',
      content: '---\nname: dude-local-undescribed\n---\nBody.\n',
    },
    {
      name: 'empty description value before the frontmatter terminator',
      content: '---\nname: dude-local-undescribed\ndescription:\n---\nBody.\n',
    },
    {
      name: 'whitespace-only description value',
      content: '---\nname: dude-local-undescribed\ndescription: "   "\n---\nBody.\n',
    },
    {
      name: 'empty description value followed by another key',
      content: '---\ndescription:\nname: dude-local-undescribed\n---\nBody.\n',
    },
    {
      name: 'empty description value followed by a nested key',
      content: '---\nname: dude-local-undescribed\ndescription:\n  short: nested\n---\nBody.\n',
    },
  ];

  for (const fixture of cases) {
    const root = rootWithManifest();
    try {
      // Arrange
      write(root, '.github/skills/dude-local-undescribed/SKILL.md', fixture.content);

      // Act
      const result = lint(root);

      // Assert
      assert.equal(result.code, 1, `${fixture.name}\n${result.output}`);
      assert.match(
        result.output,
        /\.github\/skills\/dude-local-undescribed\/SKILL\.md {2}frontmatter is missing 'description:'/,
        fixture.name,
      );
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('lint accepts a skill description written as a multi-line plain scalar', () => {
  const root = rootWithManifest();
  try {
    // Arrange
    write(
      root,
      '.github/skills/dude-local-multiline/SKILL.md',
      [
        '---',
        'name: dude-local-multiline',
        'description:',
        '  Apply the local convention to internal pages. USE WHEN the user says',
        '  "apply the local convention". DO NOT USE FOR external material.',
        '---',
        'Body.',
        '',
      ].join('\n'),
    );

    // Act
    const result = lint(root);

    // Assert
    assert.equal(result.code, 0, result.output);
    assert.doesNotMatch(result.output, /frontmatter is missing 'description:'/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint accepts quoted canonical scalars and CRLF frontmatter consistently', () => {
  const root = rootWithManifest();
  try {
    write(root, '.dude/specs/001-x/spec.md', '# Spec\r\n');
    write(
      root,
      '.dude/ideas/001-x.md',
      '---\r\nslug: x\r\nstatus: "defined"\r\nspec_path: \'.dude/specs/001-x/spec.md\'\r\n---\r\n\r\n## Idea\r\n\r\nQuoted.\r\n\r\n## Coordinator Log\r\n',
    );

    const result = lint(root);

    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /Scanned: 1 idea\(s\)/);
    assert.match(result.output, /0 warning\(s\), 0 failure\(s\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint rejects invalid status and malformed or duplicate idea frontmatter', () => {
  const invalidStatusRoot = rootWithManifest();
  const duplicateRoot = rootWithManifest();
  const danglingRoot = rootWithManifest();
  try {
    write(
      invalidStatusRoot,
      '.dude/ideas/001-x.md',
      '---\nslug: x\nstatus: ready\nspec_path:\n---\n\n## Idea\n\nInvalid.\n\n## Coordinator Log\n',
    );
    const invalidStatus = lint(invalidStatusRoot);
    assert.equal(invalidStatus.code, 1, invalidStatus.output);
    assert.match(invalidStatus.output, /invalid status 'ready' \(valid: draft, defined, resolved\)/);

    write(duplicateRoot, '.dude/specs/001-x/spec.md', '# Spec\n');
    write(
      duplicateRoot,
      '.dude/ideas/001-x.md',
      '---\nslug: x\nstatus: defined\nspec_path: .dude/specs/001-x/spec.md\nspec_path: .dude/specs/001-x/spec.md\n---\n\n## Idea\n\nDuplicate.\n\n## Coordinator Log\n',
    );
    const duplicate = lint(duplicateRoot);
    assert.equal(duplicate.code, 1, duplicate.output);
    assert.match(duplicate.output, /duplicate frontmatter key 'spec_path'/);

    write(
      danglingRoot,
      '.dude/ideas/001-x.md',
      '---\nslug: x\nstatus: defined\nspec_path: .dude/specs/001-x/spec.md\n\n## Idea\n\nDangling.\n\n## Coordinator Log\n',
    );
    const dangling = lint(danglingRoot);
    assert.equal(dangling.code, 1, dangling.output);
    assert.match(dangling.output, /frontmatter closing delimiter/);
  } finally {
    fs.rmSync(invalidStatusRoot, { recursive: true, force: true });
    fs.rmSync(duplicateRoot, { recursive: true, force: true });
    fs.rmSync(danglingRoot, { recursive: true, force: true });
  }
});

test('lint rejects Windows-style traversal in canonical spec identity', () => {
  const root = rootWithManifest();
  try {
    write(
      root,
      '.dude/ideas/001-x.md',
      '---\nslug: x\nstatus: defined\nspec_path: .dude/specs/..\\outside/spec.md\n---\n\n## Idea\n\nUnsafe.\n\n## Coordinator Log\n',
    );
    const result = lint(root);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /spec_path.*must point at/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint strictly rejects missing delimiters and malformed quoted idea frontmatter', () => {
  const cases = [
    {
      name: 'missing opening delimiter',
      content: 'status: draft\nspec_path:\n---\n\n## Idea\n\nBody.\n\n## Coordinator Log\n',
      expected: /frontmatter opening delimiter is missing or malformed/,
    },
    {
      name: 'missing closing delimiter',
      content: '---\nstatus: draft\nspec_path:\n\n## Idea\n\nBody.\n\n## Coordinator Log\n',
      expected: /frontmatter closing delimiter is missing or malformed/,
    },
    {
      name: 'malformed quoted scalar',
      content: '---\nstatus: "draft\nspec_path:\n---\n\n## Idea\n\nBody.\n\n## Coordinator Log\n',
      expected: /frontmatter key 'status' has a malformed quoted scalar/,
    },
  ];

  for (const fixture of cases) {
    const root = rootWithManifest();
    try {
      write(root, '.dude/ideas/001-x.md', fixture.content);
      const result = lint(root);
      assert.equal(result.code, 1, `${fixture.name}\n${result.output}`);
      assert.match(result.output, fixture.expected, fixture.name);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('lint rejects dangling, non-file, and symbolic-link canonical spec targets', { skip: process.platform === 'win32' }, () => {
  const danglingRoot = rootWithManifest();
  const directoryRoot = rootWithManifest();
  const symlinkRoot = rootWithManifest();
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-lint-outside-'));
  try {
    write(
      danglingRoot,
      '.dude/ideas/001-x.md',
      ledger({ status: 'defined', specPath: '.dude/specs/001-x/spec.md' }),
    );
    const dangling = lint(danglingRoot);
    assert.equal(dangling.code, 1, dangling.output);
    assert.match(dangling.output, /spec identity target does not exist/);

    fs.mkdirSync(path.join(directoryRoot, '.dude/specs/001-x/spec.md'), { recursive: true });
    write(
      directoryRoot,
      '.dude/ideas/001-x.md',
      ledger({ status: 'defined', specPath: '.dude/specs/001-x/spec.md' }),
    );
    const directory = lint(directoryRoot);
    assert.equal(directory.code, 1, directory.output);
    assert.match(directory.output, /spec identity target is not a regular file/);

    write(outside, 'spec.md', '# Outside\n');
    fs.mkdirSync(path.join(symlinkRoot, '.dude/specs/001-x'), { recursive: true });
    fs.symlinkSync(path.join(outside, 'spec.md'), path.join(symlinkRoot, '.dude/specs/001-x/spec.md'));
    write(
      symlinkRoot,
      '.dude/ideas/001-x.md',
      ledger({ status: 'defined', specPath: '.dude/specs/001-x/spec.md' }),
    );
    const symlink = lint(symlinkRoot);
    assert.equal(symlink.code, 1, symlink.output);
    assert.match(symlink.output, /spec identity contains symbolic link/);
  } finally {
    fs.rmSync(danglingRoot, { recursive: true, force: true });
    fs.rmSync(directoryRoot, { recursive: true, force: true });
    fs.rmSync(symlinkRoot, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('lint rejects malformed non-empty canonical draft spec_path values', () => {
  const cases = [
    { name: 'Windows traversal', specPath: '.dude/specs/..\\outside/spec.md' },
    { name: 'arbitrary path', specPath: 'nope' },
  ];
  const results = [];

  for (const fixture of cases) {
    const root = rootWithManifest();
    try {
      write(root, '.dude/ideas/001-x.md', ledger({ status: 'draft', specPath: fixture.specPath }));
      results.push({ ...fixture, ...lint(root) });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }

  assert.deepEqual(
    results.map((result) => result.code),
    [1, 1],
    results.map((result) => `${result.name}:\n${result.output}`).join('\n'),
  );
  for (const result of results) {
    assert.match(result.output, /\.dude\/ideas\/001-x\.md/, result.name);
    assert.ok(result.output.includes(`spec_path '${result.specPath}'`), result.output);
    assert.match(result.output, /spec_path.*must point at \.dude\/specs\/<NNN>-<slug>\/spec\.md/, result.name);
  }
});

test('lint validates canonical draft spec_path targets without granting ownership', () => {
  const missingRoot = rootWithManifest();
  const existingRoot = rootWithManifest();
  const packageRoot = rootWithManifest();
  const specPath = '.dude/specs/001-x/spec.md';
  try {
    write(missingRoot, '.dude/ideas/001-x.md', ledger({ status: 'draft', specPath }));

    write(existingRoot, specPath, '# Spec\n');
    write(existingRoot, '.dude/ideas/001-x.md', ledger({ status: 'draft', specPath }));

    write(packageRoot, specPath, '# Spec\n');
    write(packageRoot, '.dude/ideas/001-x.md', ledger({ status: 'draft', specPath }));
    write(packageRoot, '.dude/specs/001-x/tasks.md', taskDocument(ideaAudit('001-x')));

    const missing = lint(missingRoot);
    const existing = lint(existingRoot);
    const taskPackage = lint(packageRoot);

    // FR-029 (T034): a draft ledger must not carry a resolvable spec_path. The
    // inventory now emits FEATURE_DRAFT_SPEC_PATH and lint fails instead of
    // tolerating a draft whose canonical spec_path target already exists.
    assert.equal(existing.code, 1, existing.output);
    assert.match(existing.output, /\.dude\/ideas\/001-x\.md.*\[FEATURE_DRAFT_SPEC_PATH\]/);

    assert.equal(taskPackage.code, 1, taskPackage.output);
    assert.match(taskPackage.output, /package \.dude\/specs\/001-x\/spec\.md has no defined idea owner/);
    assert.match(taskPackage.output, /breadcrumb target \.dude\/ideas\/001-x\.md/);

    assert.equal(missing.code, 1, missing.output);
    assert.match(missing.output, /\.dude\/ideas\/001-x\.md.*spec_path '\.dude\/specs\/001-x\/spec\.md'/);
    assert.match(missing.output, /unsafe or unresolved.*spec identity target does not exist/);
  } finally {
    fs.rmSync(missingRoot, { recursive: true, force: true });
    fs.rmSync(existingRoot, { recursive: true, force: true });
    fs.rmSync(packageRoot, { recursive: true, force: true });
  }
});

test('lint accepts an empty draft spec_path in a canonical idea', () => {
  const root = rootWithManifest();
  try {
    write(root, '.dude/ideas/001-x.md', ledger({ status: 'draft' }));

    const result = lint(root);

    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /0 warning\(s\), 0 failure\(s\)/);
    assert.doesNotMatch(result.output, /spec_path.*(?:must point at|unsafe or unresolved)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint delegates exact package-less resolved lifecycle validation to the feature inventory', () => {
  const validRoot = rootWithManifest();
  const cases = [
    {
      name: 'nonempty canonical owner claim',
      content: ledger({ slug: 'resolved', status: 'resolved', specPath: '.dude/specs/001-x/spec.md' }),
      prepare(root) {
        write(root, '.dude/specs/001-x/spec.md', '# Spec\n');
      },
      expected: /FEATURE_RESOLVED_SPEC_PATH/,
    },
    {
      name: 'malformed nonempty path',
      content: ledger({ status: 'resolved', specPath: 'not-a-canonical-spec-path' }),
      expected: /FEATURE_RESOLVED_SPEC_PATH/,
    },
    {
      name: 'non-exact quoted status',
      content: ledger({ status: '"resolved"' }),
      expected: /FEATURE_STATUS_INVALID/,
    },
    {
      name: 'malformed frontmatter',
      content: '---\nstatus: resolved\nstatus: resolved\nspec_path:\n---\n\n## Idea\n\nBody.\n\n## Coordinator Log\n',
      expected: /FEATURE_FRONTMATTER_MALFORMED/,
    },
  ];
  const invalidRoots = cases.map(() => rootWithManifest());
  try {
    // Arrange
    write(validRoot, '.dude/ideas/001-resolved.md', ledger({ slug: 'resolved', status: 'resolved' }));
    for (const [index, fixture] of cases.entries()) {
      fixture.prepare?.(invalidRoots[index]);
      write(invalidRoots[index], '.dude/ideas/001-resolved.md', fixture.content);
    }

    // Act
    const valid = lint(validRoot);
    const invalid = cases.map((fixture, index) => ({
      ...fixture,
      result: lint(invalidRoots[index]),
    }));

    // Assert
    assert.equal(valid.code, 0, valid.output);
    assert.match(valid.output, /0 warning\(s\), 0 failure\(s\)/);
    for (const fixture of invalid) {
      assert.equal(fixture.result.code, 1, `${fixture.name}\n${fixture.result.output}`);
      assert.match(fixture.result.output, fixture.expected, fixture.name);
      assert.match(fixture.result.output, /\.dude\/ideas\/001-resolved\.md/, fixture.name);
    }
    assert.match(
      invalid[0].result.output,
      /status: resolved requires an empty spec_path:/,
      invalid[0].name,
    );
  } finally {
    fs.rmSync(validRoot, { recursive: true, force: true });
    for (const root of invalidRoots) fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint preserves defined spec_path requirements and valid ownership', () => {
  const emptyRoot = rootWithManifest();
  const invalidRoot = rootWithManifest();
  const validRoot = rootWithManifest();
  try {
    write(emptyRoot, '.dude/ideas/001-x.md', ledger({ status: 'defined' }));

    write(invalidRoot, '.dude/specs/001-x/spec.md', '# Spec\n');
    write(invalidRoot, '.dude/ideas/001-x.md', ledger({ status: 'defined', specPath: 'nope' }));
    write(invalidRoot, '.dude/specs/001-x/tasks.md', taskDocument(ideaAudit('001-x')));

    writeDefinedIdea(validRoot, '001', 'x');
    write(validRoot, '.dude/specs/001-x/tasks.md', taskDocument(ideaAudit('001-x')));

    const empty = lint(emptyRoot);
    const invalid = lint(invalidRoot);
    const valid = lint(validRoot);

    assert.equal(empty.code, 1, empty.output);
    assert.match(empty.output, /status: defined but spec_path is missing/);

    assert.equal(invalid.code, 1, invalid.output);
    assert.match(invalid.output, /spec_path 'nope' must point at/);
    assert.match(invalid.output, /package \.dude\/specs\/001-x\/spec\.md has no defined idea owner/);

    assert.equal(valid.code, 0, valid.output);
    assert.match(valid.output, /0 warning\(s\), 0 failure\(s\)/);
    assert.doesNotMatch(valid.output, /no defined idea owner|duplicate defined idea owners/);
  } finally {
    fs.rmSync(emptyRoot, { recursive: true, force: true });
    fs.rmSync(invalidRoot, { recursive: true, force: true });
    fs.rmSync(validRoot, { recursive: true, force: true });
  }
});

test('lint counts only real idea headings outside backtick and tilde fences', () => {
  const root = rootWithManifest();
  try {
    write(
      root,
      '.dude/ideas/001-x.md',
      [
        '---',
        'slug: x',
        'status: draft',
        'spec_path:',
        '---',
        '',
        '```md',
        '## Idea',
        '## User Draft',
        '## Coordinator Log',
        '```',
        '',
        '~~~md',
        '## Idea',
        '## User Draft',
        '## Coordinator Log',
        '~~~',
        '',
        '## Idea',
        '',
        'Real idea.',
        '',
        '## Coordinator Log',
        '',
      ].join('\n'),
    );

    const result = lint(root);
    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /Scanned: 1 idea\(s\)/);
    assert.match(result.output, /0 warning\(s\), 0 failure\(s\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint rejects missing, duplicate, noncanonical, mixed, and fake-only canonical headings', () => {
  const cases = [
    {
      name: 'missing idea',
      body: '## Coordinator Log\n',
      expected: /missing real '## Idea'/,
    },
    {
      name: 'duplicate idea',
      body: '## Idea\n\n## Idea\n\n## Coordinator Log\n',
      expected: /duplicate real '## Idea'/,
    },
    {
      name: 'noncanonical User Draft',
      body: '## User Draft\n\n## Coordinator Log\n',
      expected: /canonical ideas must not contain the noncanonical '## User Draft'/,
    },
    {
      name: 'mixed headings',
      body: '## Idea\n\n## User Draft\n\n## Coordinator Log\n',
      expected: /canonical ideas must not contain the noncanonical '## User Draft'/,
    },
    {
      name: 'fake-only headings',
      body: '```md\n## Idea\n## Coordinator Log\n```\n\n~~~md\n## Idea\n## Coordinator Log\n~~~\n',
      expected: /missing real '## Idea'.*outside fenced blocks/,
    },
    {
      name: 'missing Coordinator Log',
      body: '## Idea\n',
      expected: /missing real '## Coordinator Log'/,
    },
    {
      name: 'duplicate Coordinator Log',
      body: '## Idea\n\n## Coordinator Log\n\n## Coordinator Log\n',
      expected: /duplicate real '## Coordinator Log'/,
    },
  ];

  for (const fixture of cases) {
    const root = rootWithManifest();
    try {
      write(
        root,
        '.dude/ideas/001-x.md',
        `---\nslug: x\nstatus: draft\nspec_path:\n---\n\n${fixture.body}`,
      );
      const result = lint(root);
      assert.equal(result.code, 1, `${fixture.name}\n${result.output}`);
      assert.match(result.output, fixture.expected, fixture.name);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('lint accepts ordered managed fences and rejects unbalanced or misordered fences', () => {
  const validRoot = rootWithManifest();
  const unbalancedRoot = rootWithManifest();
  const misorderedRoot = rootWithManifest();
  try {
    write(
      validRoot,
      '.dude/ideas/001-x.md',
      `${ledger()}\n<!-- dude:managed:start -->\nManaged.\n<!-- dude:managed:end -->\n`,
    );
    const valid = lint(validRoot);
    assert.equal(valid.code, 0, valid.output);

    write(
      unbalancedRoot,
      '.dude/ideas/001-x.md',
      `${ledger()}\n<!-- dude:managed:start -->\n`,
    );
    const unbalanced = lint(unbalancedRoot);
    assert.equal(unbalanced.code, 1, unbalanced.output);
    assert.match(unbalanced.output, /unbalanced managed fences \(1 start \/ 0 end\)/);

    write(
      misorderedRoot,
      '.dude/ideas/001-x.md',
      `${ledger()}\n<!-- dude:managed:end -->\n<!-- dude:managed:start -->\n`,
    );
    const misordered = lint(misorderedRoot);
    assert.equal(misordered.code, 1, misordered.output);
    assert.match(misordered.output, /managed fence: end fence at line .* with no matching start/);
    assert.match(misordered.output, /managed fence: unclosed start fence opened at line/);
  } finally {
    fs.rmSync(validRoot, { recursive: true, force: true });
    fs.rmSync(unbalancedRoot, { recursive: true, force: true });
    fs.rmSync(misorderedRoot, { recursive: true, force: true });
  }
});

test('lint rejects nested directories and non-Markdown files in canonical ideas', () => {
  const root = rootWithManifest();
  try {
    write(root, '.dude/ideas/nested/x.md', ledger());
    write(root, '.dude/ideas/readme.txt', 'not an idea ledger\n');

    const result = lint(root);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /\.dude\/ideas\/nested.*unsupported nested directory in canonical ideas/);
    assert.match(result.output, /\.dude\/ideas\/readme\.txt.*unsupported non-Markdown file in canonical ideas/);
    assert.match(result.output, /Scanned: 0 idea\(s\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint rejects symbolic links in canonical ideas without reading their targets', { skip: process.platform === 'win32' }, () => {
  const root = rootWithManifest();
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-lint-outside-'));
  try {
    write(outside, 'secret.md', 'SECRET_SENTINEL\n');
    fs.mkdirSync(path.join(root, '.dude/ideas'), { recursive: true });
    fs.symlinkSync(path.join(outside, 'secret.md'), path.join(root, '.dude/ideas/001-link.md'));

    const result = lint(root);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /\.dude\/ideas\/001-link\.md.*unsupported symbolic link in canonical ideas/);
    assert.doesNotMatch(result.output, /SECRET_SENTINEL/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('lint rejects FIFO entries in canonical ideas as non-regular', { skip: process.platform === 'win32' }, (context) => {
  const root = rootWithManifest();
  try {
    fs.mkdirSync(path.join(root, '.dude/ideas'), { recursive: true });
    const fifoPath = path.join(root, '.dude/ideas/001-pipe.md');
    const created = spawnSync('mkfifo', [fifoPath], { encoding: 'utf8' });
    if (created.status !== 0) {
      context.skip(`mkfifo unavailable: ${created.stderr || created.error || 'unknown error'}`);
      return;
    }

    const result = lint(root);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /\.dude\/ideas\/001-pipe\.md.*unsupported non-regular entry in canonical ideas/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint rejects symbolic-link workspace, .dude, and ideas roots without traversal', { skip: process.platform === 'win32' }, () => {
  const actualRoot = rootWithManifest();
  const aliasParent = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-lint-alias-'));
  const dudeParent = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-lint-dude-link-'));
  const ideasRoot = rootWithManifest();
  const ideasOutside = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-lint-ideas-link-'));
  try {
    write(actualRoot, '.dude/ideas/secret.md', 'ROOT_SECRET_SENTINEL\n');
    const alias = path.join(aliasParent, 'workspace');
    fs.symlinkSync(actualRoot, alias, 'dir');
    const rootResult = lint(alias);
    assert.equal(rootResult.code, 1, rootResult.output);
    assert.match(rootResult.output, /workspace root is unsafe because it is a symbolic link/);
    assert.doesNotMatch(rootResult.output, /ROOT_SECRET_SENTINEL|secret\.md/);

    const dudeRoot = path.join(dudeParent, 'workspace');
    const dudeOutside = path.join(dudeParent, 'outside-dude');
    fs.mkdirSync(dudeRoot, { recursive: true });
    write(
      dudeParent,
      'outside-dude/metadata/bundle-manifest.md',
      '# Bundle Manifest\n\n```json\n{"source_repo":"x","source_ref":"main","installed_ref":"main"}\n```\n',
    );
    write(dudeParent, 'outside-dude/ideas/secret.md', 'DUDE_SECRET_SENTINEL\n');
    fs.symlinkSync(dudeOutside, path.join(dudeRoot, '.dude'), 'dir');
    const dudeResult = lint(dudeRoot);
    assert.equal(dudeResult.code, 1, dudeResult.output);
    assert.match(dudeResult.output, /unsafe canonical inventory root or ancestor '\.dude' is a symbolic link/);
    assert.doesNotMatch(dudeResult.output, /DUDE_SECRET_SENTINEL|secret\.md/);

    write(ideasOutside, 'secret.md', 'IDEAS_SECRET_SENTINEL\n');
    fs.rmSync(path.join(ideasRoot, '.dude/ideas'), { recursive: true, force: true });
    fs.symlinkSync(ideasOutside, path.join(ideasRoot, '.dude/ideas'), 'dir');
    const ideasResult = lint(ideasRoot);
    assert.equal(ideasResult.code, 1, ideasResult.output);
    assert.match(ideasResult.output, /unsafe canonical inventory root or ancestor '\.dude\/ideas' is a symbolic link/);
    assert.doesNotMatch(ideasResult.output, /IDEAS_SECRET_SENTINEL|secret\.md/);
  } finally {
    fs.rmSync(actualRoot, { recursive: true, force: true });
    fs.rmSync(aliasParent, { recursive: true, force: true });
    fs.rmSync(dudeParent, { recursive: true, force: true });
    fs.rmSync(ideasRoot, { recursive: true, force: true });
    fs.rmSync(ideasOutside, { recursive: true, force: true });
  }
});

test('lint rejects symbolic-link workspace root without any downstream traversal', { skip: process.platform === 'win32' }, () => {
  const aliasParent = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-lint-root-halt-'));
  const target = path.join(aliasParent, 'target');
  try {
    // Pack every downstream parser's target with malformed content. If the linter
    // traverses past the unsafe root, at least one of these surfaces an error.
    write(target, '.dude/metadata/bundle-manifest.md', '# Bundle Manifest\n\n```json\n{MANIFEST_HALT_SENTINEL}\n```\n');
    write(target, '.dude/metadata/profile.md', '# Install Profile\n\n```json\n{PROFILE_HALT_SENTINEL}\n```\n');
    write(target, '.dude/state/task-state.json', '{TASK_STATE_HALT_SENTINEL}\n');
    write(target, '.dude/ideas/leak.md', 'IDEA_HALT_SENTINEL\n');
    write(target, '.dude/specs/x/tasks.md', 'TASKS_HALT_SENTINEL not a canonical board\n');
    write(target, '.github/agents/dude-local-broken.agent.md', 'AGENT_HALT_SENTINEL\n');
    write(target, '.github/skills/dude-local-broken/SKILL.md', 'SKILL_HALT_SENTINEL\n');

    const alias = path.join(aliasParent, 'workspace');
    fs.symlinkSync(target, alias, 'dir');

    const result = lint(alias);

    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /workspace root is unsafe because it is a symbolic link/);
    // Exactly one failure (the root) and an all-zero scan prove nothing under
    // .dude or .github was read, scanned, or parsed.
    assert.match(result.output, /Scanned: 0 idea\(s\), 0 task file\(s\), 0 memory file\(s\), 0 agent\(s\)/);
    assert.match(result.output, /Findings: 0 warning\(s\), 1 failure\(s\)/);
    assert.doesNotMatch(result.output, /HALT_SENTINEL/);
    assert.doesNotMatch(result.output, /agent-models\.json/);
    assert.doesNotMatch(
      result.output,
      /invalid current profile|malformed JSON object|manifest JSON is malformed|profile\.md has malformed JSON/,
    );
  } finally {
    fs.rmSync(aliasParent, { recursive: true, force: true });
  }
});

test('lint rejects duplicate exact spec_path owners and lists every canonical idea', () => {
  const root = rootWithManifest();
  try {
    write(root, '.dude/specs/001-x/spec.md', '# Spec\n');
    write(
      root,
      '.dude/ideas/001-x.md',
      ledger({ status: 'defined', specPath: '.dude/specs/001-x/spec.md' }),
    );
    write(
      root,
      '.dude/ideas/002-beta.md',
      ledger({ slug: 'beta', status: 'defined', specPath: '.dude/specs/001-x/spec.md' }),
    );

    const result = lint(root);
    assert.equal(result.code, 1, result.output);
    assert.match(
      result.output,
      /\.dude\/specs\/001-x\/spec\.md  duplicate defined idea owners: \.dude\/ideas\/001-x\.md, \.dude\/ideas\/002-beta\.md/,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint ignores unrelated content in retired-root-shaped directories', () => {
  const root = rootWithManifest();
  try {
    write(root, '.dude/ideas/001-x.md', ledger());
    write(root, 'brief/nested/notes.txt', 'unrelated notes\n');
    write(root, '.dude/brief/archive.bin', 'unrelated archive\n');
    write(root, 'specs/example/spec.md', '# Unrelated spec\n');
    write(root, '.github/dudestuff/context.md', '# Unrelated context\n');

    const result = lint(root);

    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /Scanned: 1 idea\(s\)/);
    assert.match(result.output, /0 warning\(s\), 0 failure\(s\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint accepts an exact line-one canonical audit with one defined idea owner', () => {
  const root = rootWithManifest();
  try {
    writeDefinedIdea(root, '001', 'x');
    write(
      root,
      '.dude/specs/001-x/tasks.md',
      taskDocument(ideaAudit('001-x'), {
        body: [
          '# Tasks',
          '',
          '- [ ] T001@a1b2c3d4 [Shared] Todo task',
          '- [~] T002@b2c3d4e5 [Shared] In-progress task',
          '- [!] T003@c3d4e5f6 [Shared] Blocked task',
          '- [x] T004@d4e5f6a7 [Shared] Done task',
        ].join('\n'),
      }),
    );

    const result = lint(root);
    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /Scanned: 1 idea\(s\), 1 task file\(s\)/);
    assert.match(result.output, /0 warning\(s\), 0 failure\(s\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint accepts the literal rendered board protocol before the canonical audit', () => {
  const root = rootWithManifest();
  try {
    writeDefinedIdea(root, '001', 'x');
    write(
      root,
      '.dude/specs/001-x/tasks.md',
      taskDocument(ideaAudit('001-x'), {
        rendered: true,
        body: '# Tasks\n\n- [ ] T001@a1b2c3d4 [US1] Canonical task',
      }),
    );

    const result = lint(root);
    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /Scanned: 1 idea\(s\), 1 task file\(s\)/);
    assert.match(result.output, /0 warning\(s\), 0 failure\(s\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint requires the audit to be the first canonical line after a rendered board', () => {
  const root = rootWithManifest();
  try {
    writeDefinedIdea(root, '001', 'x');
    write(
      root,
      '.dude/specs/001-x/tasks.md',
      [
        TASK_BOARD_START,
        TASK_BOARD_NOTICE,
        TASK_BOARD_END,
        TASK_CANONICAL_NOTICE,
        '# Intervening prose',
        ideaAudit('001-x'),
        '',
      ].join('\n'),
    );

    const result = lint(root);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /\.dude\/specs\/001-x\/tasks\.md:5/);
    assert.match(result.output, /first canonical line must be exactly/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint rejects late, missing, malformed-board, nested, and wrong-root audit breadcrumbs', () => {
  const cases = [
    {
      name: 'breadcrumb later in file',
      content: `# Tasks\n${ideaAudit('001-x')}\n`,
      expected: /first canonical line must be exactly/,
    },
    {
      name: 'missing audit',
      content: '# Tasks\n',
      expected: /first canonical line must be exactly/,
    },
    {
      name: 'malformed rendered board notice',
      content: [
        TASK_BOARD_START,
        '<!-- wrong generated notice -->',
        TASK_BOARD_END,
        TASK_CANONICAL_NOTICE,
        ideaAudit('001-x'),
        '',
      ].join('\n'),
      expected: /rendered board preamble is malformed or missing its generated notice/,
    },
    {
      name: 'nested idea path',
      content: '<!-- audit log: .dude/ideas/nested/x.md#coordinator-log -->\n',
      expected: /first canonical line must be exactly/,
    },
    {
      name: 'wrong-root target',
      content: '<!-- audit log: brief/x.md#coordinator-log -->\n',
      expected: /first canonical line must be exactly/,
    },
  ];

  for (const fixture of cases) {
    const root = rootWithManifest();
    try {
      writeDefinedIdea(root, '001', 'x');
      write(root, '.dude/specs/001-x/tasks.md', fixture.content);
      const result = lint(root);
      assert.equal(result.code, 1, `${fixture.name}\n${result.output}`);
      assert.match(result.output, /\.dude\/specs\/001-x\/tasks\.md:/, fixture.name);
      assert.match(result.output, fixture.expected, fixture.name);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('lint reports the package, target, and candidates when an audit targets another package owner', () => {
  const root = rootWithManifest();
  try {
    writeDefinedIdea(root, '001', 'owner');
    writeDefinedIdea(root, '002', 'other');
    write(root, '.dude/specs/001-owner/tasks.md', taskDocument(ideaAudit('002-other')));

    const result = lint(root);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /audit breadcrumb target mismatch for package \.dude\/specs\/001-owner\/spec\.md/);
    assert.match(result.output, /\.dude\/ideas\/002-other\.md points to \.dude\/specs\/002-other\/spec\.md/);
    assert.match(result.output, /unique owner is \.dude\/ideas\/001-owner\.md/);
    assert.match(result.output, /candidate owners: \.dude\/ideas\/001-owner\.md/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint accepts same-prefix records with distinct slugs and rejects a breadcrumb naming the same-prefix peer owner', () => {
  const valid = rootWithManifest();
  const crossed = rootWithManifest();
  try {
    // Arrange: equal task keys in two valid 001 packages beside a 001 draft and resolved idea.
    for (const root of [valid, crossed]) {
      writeDefinedIdea(root, '001', 'owner');
      writeDefinedIdea(root, '001', 'other');
      write(root, '.dude/ideas/001-draft.md', ledger({ slug: 'draft' }));
      write(root, '.dude/ideas/001-closed.md', ledger({ slug: 'closed', status: 'resolved' }));
      write(root, '.dude/specs/001-other/tasks.md', taskDocument(ideaAudit('001-other'), {
        body: '- [ ] T001@a1b2c3d4 [Shared] Peer task',
      }));
    }
    write(valid, '.dude/specs/001-owner/tasks.md', taskDocument(ideaAudit('001-owner'), {
      body: '- [ ] T001@a1b2c3d4 [Shared] Owner task',
    }));
    write(crossed, '.dude/specs/001-owner/tasks.md', taskDocument(ideaAudit('001-other'), {
      body: '- [ ] T001@a1b2c3d4 [Shared] Owner task',
    }));

    // Act
    const accepted = lint(valid);
    const rejected = lint(crossed);

    // Assert
    assert.equal(accepted.code, 0, accepted.output);
    assert.doesNotMatch(accepted.output, /\[FAIL\]/);
    assert.equal(rejected.code, 1, rejected.output);
    assert.match(rejected.output, /audit breadcrumb target mismatch for package \.dude\/specs\/001-owner\/spec\.md/);
    assert.match(rejected.output, /\.dude\/ideas\/001-other\.md points to \.dude\/specs\/001-other\/spec\.md/);
    assert.match(rejected.output, /unique owner is \.dude\/ideas\/001-owner\.md/);
    assert.doesNotMatch(rejected.output, /\.dude\/specs\/001-other\/tasks\.md.*audit breadcrumb/);
    assert.doesNotMatch(rejected.output, /lifecycle number/);
  } finally {
    fs.rmSync(valid, { recursive: true, force: true });
    fs.rmSync(crossed, { recursive: true, force: true });
  }
});

test('lint reports an existing but wrong audit target and the unique package owner', () => {
  const root = rootWithManifest();
  try {
    writeDefinedIdea(root, '001', 'owner');
    write(root, '.dude/ideas/002-draft.md', ledger({ slug: 'draft' }));
    write(root, '.dude/specs/001-owner/tasks.md', taskDocument(ideaAudit('002-draft')));

    const result = lint(root);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /audit breadcrumb target \.dude\/ideas\/002-draft\.md is not a valid defined feature owner/);
    assert.match(result.output, /package \.dude\/specs\/001-owner\/spec\.md/);
    assert.match(result.output, /candidate owners: \.dude\/ideas\/001-owner\.md/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint reports the package and target when no defined idea owns a task package', () => {
  const root = rootWithManifest();
  try {
    write(root, '.dude/specs/001-x/spec.md', '# Spec\n');
    write(root, '.dude/ideas/002-draft.md', ledger({ slug: 'draft' }));
    write(root, '.dude/specs/001-x/tasks.md', taskDocument(ideaAudit('002-draft')));

    const result = lint(root);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /package \.dude\/specs\/001-x\/spec\.md has no defined idea owner/);
    assert.match(result.output, /breadcrumb target \.dude\/ideas\/002-draft\.md/);
    assert.match(result.output, /candidate owners: \(none\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint reports a dangling audit target and the package owner candidate', () => {
  const root = rootWithManifest();
  try {
    writeDefinedIdea(root, '001', 'owner');
    write(root, '.dude/specs/001-owner/tasks.md', taskDocument(ideaAudit('002-missing')));

    const result = lint(root);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /audit breadcrumb target \.dude\/ideas\/002-missing\.md is not a valid defined feature owner/);
    assert.match(result.output, /package \.dude\/specs\/001-owner\/spec\.md/);
    assert.match(result.output, /candidate owners: \.dude\/ideas\/001-owner\.md/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint reports every duplicate task-package owner in the ownership diagnostic', () => {
  const root = rootWithManifest();
  try {
    write(root, '.dude/specs/001-x/spec.md', '# Spec\n');
    write(
      root,
      '.dude/ideas/001-x.md',
      ledger({ status: 'defined', specPath: '.dude/specs/001-x/spec.md' }),
    );
    write(
      root,
      '.dude/ideas/002-beta.md',
      ledger({ slug: 'beta', status: 'defined', specPath: '.dude/specs/001-x/spec.md' }),
    );
    write(root, '.dude/specs/001-x/tasks.md', taskDocument(ideaAudit('001-x')));

    const result = lint(root);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /package \.dude\/specs\/001-x\/spec\.md does not have exactly one valid defined feature owner/);
    assert.match(result.output, /breadcrumb target \.dude\/ideas\/001-x\.md/);
    assert.match(
      result.output,
      /candidate owners: \.dude\/ideas\/001-x\.md, \.dude\/ideas\/002-beta\.md/,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint maps shared feature diagnostics to exact severity and output once', () => {
  const warningRoot = rootWithManifest();
  const errorRoot = rootWithManifest();
  try {
    fs.rmSync(path.join(warningRoot, '.dude/ideas'), { recursive: true, force: true });
    const warning = lint(warningRoot);
    assert.equal(warning.code, 0, warning.output);
    assert.match(
      warning.output,
      /^\[WARN\]  \.dude\/ideas  canonical ideas root is missing \[FEATURE_IDEAS_ROOT_MISSING\]$/m,
    );
    assert.equal((warning.output.match(/FEATURE_IDEAS_ROOT_MISSING/g) || []).length, 1);

    write(errorRoot, '.dude/ideas/001-x.md', ledger({ status: 'ready' }));
    const error = lint(errorRoot);
    assert.equal(error.code, 1, error.output);
    assert.match(
      error.output,
      /^\[FAIL\]  \.dude\/ideas\/001-x\.md  invalid status 'ready' \(valid: draft, defined, resolved\) \[FEATURE_STATUS_INVALID\]$/m,
    );
    assert.equal((error.output.match(/FEATURE_STATUS_INVALID/g) || []).length, 1);
  } finally {
    fs.rmSync(warningRoot, { recursive: true, force: true });
    fs.rmSync(errorRoot, { recursive: true, force: true });
  }
});

test('lint imports the feature library directly and does not reparse ownership metadata', () => {
  const source = fs.readFileSync(SCRIPT, 'utf8');
  assert.match(
    source,
    /import \{[^}]*\binventoryLifecycleIdentities\b[^}]*\} from '\.\.\/dude-engine\/lib\/feature\.mjs';/,
  );
  assert.doesNotMatch(
    source,
    /parseSpecIdentity|resolveSpecIdentity|scalars\.get\(['"](?:status|spec_path)['"]\)/,
  );
  const structureStart = source.indexOf('function validateLedgerStructure(');
  const structureEnd = source.indexOf('function finishAndExit()', structureStart);
  assert.ok(structureStart >= 0 && structureEnd > structureStart);
  const structure = source.slice(structureStart, structureEnd);
  assert.equal((structure.match(/parseFrontmatterScalars\(/g) || []).length, 1);
  assert.match(structure, /readWorkClassification\(frontmatter\.scalars\)/);
  assert.doesNotMatch(source.replace(structure, ''), /parseFrontmatterScalars\(/);
  assert.equal((source.match(/inventoryLifecycleIdentities\(\{ root: ROOT \}\)/g) || []).length, 1);
});

test('lint requires a sibling spec.md for every task package', () => {
  const root = rootWithManifest();
  try {
    write(
      root,
      '.dude/ideas/001-x.md',
      ledger({ status: 'defined', specPath: '.dude/specs/001-x/spec.md' }),
    );
    write(root, '.dude/specs/001-x/tasks.md', taskDocument(ideaAudit('001-x')));

    const result = lint(root);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /\.dude\/ideas\/001-x\.md.*spec_path '\.dude\/specs\/001-x\/spec\.md'/);
    assert.match(result.output, /spec identity target does not exist/);
    assert.match(
      result.output,
      /\.dude\/specs\/001-x\/tasks\.md.*package \.dude\/specs\/001-x\/spec\.md.*(?:missing|does not exist)/,
      'the task package itself must identify its missing sibling spec.md',
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint rejects a non-regular sibling spec.md for a task package', () => {
  const root = rootWithManifest();
  try {
    write(
      root,
      '.dude/ideas/001-x.md',
      ledger({ status: 'defined', specPath: '.dude/specs/001-x/spec.md' }),
    );
    write(root, '.dude/specs/001-x/tasks.md', taskDocument(ideaAudit('001-x')));
    fs.mkdirSync(path.join(root, '.dude/specs/001-x/spec.md'));

    const result = lint(root);

    assert.equal(result.code, 1, result.output);
    assert.match(
      result.output,
      /\.dude\/specs\/001-x\/tasks\.md.*task package \.dude\/specs\/001-x\/spec\.md.*is not a regular file\/unsafe/,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint requires the exact task package identity even when a nested package has a sibling spec', () => {
  const root = rootWithManifest();
  try {
    writeDefinedIdea(root, '001', 'x');
    write(root, '.dude/specs/001-x/nested/spec.md', '# Nested spec\n');
    write(root, '.dude/specs/001-x/nested/tasks.md', taskDocument(ideaAudit('001-x')));

    const result = lint(root);
    assert.equal(result.code, 1, result.output);
    assert.match(
      result.output,
      /package \.dude\/specs\/001-x\/nested\/spec\.md has no defined idea owner/,
    );
    assert.match(result.output, /breadcrumb target \.dude\/ideas\/001-x\.md/);
    assert.match(result.output, /candidate owners: \(none\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint preserves canonical task grammar rejection diagnostics', () => {
  const cases = [
    {
      name: 'invalid glyph',
      body: '- [?] T001@a1b2c3d4 [Shared] Invalid glyph',
      expected: /invalid task glyph \[\?\] \(valid: space, ~, !, x\)/,
    },
    {
      name: 'malformed header',
      body: '- [ ] T001 [Shared] Missing durable suffix',
      expected: /malformed task header \(expected: - \[ \] T001@a1b2c3d4/,
    },
    {
      name: 'duplicate durable ID',
      body: [
        '- [ ] T001@a1b2c3d4 [Shared] First',
        '- [x] T001@a1b2c3d4 [US1] Duplicate',
      ].join('\n'),
      expected: /duplicate task ID T001@a1b2c3d4/,
    },
    {
      name: 'reserved task outside discovered section',
      body: '- [ ] T9001@a1b2c3d4 [Shared] Reserved task',
      expected: /uses reserved discovered boundary T9000-T9999 outside ## Discovered During Execution/,
    },
  ];

  for (const fixture of cases) {
    const root = rootWithManifest();
    try {
      writeDefinedIdea(root, '001', 'x');
      write(root, '.dude/specs/001-x/tasks.md', taskDocument(ideaAudit('001-x'), { body: fixture.body }));
      const result = lint(root);
      assert.equal(result.code, 1, `${fixture.name}\n${result.output}`);
      assert.match(result.output, fixture.expected, fixture.name);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('lint preserves unbalanced, duplicate, and incomplete rendered board diagnostics', () => {
  const cases = [
    {
      name: 'unbalanced board',
      content: `${TASK_BOARD_START}\n${TASK_BOARD_NOTICE}\n`,
      expected: /unbalanced board fences \(1 start \/ 0 end\)/,
    },
    {
      name: 'duplicate boards',
      content: [
        TASK_BOARD_START,
        TASK_BOARD_NOTICE,
        TASK_BOARD_END,
        TASK_BOARD_START,
        TASK_BOARD_NOTICE,
        TASK_BOARD_END,
        TASK_CANONICAL_NOTICE,
        ideaAudit('001-x'),
        '',
      ].join('\n'),
      expected: /multiple board fence pairs found \(2\); expected 0 or 1/,
    },
    {
      name: 'missing canonical notice',
      content: [
        TASK_BOARD_START,
        TASK_BOARD_NOTICE,
        TASK_BOARD_END,
        ideaAudit('001-x'),
        '',
      ].join('\n'),
      expected: /rendered board preamble must be followed by '<!-- canonical task units/,
    },
  ];

  for (const fixture of cases) {
    const root = rootWithManifest();
    try {
      writeDefinedIdea(root, '001', 'x');
      write(root, '.dude/specs/001-x/tasks.md', fixture.content);
      const result = lint(root);
      assert.equal(result.code, 1, `${fixture.name}\n${result.output}`);
      assert.match(result.output, fixture.expected, fixture.name);
      assert.match(result.output, /first canonical line must be the exact audit breadcrumb/, fixture.name);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('lint preserves discovered-task boundaries and Beads tag warnings', () => {
  const validRoot = rootWithManifest();
  const warningRoot = rootWithManifest();
  try {
    writeDefinedIdea(validRoot, '001', 'x');
    write(
      validRoot,
      '.dude/specs/001-x/tasks.md',
      taskDocument(ideaAudit('001-x'), {
        body: '## Discovered During Execution\n- [ ] T9001@a1b2c3d4 [Shared] Found (Beads: dude-1)',
      }),
    );
    const valid = lint(validRoot);
    assert.equal(valid.code, 0, valid.output);
    assert.match(valid.output, /0 warning\(s\), 0 failure\(s\)/);

    writeDefinedIdea(warningRoot, '001', 'x');
    write(
      warningRoot,
      '.dude/specs/001-x/tasks.md',
      taskDocument(ideaAudit('001-x'), {
        body: '## Discovered During Execution\n- [ ] T9001@a1b2c3d4 [Shared] Missing Beads tag',
      }),
    );
    const warning = lint(warningRoot);
    assert.equal(warning.code, 0, warning.output);
    assert.match(warning.output, /task T9001@a1b2c3d4.*missing its \(Beads: <id>\) tag/);
    assert.match(warning.output, /Findings: 1 warning\(s\), 0 failure\(s\)/);
  } finally {
    fs.rmSync(validRoot, { recursive: true, force: true });
    fs.rmSync(warningRoot, { recursive: true, force: true });
  }
});

test('lint rejects non-reserved tasks in the discovered section', () => {
  const discoveredRoot = rootWithManifest();
  try {
    writeDefinedIdea(discoveredRoot, '001', 'x');
    write(
      discoveredRoot,
      '.dude/specs/001-x/tasks.md',
      taskDocument(ideaAudit('001-x'), {
        body: '## Discovered During Execution\n- [ ] T001@a1b2c3d4 [Shared] Wrong range (Beads: dude-1)',
      }),
    );
    const discovered = lint(discoveredRoot);
    assert.equal(discovered.code, 1, discovered.output);
    assert.match(discovered.output, /task T001@a1b2c3d4.*must be in reserved range T9001-T9999/);
  } finally {
    fs.rmSync(discoveredRoot, { recursive: true, force: true });
  }
});

test('lint preserves duplicate and final-position execution history diagnostics', () => {
  const root = rootWithManifest();
  try {
    writeDefinedIdea(root, '001', 'x');
    write(
      root,
      '.dude/specs/001-x/tasks.md',
      taskDocument(ideaAudit('001-x'), {
        body: [
          '## Lightweight Execution History',
          'Historical prose.',
          '## Later Phase',
          '- [ ] T001@a1b2c3d4 [Shared] Too late',
          '## Lightweight Execution History',
          'Duplicate history.',
        ].join('\n'),
      }),
    );

    const result = lint(root);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /canonical task row T001@a1b2c3d4 appears below ## Lightweight Execution History/);
    assert.match(result.output, /duplicate ## Lightweight Execution History section/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint requires and strictly parses the current canonical profile', () => {
  const missingRoot = rootWithManifest();
  const malformedRoot = rootWithManifest();
  const invalidRoot = rootWithManifest();
  try {
    fs.rmSync(path.join(missingRoot, '.dude/metadata/profile.md'));
    write(malformedRoot, '.dude/metadata/profile.md', '# Install Profile\n\n```json\n{nope}\n```\n');
    write(
      invalidRoot,
      '.dude/metadata/profile.md',
      profileDocument({ installed: {}, unsupported: true }),
    );

    const missing = lint(missingRoot);
    const malformed = lint(malformedRoot);
    const invalid = lint(invalidRoot);

    assert.equal(missing.code, 1, missing.output);
    assert.match(missing.output, /\.dude\/metadata\/profile\.md  missing current canonical profile/);

    assert.equal(malformed.code, 1, malformed.output);
    assert.match(malformed.output, /\.dude\/metadata\/profile\.md  invalid current profile/);
    assert.match(malformed.output, /profile\.md has malformed JSON/);

    assert.equal(invalid.code, 1, invalid.output);
    assert.match(invalid.output, /\.dude\/metadata\/profile\.md  invalid current profile/);
    assert.match(invalid.output, /neither canonical nor the complete predecessor shape/);

    for (const result of [missing, malformed, invalid]) {
      assert.doesNotMatch(result.output, /migrat|schema-v0/i);
    }
  } finally {
    fs.rmSync(missingRoot, { recursive: true, force: true });
    fs.rmSync(malformedRoot, { recursive: true, force: true });
    fs.rmSync(invalidRoot, { recursive: true, force: true });
  }
});

test('lint preserves malformed and unsupported predecessor diagnostics', () => {
  const malformedRoot = rootWithManifest();
  const unsupportedRoot = rootWithManifest();
  const malformed = completePredecessorProfile();
  const unsupported = completePredecessorProfile();
  malformed.installed.demo.inventory.artifacts[0].installed_sha256 = 'bad';
  unsupported.installed.demo.inventory.version = 2;
  try {
    write(
      malformedRoot,
      '.dude/metadata/profile.md',
      profileDocument(malformed),
    );
    write(
      unsupportedRoot,
      '.dude/metadata/profile.md',
      profileDocument(unsupported),
    );

    const malformedResult = lint(malformedRoot);
    const unsupportedResult = lint(unsupportedRoot);

    for (const result of [malformedResult, unsupportedResult]) {
      assert.equal(result.code, 1, result.output);
      assert.doesNotMatch(result.output, /migrat|schema-v0/i);
    }
    assert.match(malformedResult.output, /malformed predecessor artifact/);
    assert.match(unsupportedResult.output, /complete version-1 predecessor inventory/);
  } finally {
    fs.rmSync(malformedRoot, { recursive: true, force: true });
    fs.rmSync(unsupportedRoot, { recursive: true, force: true });
  }
});

test('lint accepts empty and non-empty canonical profiles', () => {
  const emptyRoot = rootWithManifest();
  const installedRoot = rootWithManifest();
  try {
    write(installedRoot, '.dude/metadata/profile.md', profileDocument(canonicalProfile()));

    const empty = lint(emptyRoot);
    const installed = lint(installedRoot);

    assert.equal(empty.code, 0, empty.output);
    assert.match(empty.output, /0 warning\(s\), 0 failure\(s\)/);
    assert.equal(installed.code, 0, installed.output);
    assert.match(installed.output, /0 warning\(s\), 0 failure\(s\)/);
  } finally {
    fs.rmSync(emptyRoot, { recursive: true, force: true });
    fs.rmSync(installedRoot, { recursive: true, force: true });
  }
});

test('lint ignores a missing pack sources file and says nothing about it', () => {
  const root = rootWithManifest();
  try {
    assert.equal(fs.existsSync(path.join(root, PACK_SOURCES_REL)), false);
    const result = lint(root);
    assert.equal(result.code, 0, result.output);
    assert.doesNotMatch(result.output, /pack.sources/i);
    assert.match(result.output, /0 warning\(s\), 0 failure\(s\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint accepts valid pack sources offline, without reaching any folder or repository', () => {
  const entry = (n) => ({ type: 'remote', repository: `https://github.com/acme/pack-${n}`, ref: 'main' });
  const documents = [
    '{"sources":[]}',
    // The plan's one-line example: neither the folder nor the repository exists anywhere.
    '{"sources":[{"type":"remote","repository":"https://github.com/acme/dude-packs","ref":"main"},{"type":"local","location":"../team-packs"}]}',
    // A Windows drive, a share on a reserved (never routable) address, and a folder that is not here.
    JSON.stringify({
      sources: [
        { type: 'local', location: 'C:\\teams\\packs' },
        { type: 'local', location: '\\\\192.0.2.1\\share\\packs' },
        { type: 'local', location: '/nowhere/at/all' },
      ],
    }, null, 2),
    JSON.stringify({ sources: Array.from({ length: 8 }, (_, index) => entry(index)) }, null, 2),
  ];
  for (const json of documents) {
    const root = rootWithManifest();
    try {
      write(root, PACK_SOURCES_REL, packSourcesDocument(json));
      // A lint that reached the share would stall far beyond this bound.
      const result = spawnSync(process.execPath, [SCRIPT, root], { encoding: 'utf8', timeout: 20_000 });
      assert.equal(result.error, undefined, json);
      assert.equal(result.status, 0, `${json}\n${result.stdout}${result.stderr}`);
      assert.match(result.stdout, /0 warning\(s\), 0 failure\(s\)/, json);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('lint rejects malformed, unknown-field, repeated, over-limit, and unsafe-entry pack sources documents', () => {
  const remote = (n, ref = 'main') => ({ type: 'remote', repository: `https://github.com/acme/pack-${n}`, ref });
  const entries = (...sources) => packSourcesDocument(JSON.stringify({ sources }));
  const empty = packSourcesDocument('{"sources":[]}');
  const cases = [
    { name: 'no JSON block', content: '# Pack Sources\n', expected: /exactly one fenced JSON block \(found 0\)/ },
    { name: 'two JSON blocks', content: `${empty}\n${empty}`, expected: /exactly one fenced JSON block \(found 2\)/ },
    { name: 'malformed JSON', content: packSourcesDocument('{nope}'), expected: /malformed JSON/ },
    { name: 'array root', content: packSourcesDocument('[]'), expected: /JSON must contain only sources/ },
    { name: 'unknown root field', content: packSourcesDocument('{"sources":[],"version":1}'), expected: /JSON must contain only sources/ },
    { name: 'sources that is not a list', content: packSourcesDocument('{"sources":{}}'), expected: /sources must be a list/ },
    { name: 'entry that is not an object', content: packSourcesDocument('{"sources":["x"]}'), expected: /sources\[0\] must be an object/ },
    { name: 'unknown entry field', content: entries({ ...remote(1), alias: 'a' }), expected: /sources\[0\] has unsupported or missing fields/ },
    { name: 'persisted key', content: entries({ ...remote(1), key: 'src_1' }), expected: /unsupported or missing fields/ },
    { name: 'remote entry without a ref', content: entries({ type: 'remote', repository: 'https://github.com/acme/x' }), expected: /unsupported or missing fields/ },
    { name: 'unknown type', content: entries({ type: 'ssh', location: 'x' }), expected: /sources\[0\]\.type must be "remote" or "local"/ },
    { name: 'credentials in a repository', content: entries({ ...remote(1), repository: 'https://user:s3cr3t@github.com/acme/x' }), expected: /sources\[0\]\.repository must be a public https:\/\/github\.com\/<owner>\/<repo> repository/ },
    { name: 'explicit port', content: entries({ ...remote(1), repository: 'https://github.com:443/acme/x' }), expected: /sources\[0\]\.repository must be a public/ },
    { name: 'non-canonical repository', content: entries({ ...remote(1), repository: 'https://github.com/acme/x.git' }), expected: /must be written https:\/\/github\.com\/acme\/x/ },
    { name: 'leading-dash ref', content: entries(remote(1, '--upload-pack=x')), expected: /sources\[0\]\.ref is not a valid ref/ },
    { name: 'ref with two periods', content: entries(remote(1, 'a..b')), expected: /not a valid ref/ },
    { name: 'overlong ref', content: entries(remote(1, 'a'.repeat(129))), expected: /not a valid ref/ },
    { name: 'URL as a local location', content: entries({ type: 'local', location: 'file:///tmp/x' }), expected: /sources\[0\]\.location must be one trimmed line .* not a URL/ },
    { name: 'untrimmed local location', content: entries({ type: 'local', location: ' ../x' }), expected: /one trimmed line/ },
    { name: 'overlong local location', content: entries({ type: 'local', location: 'x'.repeat(2049) }), expected: /one trimmed line/ },
    { name: 'a ninth source', content: entries(...Array.from({ length: 9 }, (_, index) => remote(index))), expected: /lists 9 sources; at most 8 can be added/ },
    { name: 'the same repository at another ref', content: entries(remote(1, 'main'), remote(1, 'v2')), expected: /sources\[1\] repeats sources\[0\]/ },
    { name: 'the same repository in another case', content: entries(remote(1), { ...remote(1), repository: 'https://github.com/ACME/Pack-1' }), expected: /sources\[1\] repeats sources\[0\]/ },
    { name: 'the same folder with a trailing separator', content: entries({ type: 'local', location: '../a' }, { type: 'local', location: '../a/' }), expected: /sources\[1\] repeats sources\[0\]/ },
    { name: 'a document over its size limit', content: `${empty}${' '.repeat(65_536)}`, expected: /larger than 65536 bytes/ },
    { name: 'invalid UTF-8', content: Buffer.concat([Buffer.from(empty), Buffer.from([0xff, 0xfe])]), expected: /not valid UTF-8/ },
  ];
  for (const fixture of cases) {
    const root = rootWithManifest();
    try {
      write(root, PACK_SOURCES_REL, fixture.content);
      const result = lint(root);
      assert.equal(result.code, 1, `${fixture.name}\n${result.output}`);
      assert.match(result.output, /\.dude\/metadata\/pack-sources\.md {2}invalid pack sources \(/, fixture.name);
      assert.match(result.output, fixture.expected, fixture.name);
      assert.doesNotMatch(result.output, /s3cr3t/, `${fixture.name} must not echo a credential`);
      assert.match(result.output, /Findings: 0 warning\(s\), 1 failure\(s\)/, fixture.name);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('lint refuses a pack sources path that is not a regular file without parsing it', () => {
  const root = rootWithManifest();
  try {
    fs.mkdirSync(path.join(root, PACK_SOURCES_REL));
    write(root, `${PACK_SOURCES_REL}/inside.md`, packSourcesDocument('{"sources":[]}'));
    const result = lint(root);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /\.dude\/metadata\/pack-sources\.md {2}is not a regular file\/unsafe/);
    assert.doesNotMatch(result.output, /invalid pack sources/);
    assert.match(result.output, /Findings: 0 warning\(s\), 1 failure\(s\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint refuses a linked pack sources file without reading its target', { skip: process.platform === 'win32' }, () => {
  const root = rootWithManifest();
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-lint-sources-link-'));
  try {
    const external = path.join(outside, 'pack-sources.md');
    fs.writeFileSync(external, packSourcesDocument('{PACK_SOURCES_PARSE_SENTINEL}'));
    fs.symlinkSync(external, path.join(root, PACK_SOURCES_REL));
    const result = lint(root);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /\.dude\/metadata\/pack-sources\.md {2}is not a regular file\/unsafe because .* is a symbolic link/);
    assert.doesNotMatch(result.output, /PACK_SOURCES_PARSE_SENTINEL|invalid pack sources/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('lint reports an unsafe metadata ancestor once and never reads pack sources through it', () => {
  // `.dude/metadata` also holds the profile and the manifest, whose checks already
  // report a link above them, so the optional sources check adds no third finding
  // for a file that may not exist. A directory junction is a link to lstat on
  // Windows and a plain directory symlink elsewhere, so this runs on both.
  const root = rootWithManifest();
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-lint-sources-ancestor-'));
  try {
    write(outside, 'profile.md', '# Install Profile\n\n```json\n{PROFILE_ANCESTOR_SENTINEL}\n```\n');
    write(outside, 'bundle-manifest.md', '# Bundle Manifest\n\n```json\n{MANIFEST_ANCESTOR_SENTINEL}\n```\n');
    write(outside, 'pack-sources.md', packSourcesDocument('{SOURCES_ANCESTOR_SENTINEL}'));
    fs.rmSync(path.join(root, '.dude/metadata'), { recursive: true, force: true });
    fs.symlinkSync(outside, path.join(root, '.dude/metadata'), 'junction');

    const result = lint(root);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /\.dude\/metadata\/profile\.md {2}is not a regular file\/unsafe because '\.dude\/metadata' is a symbolic link/);
    assert.match(result.output, /\.dude\/metadata\/bundle-manifest\.md {2}is not a regular file\/unsafe because '\.dude\/metadata' is a symbolic link/);
    assert.doesNotMatch(result.output, /pack-sources|SOURCES_ANCESTOR_SENTINEL|invalid pack sources/);
    assert.match(result.output, /Findings: 0 warning\(s\), 2 failure\(s\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('lint counts the whole pack sources file against its 64 KiB cap: 65,536 bytes pass and 65,537 fail', () => {
  for (const [size, accepted] of [[65_536, true], [65_537, false]]) {
    const root = rootWithManifest();
    try {
      const document = packSourcesDocumentOfSize(size);
      assert.equal(Buffer.byteLength(document), size);
      assert.ok(document.length < size, 'the cap counts bytes, not characters');
      write(root, PACK_SOURCES_REL, document);
      const before = fs.readFileSync(path.join(root, PACK_SOURCES_REL));

      const result = lint(root);
      if (accepted) {
        assert.equal(result.code, 0, `${size}\n${result.output}`);
        assert.match(result.output, /0 warning\(s\), 0 failure\(s\)/);
      } else {
        assert.equal(result.code, 1, `${size}\n${result.output}`);
        assert.match(result.output, /\.dude\/metadata\/pack-sources\.md {2}invalid pack sources \(.*larger than 65536 bytes\)/);
        assert.match(result.output, /Findings: 0 warning\(s\), 1 failure\(s\)/);
      }
      assert.deepEqual(fs.readFileSync(path.join(root, PACK_SOURCES_REL)), before, 'lint never truncates or rewrites the file');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('lint accepts a local pack source location of 2,048 UTF-8 bytes and refuses 2,049, counting bytes not characters', () => {
  const widths = [
    ['one-byte', 'x'.repeat(2048), 'x'.repeat(2049)],
    ['two-byte', '\u00e9'.repeat(1024), `${'\u00e9'.repeat(1024)}x`],
    ['three-byte', `${'\u20ac'.repeat(682)}ab`, '\u20ac'.repeat(683)],
    ['four-byte', '\u{1F600}'.repeat(512), `${'\u{1F600}'.repeat(512)}x`],
  ];
  for (const [kind, atLimit, overLimit] of widths) {
    assert.equal(Buffer.byteLength(atLimit), 2048, kind);
    assert.equal(Buffer.byteLength(overLimit), 2049, kind);
    for (const [location, accepted] of [[atLimit, true], [overLimit, false]]) {
      const root = rootWithManifest();
      try {
        write(root, PACK_SOURCES_REL, packSourcesDocument(JSON.stringify({ sources: [{ type: 'local', location }] })));
        const before = fs.readFileSync(path.join(root, PACK_SOURCES_REL));

        const result = lint(root);
        if (accepted) {
          assert.equal(result.code, 0, `${kind} ${Buffer.byteLength(location)}\n${result.output}`);
          assert.match(result.output, /0 warning\(s\), 0 failure\(s\)/);
        } else {
          assert.equal(result.code, 1, `${kind} ${Buffer.byteLength(location)}\n${result.output}`);
          assert.match(result.output, /\.dude\/metadata\/pack-sources\.md {2}invalid pack sources \(pack-sources\.md sources\[0\]\.location must be one trimmed line of at most 2048 bytes/);
          assert.match(result.output, /Findings: 0 warning\(s\), 1 failure\(s\)/);
        }
        assert.deepEqual(fs.readFileSync(path.join(root, PACK_SOURCES_REL)), before, `${kind}: lint never truncates or rewrites the file`);
      } finally {
        fs.rmSync(root, { recursive: true, force: true });
      }
    }
  }
});

test('lint checks pack sources only through the shared parser, with no process or network', () => {
  const source = fs.readFileSync(SCRIPT, 'utf8');
  assert.match(
    source,
    /import \{ PACK_SOURCES_PATH, parsePackSourcesDocument \} from '\.\.\/dude-engine\/lib\/pack-sources\.mjs';/,
  );
  assert.match(source, /parsePackSourcesDocument\(fs\.readFileSync\(packSourcesPath\)\)/);
  assert.doesNotMatch(source, /node:child_process|node:https?|node:net|fetch\(/);
});

test('lint accepts a missing optional task-state snapshot', () => {
  const root = rootWithManifest();
  try {
    assert.equal(fs.existsSync(path.join(root, '.dude/state/task-state.json')), false);
    const result = lint(root);
    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /0 warning\(s\), 0 failure\(s\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint rejects final metadata symlinks without parsing malformed external targets', { skip: process.platform === 'win32' }, () => {
  const fixtures = [
    {
      relPath: '.dude/metadata/profile.md',
      externalContent: '# Install Profile\n\n```json\n{PROFILE_PARSE_SENTINEL}\n```\n',
      forbidden: /PROFILE_PARSE_SENTINEL|invalid current profile|profile\.md has malformed JSON/,
    },
    {
      relPath: '.dude/state/task-state.json',
      externalContent: '{TASK_STATE_PARSE_SENTINEL}\n',
      forbidden: /TASK_STATE_PARSE_SENTINEL|malformed JSON object/,
    },
    {
      relPath: '.dude/metadata/bundle-manifest.md',
      externalContent: '# Bundle Manifest\n\n```json\n{MANIFEST_PARSE_SENTINEL}\n```\n',
      forbidden: /MANIFEST_PARSE_SENTINEL|manifest JSON is malformed/,
    },
  ];

  for (const fixture of fixtures) {
    const root = rootWithManifest();
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-lint-metadata-link-'));
    try {
      const external = path.join(outside, path.basename(fixture.relPath));
      fs.writeFileSync(external, fixture.externalContent);
      const target = path.join(root, fixture.relPath);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.rmSync(target, { force: true });
      fs.symlinkSync(external, target);

      const result = lint(root);
      assert.equal(result.code, 1, `${fixture.relPath}\n${result.output}`);
      assert.match(
        result.output,
        new RegExp(`${fixture.relPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}  is not a regular file/unsafe because .* is a symbolic link`),
      );
      assert.doesNotMatch(result.output, fixture.forbidden, fixture.relPath);
      assert.match(result.output, /Findings: 0 warning\(s\), 1 failure\(s\)/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  }
});

test('lint rejects metadata ancestor symlinks without parsing profile or manifest targets', { skip: process.platform === 'win32' }, () => {
  const root = rootWithManifest();
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-lint-metadata-ancestor-'));
  try {
    write(outside, 'profile.md', '# Install Profile\n\n```json\n{PROFILE_ANCESTOR_SENTINEL}\n```\n');
    write(outside, 'bundle-manifest.md', '# Bundle Manifest\n\n```json\n{MANIFEST_ANCESTOR_SENTINEL}\n```\n');
    fs.rmSync(path.join(root, '.dude/metadata'), { recursive: true, force: true });
    fs.symlinkSync(outside, path.join(root, '.dude/metadata'), 'dir');

    const result = lint(root);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /\.dude\/metadata\/profile\.md  is not a regular file\/unsafe because '\.dude\/metadata' is a symbolic link/);
    assert.match(result.output, /\.dude\/metadata\/bundle-manifest\.md  is not a regular file\/unsafe because '\.dude\/metadata' is a symbolic link/);
    assert.doesNotMatch(result.output, /ANCESTOR_SENTINEL|invalid current profile|manifest JSON is malformed/);
    assert.match(result.output, /Findings: 0 warning\(s\), 2 failure\(s\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('lint rejects task-state ancestor symlinks without parsing malformed targets', { skip: process.platform === 'win32' }, () => {
  const root = rootWithManifest();
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-lint-state-ancestor-'));
  try {
    write(outside, 'task-state.json', '{TASK_STATE_ANCESTOR_SENTINEL}\n');
    fs.symlinkSync(outside, path.join(root, '.dude/state'), 'dir');

    const result = lint(root);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /\.dude\/state\/task-state\.json  is not a regular file\/unsafe because '\.dude\/state' is a symbolic link/);
    assert.doesNotMatch(result.output, /TASK_STATE_ANCESTOR_SENTINEL|malformed JSON object/);
    assert.match(result.output, /Findings: 0 warning\(s\), 1 failure\(s\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('lint rejects malformed task-state JSON objects and non-canonical keys', () => {
  const malformedRoot = rootWithManifest();
  const nestedKeyRoot = rootWithManifest();
  try {
    write(malformedRoot, '.dude/state/task-state.json', '[]\n');
    const malformed = lint(malformedRoot);
    assert.equal(malformed.code, 1, malformed.output);
    assert.match(malformed.output, /\.dude\/state\/task-state\.json  malformed JSON object/);

    write(
      nestedKeyRoot,
      '.dude/state/task-state.json',
      '{".dude/specs/x/nested/tasks.md":{"glyphs":{}}}\n',
    );
    const nestedKey = lint(nestedKeyRoot);
    assert.equal(nestedKey.code, 1, nestedKey.output);
    assert.match(nestedKey.output, /invalid task-state key '\.dude\/specs\/x\/nested\/tasks\.md'/);
  } finally {
    fs.rmSync(malformedRoot, { recursive: true, force: true });
    fs.rmSync(nestedKeyRoot, { recursive: true, force: true });
  }
});

test('lint preserves canonical bundle-manifest schema diagnostics', () => {
  const cases = [
    {
      name: 'missing canonical manifest',
      content: null,
      expected: /\.dude\/metadata\/bundle-manifest\.md  missing seeded bundle manifest/,
    },
    {
      name: 'missing fenced JSON',
      content: '# Bundle Manifest\n',
      expected: /missing fenced JSON manifest block/,
    },
    {
      name: 'malformed JSON',
      content: '# Bundle Manifest\n\n```json\n{nope}\n```\n',
      expected: /manifest JSON is malformed/,
    },
    {
      name: 'unsupported field',
      content: '# Bundle Manifest\n\n```json\n{"source_repo":"x","source_ref":"main","extra":true}\n```\n',
      expected: /manifest has unsupported field 'extra'/,
    },
    {
      name: 'missing source repo',
      content: '# Bundle Manifest\n\n```json\n{"source_ref":"main"}\n```\n',
      expected: /manifest is missing source_repo/,
    },
    {
      name: 'missing source ref',
      content: '# Bundle Manifest\n\n```json\n{"source_repo":"x"}\n```\n',
      expected: /manifest is missing source_ref/,
    },
    {
      name: 'non-string installed ref',
      content: '# Bundle Manifest\n\n```json\n{"source_repo":"x","source_ref":"main","installed_ref":1}\n```\n',
      expected: /installed_ref must be a string/,
    },
  ];

  for (const fixture of cases) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-lint-manifest-'));
    try {
      write(root, '.dude/metadata/profile.md', profileDocument({ installed: {} }));
      if (fixture.content !== null) write(root, '.dude/metadata/bundle-manifest.md', fixture.content);
      const result = lint(root);
      assert.equal(result.code, 1, `${fixture.name}\n${result.output}`);
      assert.match(result.output, fixture.expected, fixture.name);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

/** @param {Record<string, unknown>} data @returns {string} */
function bundleManifestDocument(data) {
  return `# Bundle Manifest\n\n\`\`\`json\n${JSON.stringify(data, null, 2)}\n\`\`\`\n`;
}

test('lint accepts an absent or valid packs_path without any local catalog folder', () => {
  for (const packsPath of [undefined, 'packs', 'resources/capabilities', './resources\\capabilities/']) {
    const label = String(packsPath);
    const root = rootWithManifest();
    try {
      write(
        root,
        '.dude/metadata/bundle-manifest.md',
        bundleManifestDocument({
          source_repo: 'x',
          source_ref: 'main',
          installed_ref: 'main',
          ...(packsPath === undefined ? {} : { packs_path: packsPath }),
        }),
      );

      const result = lint(root);

      assert.equal(result.code, 0, `${label}\n${result.output}`);
      assert.match(result.output, /0 warning\(s\), 0 failure\(s\)/, label);
      for (const folder of [DEFAULT_PACKS_PATH, 'resources']) {
        assert.equal(fs.existsSync(path.join(root, folder)), false, `${label}: ${folder} is neither required nor created`);
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('lint reports an invalid packs_path by name and still rejects other unsupported manifest fields', () => {
  /** @param {string} text */
  const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /** @param {string} rule */
  const field = (rule) => new RegExp(`\\.dude/metadata/bundle-manifest\\.md {2}packs_path ${escapeRegExp(rule)}$`, 'm');
  const absolute = field('must be relative to the repository root, not an absolute or drive-qualified path');
  const cases = [
    [42, field('must be a string')],
    [null, field('must be a string')],
    [['packs'], field('must be a string')],
    [' \t', field('must not be empty')],
    ['/srv/packs', absolute],
    ['C:\\packs', absolute],
    ['resources/d:capabilities', absolute],
    ['https://user:secret-token@example.com/packs', field('must name a folder in the repository, not a URL or remote address')],
    ['git@github.com:owner/repo', field('must name a folder in the repository, not a URL or remote address')],
    ['../packs', field("must not contain a parent-traversal ('..') component")],
    ['packs/../../outside', field("must not contain a parent-traversal ('..') component")],
    ['packs//nested', field("must name a folder below the repository root, without empty or '.' components")],
  ];
  for (const [value, expected] of cases) {
    const label = JSON.stringify(value);
    const root = rootWithManifest();
    try {
      write(
        root,
        '.dude/metadata/bundle-manifest.md',
        bundleManifestDocument({ source_repo: 'x', source_ref: 'main', packs_path: value }),
      );

      const result = lint(root);

      assert.equal(result.code, 1, `${label}\n${result.output}`);
      assert.match(result.output, /** @type {RegExp} */ (expected), label);
      assert.match(result.output, /0 warning\(s\), 1 failure\(s\)/, label);
      assert.doesNotMatch(result.output, /secret-token|unsupported field/, label);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }

  const root = rootWithManifest();
  try {
    write(
      root,
      '.dude/metadata/bundle-manifest.md',
      bundleManifestDocument({ source_repo: 'x', source_ref: 'main', packs_path: 'resources/capabilities', extra: true }),
    );

    const result = lint(root);

    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /manifest has unsupported field 'extra'/);
    assert.match(result.output, /0 warning\(s\), 1 failure\(s\)/);
    assert.doesNotMatch(result.output, /packs_path/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint rejects a noncanonical task-state identity without migration guidance', () => {
  const root = rootWithManifest();
  try {
    write(root, '.dude/state/task-state.json', '{"specs/x/tasks.md":{"glyphs":{}}}\n');
    const result = lint(root);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /invalid task-state key 'specs\/x\/tasks\.md'/);
    assert.doesNotMatch(result.output, /migrate/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// T037: lint Check 2b validates the exact task-state schema (not just the top
// object and its keys). A present-but-wrong-schema snapshot is corruption and
// must fail with a reason. The current lint only checks the top object and key
// shape, so these deeper-schema fixtures pass today -> BEHAVIORAL-RED now.
test('lint fails on a wrong-schema task-state snapshot with a reason', () => {
  const cases = [
    {
      name: 'bad glyph value',
      body: `${JSON.stringify(
        { '.dude/specs/x/tasks.md': { glyphs: { 'T001@aaaaaaaa': 'z' }, updated_at: '2026-01-01T00:00:00.000Z' } },
        null,
        2,
      )}\n`,
    },
    {
      name: 'entry missing updated_at',
      body: `${JSON.stringify(
        { '.dude/specs/x/tasks.md': { glyphs: { 'T001@aaaaaaaa': 'x' } } },
        null,
        2,
      )}\n`,
    },
    {
      name: 'entry extra field',
      body: `${JSON.stringify(
        { '.dude/specs/x/tasks.md': { glyphs: {}, updated_at: '2026-01-01T00:00:00.000Z', extra: true } },
        null,
        2,
      )}\n`,
    },
    {
      name: 'bad task key',
      body: `${JSON.stringify(
        { '.dude/specs/x/tasks.md': { glyphs: { nope: 'x' }, updated_at: '2026-01-01T00:00:00.000Z' } },
        null,
        2,
      )}\n`,
    },
  ];

  for (const fixture of cases) {
    const root = rootWithManifest();
    try {
      write(root, '.dude/state/task-state.json', fixture.body);
      const result = lint(root);
      assert.equal(result.code, 1, `${fixture.name}\n${result.output}`);
      // `[FAIL]  <path>  <reason>` — a nonempty reason must follow the path.
      assert.match(result.output, /\.dude\/state\/task-state\.json {2}\S/, fixture.name);
      assert.doesNotMatch(result.output, /0 failure\(s\)/, fixture.name);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

// T037: absence stays clean, and a fully valid snapshot (empty or populated)
// lints clean. These are GREEN now (current lint tolerates them) and lock in the
// same behavior after the strict schema validation lands.
test('lint accepts a valid empty and a valid populated task-state snapshot', () => {
  const emptyRoot = rootWithManifest();
  const populatedRoot = rootWithManifest();
  try {
    write(emptyRoot, '.dude/state/task-state.json', '{}\n');
    const empty = lint(emptyRoot);
    assert.equal(empty.code, 0, empty.output);
    assert.match(empty.output, /0 warning\(s\), 0 failure\(s\)/);

    write(
      populatedRoot,
      '.dude/state/task-state.json',
      `${JSON.stringify(
        {
          '.dude/specs/x/tasks.md': {
            glyphs: { 'T001@aaaaaaaa': 'x', 'T002@bbbbbbbb': ' ' },
            updated_at: '2026-01-01T00:00:00.000Z',
          },
        },
        null,
        2,
      )}\n`,
    );
    const populated = lint(populatedRoot);
    assert.equal(populated.code, 0, populated.output);
    assert.match(populated.output, /0 warning\(s\), 0 failure\(s\)/);
  } finally {
    fs.rmSync(emptyRoot, { recursive: true, force: true });
    fs.rmSync(populatedRoot, { recursive: true, force: true });
  }
});

// FR-029 (T034): lint aggregates the feature library's strict owner-metadata
// diagnostics. A ledger that violates the canonical grammar must be reported
// with its code and exit non-zero. (The 'lint imports the feature library
// directly' guard above stays green because lint.mjs is not modified.)
test('lint reports strict owner-metadata violations from the feature library and exits non-zero', () => {
  const specPath = '.dude/specs/001-x/spec.md';
  const cases = [
    { name: 'noncanonical key', violation: 'priority: high' },
    { name: 'quoted canonical key', violation: '"title": Example' },
    { name: 'unsupported top-level list entry', violation: '- orphan' },
  ];

  for (const fixture of cases) {
    const root = rootWithManifest();
    try {
      write(root, specPath, '# Spec\n');
      const content = ledger({ status: 'defined', specPath })
        .replace(`spec_path: ${specPath}\n---`, `spec_path: ${specPath}\n${fixture.violation}\n---`);
      write(root, '.dude/ideas/001-x.md', content);

      const result = lint(root);

      assert.equal(result.code, 1, `${fixture.name}\n${result.output}`);
      assert.match(result.output, /\.dude\/ideas\/001-x\.md/, fixture.name);
      assert.match(result.output, /FEATURE_FRONTMATTER_MALFORMED/, fixture.name);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

// --- Generated Copilot profiles and packaged configuration -------------------

/** @param {{ name?: string, modelClass?: string, model?: string }} [options] */
function generatedProfile(options = {}) {
  const frontmatter = [
    '---',
    `name: ${options.name || 'Fixture Agent'}`,
    'description: "Agent fixture"',
  ];
  if (options.modelClass) frontmatter.push(`model-class: ${options.modelClass}`);
  if (options.model) frontmatter.push(`model: ${options.model}`);
  frontmatter.push('---');
  return [
    ...frontmatter,
    '',
    COORDINATOR_PARAGRAPH,
    '',
    '## Scope',
    '',
    '- Fixture responsibility.',
    '',
    '## Boundaries',
    '',
    '- Fixture boundary.',
    '',
  ].join('\n');
}

/** @param {string} root @returns {Record<string, string>} */
function snapshotTree(root) {
  /** @type {Record<string, string>} */
  const out = {};
  /** @param {string} directory */
  const visit = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const absolute = path.join(directory, entry.name);
      const relative = path.relative(root, absolute).split(path.sep).join('/');
      if (entry.isDirectory()) visit(absolute);
      else if (entry.isFile()) {
        out[relative] = createHash('sha256').update(fs.readFileSync(absolute)).digest('hex');
      }
    }
  };
  visit(root);
  return out;
}

test('lint fails closed when its packaged model configuration is missing, malformed, or invalid', () => {
  const cases = [
    {
      name: 'missing',
      prepare: (root) => fs.rmSync(path.join(root, ...PACKAGED_CONFIG_REL.split('/'))),
      expected: /cannot read agent model configuration/,
    },
    {
      name: 'malformed',
      prepare: (root) => write(root, PACKAGED_CONFIG_REL, '{"classes":'),
      expected: /has malformed JSON/,
    },
    {
      name: 'invalid',
      prepare: (root) => write(root, PACKAGED_CONFIG_REL, '{"provenance":"2026-08-09"}\n'),
      expected: /is invalid: agent model configuration document is missing required field 'classes'/,
    },
  ];

  for (const fixture of cases) {
    const root = rootWithManifest();
    try {
      fixture.prepare(root);
      const before = snapshotTree(root);

      const result = lint(root);

      assert.equal(result.code, 1, `${fixture.name}\n${result.output}`);
      assert.match(result.output, /\.github\/skills\/dude-engine\/config\/agent-models\.json/, fixture.name);
      assert.match(result.output, fixture.expected, fixture.name);
      assert.deepEqual(snapshotTree(root), before, `${fixture.name} remains read-only`);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('lint scans direct owned Copilot profiles only and ignores dropped target paths', () => {
  const root = rootWithManifest();
  try {
    write(root, '.github/agents/dude-reviewer.agent.md', generatedProfile({ name: 'dude-reviewer' }));
    write(
      root,
      '.github/agents/dude-pack-demo-auditor.agent.md',
      generatedProfile({ name: 'dude-pack-demo-auditor' }),
    );
    write(
      root,
      '.github/agents/nested/dude-reviewer.agent.md',
      generatedProfile({ name: 'nested', modelClass: 'reasoning' }),
    );
    write(root, '.claude/agents/dude-reviewer.md', '---\nmodel-class: reasoning\n---\n');
    write(root, '.github/agents-sdk/dude-reviewer.agent.json', '{ not JSON\n');

    const result = lint(root);

    assert.equal(result.code, 0, result.output);
    assert.doesNotMatch(result.output, /agents-sdk|\.claude|nested/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint rejects model-class only in direct core- and pack-tier Copilot profiles', () => {
  const root = rootWithManifest();
  try {
    write(
      root,
      '.github/agents/dude-reviewer.agent.md',
      generatedProfile({ name: 'dude-reviewer', modelClass: 'reasoning' }),
    );
    write(
      root,
      '.github/agents/dude-pack-demo-auditor.agent.md',
      generatedProfile({ name: 'dude-pack-demo-auditor', modelClass: 'balanced' }),
    );
    write(
      root,
      '.github/agents/dude-local-chef.agent.md',
      generatedProfile({ name: 'dude-local-chef', modelClass: 'balanced' }),
    );

    const result = lint(root);

    assert.equal(result.code, 1, result.output);
    assert.match(
      result.output,
      /\.github\/agents\/dude-reviewer\.agent\.md {2}core-tier generated agent 'dude-reviewer' carries source-only key 'model-class'/,
    );
    assert.match(
      result.output,
      /\.github\/agents\/dude-pack-demo-auditor\.agent\.md {2}pack-tier generated agent 'dude-pack-demo-auditor' carries source-only key 'model-class'/,
    );
    assert.doesNotMatch(result.output, /dude-local-chef.*carries source-only key/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint does not compare a generated Copilot model literal with configuration', () => {
  const root = rootWithManifest();
  try {
    write(
      root,
      '.github/agents/dude-reviewer.agent.md',
      generatedProfile({ name: 'dude-reviewer', model: 'host-rewritten-choice' }),
    );

    const result = lint(root);

    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /0 warning\(s\), 0 failure\(s\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('lint implementation has no dropped target branch imports or scans', () => {
  const source = fs.readFileSync(SCRIPT, 'utf8');

  assert.match(
    source,
    /listFiles\(path\.join\(ROOT, '\.github', 'agents'\), '\.agent\.md'\)/,
  );
  for (const droppedReference of ['CORE_TREES', 'SUPPORT_MATRIX', '.claude', 'agents-sdk']) {
    assert.doesNotMatch(source, new RegExp(droppedReference.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
});

test('Agent Smith preserves the T005-approved frontmatter bytes across its body rewrite', () => {
  const catalog = resolvePackCatalog(REPO_ROOT, readProjectPacksPath(REPO_ROOT));
  const bytes = fs.readFileSync(path.join(catalog, ...AGENT_SMITH_IN_CATALOG));
  const delimiter = Buffer.from('\n---\n');
  const closing = bytes.indexOf(delimiter, Buffer.byteLength('---\n'));
  assert.ok(closing >= 0, 'Agent Smith has a leading frontmatter block');
  const frontmatter = bytes.subarray(0, closing + delimiter.length);
  const body = bytes.subarray(closing + delimiter.length).toString('utf8');

  assert.equal(
    createHash('sha256').update(frontmatter).digest('hex'),
    APPROVED_AGENT_SMITH_FRONTMATTER_SHA256,
  );
  assert.match(body, /src\/config\/agent-models\.json/);
  assert.match(body, /omitting it means the source is a leaf/);
  assert.match(body, /non-empty roster of unique stable stems/);
  assert.match(body, /\["\*"\].*`dude`/);
  assert.match(body, /one output profile per source/);
  assert.match(body, /does not emit effort/);
  assert.match(body, /stable filename stem/);
  assert.match(body, /Only Dude is user-visible/);
  assert.match(body, /documentation-only future adapter contracts/);
});

/* ------------------------------------------- 103 T002 pack mini-app linting */

/**
 * Build a valid `app.json` v1 payload for lint mini-app tests.
 * @param {string} pack
 * @param {string} appId
 * @param {Record<string, unknown>} [overrides]
 */
function lintAppManifest(pack, appId, overrides = {}) {
  return {
    schemaVersion: 1,
    id: appId,
    pack,
    name: `${pack} ${appId}`,
    category: 'Writing',
    icon: 'pen',
    description: `Fixture mini-app ${appId}.`,
    keywords: ['prose'],
    accepts: '.md, .txt',
    entry: 'index.html',
    routes: [
      { kind: 'skill', name: `dude-pack-${pack}-style` },
    ],
    capabilities: {
      invokeRoutes: true,
      output: ['copy', 'diff'],
      fileDrop: {
        extensions: ['.md', '.txt'],
        mimeTypes: ['text/markdown', 'text/plain'],
      },
    },
    ...overrides,
  };
}

/**
 * Install a valid mini-app and its default skill route into a lint fixture root.
 * @param {string} root
 * @param {string} pack
 * @param {string} appId
 * @param {{ manifest?: Record<string, unknown>, recordInProfile?: boolean, writeEntry?: boolean, writeSkill?: boolean }} [options]
 */
function seedInstalledPackApp(root, pack, appId, options = {}) {
  const dirName = `dude-pack-${pack}-${appId}`;
  const appRel = `.github/apps/${dirName}`;
  const skillName = `dude-pack-${pack}-style`;
  const manifest = options.manifest ?? lintAppManifest(pack, appId);
  write(root, `${appRel}/app.json`, `${JSON.stringify(manifest, null, 2)}\n`);
  if (options.writeEntry !== false) {
    write(root, `${appRel}/index.html`, `<!doctype html><title>${dirName}</title>\n`);
  }
  if (options.writeSkill !== false) {
    write(
      root,
      `.github/skills/${skillName}/SKILL.md`,
      `---\nname: ${skillName}\ndescription: "Fixture route skill."\n---\n# Style\n`,
    );
  }
  if (options.recordInProfile !== false) {
    write(
      root,
      '.dude/metadata/profile.md',
      profileDocument({
        installed: {
          [pack]: {
            files: [appRel, `.github/skills/${skillName}`].sort(),
            source: { type: 'local', location: '/catalog' },
          },
        },
      }),
    );
  }
  return { dirName, appRel, skillName };
}

test('103 T002 lint accepts valid installed pack mini-apps recorded in profile or inferred from app.json', () => {
  const recordedRoot = rootWithManifest();
  const unrecordedRoot = rootWithManifest();
  try {
    write(recordedRoot, '.github/agents/dude.agent.md', '---\nname: dude\ndescription: "Coordinator"\n---\n# Dude\n');
    write(
      recordedRoot,
      '.github/agents/dude-pack-demo-worker.agent.md',
      agentDocument({ name: 'Demo Worker' }),
    );
    seedInstalledPackApp(recordedRoot, 'demo', 'polisher', {
      manifest: lintAppManifest('demo', 'polisher', {
        routes: [
          { kind: 'skill', name: 'dude-pack-demo-style' },
          { kind: 'agent', name: 'dude-pack-demo-worker' },
          { kind: 'agent', name: 'dude' },
        ],
      }),
    });
    const recorded = lint(recordedRoot);
    assert.equal(recorded.code, 0, recorded.output);
    assert.match(recorded.output, /0 warning\(s\), 0 failure\(s\)/);

    // Unrecorded app with hyphenated pack name resolves owner via app.json.pack + belongsToPack.
    seedInstalledPackApp(unrecordedRoot, 'fluent-ui', 'studio', { recordInProfile: false });
    const unrecorded = lint(unrecordedRoot);
    assert.equal(unrecorded.code, 0, unrecorded.output);
    assert.match(unrecorded.output, /0 warning\(s\), 0 failure\(s\)/);
  } finally {
    fs.rmSync(recordedRoot, { recursive: true, force: true });
    fs.rmSync(unrecordedRoot, { recursive: true, force: true });
  }
});

test('103 T002 lint fails invalid app.json, namespace mismatch, missing entry, foreign routes, and missing installed routes', () => {
  /** @type {Array<[string, (root: string) => void, RegExp]>} */
  const cases = [
    [
      'malformed app.json',
      (root) => {
        seedInstalledPackApp(root, 'demo', 'polisher');
        write(root, '.github/apps/dude-pack-demo-polisher/app.json', '{not valid json');
      },
      /malformed JSON/i,
    ],
    [
      'unknown field in app.json',
      (root) => {
        seedInstalledPackApp(root, 'demo', 'polisher', {
          manifest: { ...lintAppManifest('demo', 'polisher'), extra: true },
        });
      },
      /unknown key 'extra'/,
    ],
    [
      'app.json pack mismatch against profile owner',
      (root) => {
        seedInstalledPackApp(root, 'demo', 'polisher', {
          manifest: lintAppManifest('demo', 'polisher', { pack: 'other' }),
        });
      },
      /does not match owning pack 'demo'/,
    ],
    [
      'unrecorded directory namespace mismatch against app.json pack',
      (root) => {
        seedInstalledPackApp(root, 'demo', 'polisher', {
          recordInProfile: false,
          manifest: lintAppManifest('demo', 'polisher', { pack: 'other' }),
        });
      },
      /namespace mismatch/,
    ],
    [
      'multi-pack ownership claim',
      (root) => {
        seedInstalledPackApp(root, 'demo', 'polisher', {
          recordInProfile: false,
          manifest: lintAppManifest('demo', 'polisher', { pack: 'clearline & strata' }),
        });
      },
      /invalid single owning pack name/,
    ],
    [
      'missing entry HTML',
      (root) => {
        seedInstalledPackApp(root, 'demo', 'polisher', { writeEntry: false });
      },
      /entry 'index\.html' does not exist/,
    ],
    [
      'foreign-pack route even when target skill exists',
      (root) => {
        write(
          root,
          '.github/skills/dude-pack-other-style/SKILL.md',
          '---\nname: dude-pack-other-style\ndescription: "Foreign skill"\n---\n# Foreign\n',
        );
        seedInstalledPackApp(root, 'demo', 'polisher', {
          manifest: lintAppManifest('demo', 'polisher', {
            routes: [{ kind: 'skill', name: 'dude-pack-other-style' }],
          }),
        });
      },
      /does not belong to owning pack 'demo'/,
    ],
    [
      'project-local route rejected',
      (root) => {
        write(
          root,
          '.github/skills/dude-local-helper/SKILL.md',
          '---\nname: dude-local-helper\ndescription: "Local skill"\n---\n# Local\n',
        );
        seedInstalledPackApp(root, 'demo', 'polisher', {
          manifest: lintAppManifest('demo', 'polisher', {
            routes: [{ kind: 'skill', name: 'dude-local-helper' }],
          }),
        });
      },
      /project-local namespace/,
    ],
    [
      'missing live installed skill route',
      (root) => {
        seedInstalledPackApp(root, 'demo', 'polisher', { writeSkill: false });
      },
      /declared skill route 'dude-pack-demo-style' target '\.github\/skills\/dude-pack-demo-style\/SKILL\.md' is missing/,
    ],
    [
      'missing live installed agent route',
      (root) => {
        seedInstalledPackApp(root, 'demo', 'polisher', {
          manifest: lintAppManifest('demo', 'polisher', {
            routes: [{ kind: 'agent', name: 'dude-pack-demo-missing' }],
          }),
        });
      },
      /declared agent route 'dude-pack-demo-missing' target '\.github\/agents\/dude-pack-demo-missing\.agent\.md' is missing/,
    ],
    [
      'missing core dude agent route',
      (root) => {
        seedInstalledPackApp(root, 'demo', 'polisher', {
          manifest: lintAppManifest('demo', 'polisher', {
            routes: [{ kind: 'agent', name: 'dude' }],
          }),
        });
      },
      /declared agent route 'dude' target '\.github\/agents\/dude\.agent\.md' is missing/,
    ],
    [
      'non-directory pack app entry',
      (root) => {
        write(root, '.github/apps/dude-pack-demo-flat', 'not a directory\n');
      },
      /\.github\/apps\/dude-pack-demo-flat {2}pack app entry must be a regular directory/,
    ],
  ];

  for (const [label, setup, pattern] of cases) {
    const root = rootWithManifest();
    try {
      setup(root);
      const result = lint(root);
      assert.equal(result.code, 1, `${label}: expected exit 1\n${result.output}`);
      assert.match(result.output, pattern, `${label}:\n${result.output}`);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('103 T002 lint fails symlinks in .github/apps root, pack app directories, app contents, and route targets', { skip: process.platform === 'win32' }, () => {
  // 1. Symlinked file inside app directory.
  const inner = rootWithManifest();
  try {
    seedInstalledPackApp(inner, 'demo', 'polisher');
    write(inner, 'outside.js', 'export const x = 1;\n');
    fs.symlinkSync(
      path.join(inner, 'outside.js'),
      path.join(inner, '.github', 'apps', 'dude-pack-demo-polisher', 'link.js'),
    );
    const res = lint(inner);
    assert.equal(res.code, 1, res.output);
    assert.match(res.output, /symbolic link/i);
  } finally {
    fs.rmSync(inner, { recursive: true, force: true });
  }

  // 2. Symlinked pack app directory.
  const dirLink = rootWithManifest();
  try {
    write(dirLink, 'ext/app.json', JSON.stringify(lintAppManifest('demo', 'polisher')));
    write(dirLink, 'ext/index.html', '<!doctype html>\n');
    fs.mkdirSync(path.join(dirLink, '.github', 'apps'), { recursive: true });
    fs.symlinkSync(
      path.join(dirLink, 'ext'),
      path.join(dirLink, '.github', 'apps', 'dude-pack-demo-polisher'),
    );
    const res = lint(dirLink);
    assert.equal(res.code, 1, res.output);
    assert.match(res.output, /pack app directory must not be a symbolic link/);
  } finally {
    fs.rmSync(dirLink, { recursive: true, force: true });
  }

  // 3. Symlinked .github/apps root.
  const rootLink = rootWithManifest();
  try {
    fs.mkdirSync(path.join(rootLink, 'ext-apps'), { recursive: true });
    fs.symlinkSync(path.join(rootLink, 'ext-apps'), path.join(rootLink, '.github', 'apps'));
    const res = lint(rootLink);
    assert.equal(res.code, 1, res.output);
    assert.match(res.output, /\.github\/apps {2}must not be a symbolic link/);
  } finally {
    fs.rmSync(rootLink, { recursive: true, force: true });
  }

  // 4. Symlinked app.json in unrecorded pack app.
  const manifestLink = rootWithManifest();
  try {
    seedInstalledPackApp(manifestLink, 'demo', 'polisher', { recordInProfile: false });
    write(manifestLink, 'ext-app.json', JSON.stringify(lintAppManifest('demo', 'polisher')));
    const manifestPath = path.join(manifestLink, '.github', 'apps', 'dude-pack-demo-polisher', 'app.json');
    fs.rmSync(manifestPath);
    fs.symlinkSync(path.join(manifestLink, 'ext-app.json'), manifestPath);
    const res = lint(manifestLink);
    assert.equal(res.code, 1, res.output);
    assert.match(res.output, /app\.json {2}must not be a symbolic link/);
  } finally {
    fs.rmSync(manifestLink, { recursive: true, force: true });
  }

  // 5. Symlinked route target SKILL.md.
  const routeLink = rootWithManifest();
  try {
    seedInstalledPackApp(routeLink, 'demo', 'polisher');
    write(routeLink, 'ext-skill.md', '---\nname: dude-pack-demo-style\ndescription: "Linked"\n---\n');
    const skillPath = path.join(routeLink, '.github', 'skills', 'dude-pack-demo-style', 'SKILL.md');
    fs.rmSync(skillPath);
    fs.symlinkSync(path.join(routeLink, 'ext-skill.md'), skillPath);
    const res = lint(routeLink);
    assert.equal(res.code, 1, res.output);
    assert.match(res.output, /declared skill route 'dude-pack-demo-style'.*symbolic link/);
  } finally {
    fs.rmSync(routeLink, { recursive: true, force: true });
  }
});

test('103 T002 lint warns on unreserved project-tier .github/apps entries and accepts dude-local-* silently', () => {
  const root = rootWithManifest();
  try {
    write(root, '.github/apps/custom-tool/index.html', '<!doctype html>\n');
    write(root, '.github/apps/dude-local-tool/index.html', '<!doctype html>\n');

    const res = lint(root);
    assert.equal(res.code, 0, res.output);
    assert.match(
      res.output,
      /\[WARN\] {2}\.github\/apps\/custom-tool {2}unreserved project-owned app entry \(rename to \.github\/apps\/dude-local-<slug>\/ to avoid future upstream collisions\)/,
    );
    assert.doesNotMatch(res.output, /dude-local-tool/);
    assert.match(res.output, /1 warning\(s\), 0 failure\(s\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('117 T001 lint accepts valid declarative pack mini-apps and fails forbidden assets, offline exclusions, or capability mismatches', () => {
  const validSurface = (surfaceId = 'demo:polisher') => `${JSON.stringify([
    {
      version: '1.0',
      createSurface: {
        surfaceId,
        catalogId: 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
        components: [
          { id: 'root', component: 'Column', children: ['drop', 'diff', 'copy'] },
          { id: 'drop', component: 'FileDropZone', '@catalogId': 'dude:mini-app', value: { '@path': '/draft/files' } },
          { id: 'diff', component: 'DiffViewer', '@catalogId': 'dude:mini-app', before: { '@path': '/a' }, after: { '@path': '/b' } },
          { id: 'copy', component: 'CopyAction', '@catalogId': 'dude:mini-app', label: 'Copy', content: { '@path': '/b' } },
        ],
        dataModel: { draft: { files: [] }, a: '', b: '' },
      },
    },
  ], null, 2)}\n`;

  const declManifest = (pack, appId, overrides = {}) => {
    const m = lintAppManifest(pack, appId, { kind: 'declarative', surface: 'surface.json', ...overrides });
    delete m.entry;
    return m;
  };

  // Valid installed declarative app passes with 0 warnings and 0 failures.
  const okRoot = rootWithManifest();
  try {
    const { appRel } = seedInstalledPackApp(okRoot, 'demo', 'polisher', {
      manifest: declManifest('demo', 'polisher'),
      writeEntry: false,
    });
    write(okRoot, `${appRel}/surface.json`, validSurface('demo:polisher'));
    const res = lint(okRoot);
    assert.equal(res.code, 0, res.output);
    assert.match(res.output, /0 warning\(s\), 0 failure\(s\)/);
  } finally {
    fs.rmSync(okRoot, { recursive: true, force: true });
  }

  // Invalid declarative cases all fail Check 3d deterministically.
  const failureCases = [
    [
      'stray .html file in declarative app',
      (r) => {
        const { appRel } = seedInstalledPackApp(r, 'demo', 'polisher', {
          manifest: declManifest('demo', 'polisher'),
          writeEntry: true,
        });
        write(r, `${appRel}/surface.json`, validSurface('demo:polisher'));
      },
      /forbidden in declarative mini-apps/,
    ],
    [
      'stray .js file in declarative app',
      (r) => {
        const { appRel } = seedInstalledPackApp(r, 'demo', 'polisher', {
          manifest: declManifest('demo', 'polisher'),
          writeEntry: false,
        });
        write(r, `${appRel}/surface.json`, validSurface('demo:polisher'));
        write(r, `${appRel}/extra.js`, 'export default 1;\n');
      },
      /forbidden in declarative mini-apps/,
    ],
    [
      'offline-excluded Image component in declarative surface',
      (r) => {
        const { appRel } = seedInstalledPackApp(r, 'demo', 'polisher', {
          manifest: declManifest('demo', 'polisher'),
          writeEntry: false,
        });
        write(r, `${appRel}/surface.json`, JSON.stringify([{
          version: '1.0',
          createSurface: {
            surfaceId: 'demo:polisher',
            components: [
              { id: 'root', component: 'Column', children: ['img'] },
              { id: 'img', component: 'Image', url: 'https://example.invalid/x.png' },
            ],
          },
        }]));
      },
      /offline policy|invalid/,
    ],
    [
      'missing declared diff capability for DiffViewer',
      (r) => {
        const { appRel } = seedInstalledPackApp(r, 'demo', 'polisher', {
          manifest: declManifest('demo', 'polisher', {
            capabilities: {
              invokeRoutes: true,
              output: ['copy'],
              fileDrop: { extensions: ['.md', '.txt'], mimeTypes: ['text/markdown', 'text/plain'] },
            },
          }),
          writeEntry: false,
        });
        write(r, `${appRel}/surface.json`, validSurface('demo:polisher'));
      },
      /DiffViewer.*requires "diff"/,
    ],
  ];

  for (const [label, mutate, expectedRe] of failureCases) {
    const r = rootWithManifest();
    try {
      mutate(r);
      const res = lint(r);
      assert.equal(res.code, 1, `expected failure for ${label}:\n${res.output}`);
      assert.match(res.output, expectedRe, `unexpected lint output for ${label}:\n${res.output}`);
    } finally {
      fs.rmSync(r, { recursive: true, force: true });
    }
  }
});
