// @ts-check
/** Unit coverage for the canonical pack profile and its one predecessor transition. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  parseProfileDocument,
  parseProfilePayload,
  resolveProfileArtifact,
  serializeProfileDocument,
  validateCanonicalArtifactPath,
  validateProfile,
} from './profile.mjs';

const AGENT = '.github/agents/dude-pack-demo-worker.agent.md';
const SKILL = '.github/skills/dude-pack-demo-helper';
const REMOTE_COMMIT = 'a'.repeat(40);

/** @param {string} pack */
function agentFor(pack) {
  return `.github/agents/dude-pack-${pack}-worker.agent.md`;
}

/** @returns {string} */
function makeRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'dude-profile-'));
}

/** @param {unknown} payload */
function document(payload) {
  return `# Install Profile\n\n\`\`\`json\n${JSON.stringify(payload, null, 2)}\n\`\`\`\n`;
}

/** @param {Record<string, any>} inventory */
function predecessorDigest(inventory) {
  const payload = {
    version: inventory.version,
    pack: inventory.pack,
    source: inventory.source,
    manifest_sha256: inventory.manifest_sha256,
    artifacts: [...inventory.artifacts].sort((a, b) => a.path.localeCompare(b.path)),
  };
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

/**
 * @param {string} pack
 * @param {{ type: 'library' | 'source', location: string, ref: string }} source
 * @param {string[]} [files]
 */
function predecessorEntry(pack, source, files = [agentFor(pack)]) {
  const artifacts = files.map((artifactPath) => {
    const kind = artifactPath.split('/')[1];
    return {
      path: artifactPath,
      kind,
      source: `${kind}/${artifactPath.split('/').at(-1)}`,
      source_sha256: 'b'.repeat(64),
      installed_sha256: 'c'.repeat(64),
    };
  });
  const inventory = {
    version: 1,
    pack,
    source,
    manifest_sha256: 'a'.repeat(64),
    artifacts,
    digest: '',
  };
  inventory.digest = predecessorDigest(inventory);
  return {
    files: [...files].sort(),
    installed_at: '2026-08-01T12:00:00.000Z',
    inventory,
  };
}

test('serializes and parses only the sorted minimal canonical profile source union', () => {
  // Arrange
  const profile = {
    installed: {
      demo: {
        files: [AGENT, SKILL],
        source: { type: 'local', location: '/catalog/packs' },
      },
      remote: {
        files: [agentFor('remote')],
        source: {
          type: 'remote',
          repository: 'file:///catalog.git',
          requested_ref: 'refs/tags/v1.0.0',
          resolved_commit: REMOTE_COMMIT,
        },
      },
    },
  };

  // Act
  const serialized = serializeProfileDocument(profile);
  const parsed = parseProfileDocument(serialized);

  // Assert
  assert.deepEqual(parsed, profile);
  assert.doesNotMatch(serialized, /enabled_packs|inventory|digest|sha256|installed_at/);
  assert.ok(serialized.indexOf('"demo"') < serialized.indexOf('"remote"'), 'pack keys are sorted');
});

test('canonical records reject unknown fields, duplicate or unsorted files, and invalid source variants', () => {
  // Arrange
  const base = {
    installed: {
      demo: { files: [AGENT], source: { type: 'local', location: '/catalog' } },
    },
  };
  const cases = [
    [{ ...base, enabled_packs: ['demo'] }, /complete predecessor entry/],
    [{ installed: { demo: { ...base.installed.demo, unexpected: true } } }, /unsupported or missing fields/],
    [{ installed: { demo: { ...base.installed.demo, files: [SKILL, AGENT] } } }, /must be sorted/],
    [{ installed: { demo: { ...base.installed.demo, files: [AGENT, AGENT] } } }, /repeats/],
    [{ installed: { demo: { files: [AGENT], source: { type: 'local', location: '/catalog', ref: 'main' } } } }, /exact local identity/],
    [{ installed: { demo: { files: [AGENT], source: { type: 'remote', repository: 'x', requested_ref: 'main', resolved_commit: 'short' } } } }, /exact remote identity/],
  ];

  // Act + Assert
  for (const [candidate, error] of cases) {
    assert.throws(() => validateProfile(candidate), error);
  }
});

test('canonical remote commits normalize only exact Git object widths and retain null transition state', () => {
  // Arrange
  const remote = (resolved_commit) => ({
    installed: {
      demo: {
        files: [AGENT],
        source: {
          type: 'remote',
          repository: 'file:///catalog.git',
          requested_ref: 'main',
          resolved_commit,
        },
      },
    },
  });
  const accepted = [
    ['a'.repeat(40), 'a'.repeat(40)],
    ['B'.repeat(40), 'b'.repeat(40)],
    ['c'.repeat(64), 'c'.repeat(64)],
    ['D'.repeat(64), 'd'.repeat(64)],
  ];
  const rejected = [
    'a'.repeat(39),
    'a'.repeat(41),
    'a'.repeat(63),
    'a'.repeat(65),
    `${'a'.repeat(39)}g`,
  ];

  // Act + Assert
  for (const [input, normalized] of accepted) {
    assert.equal(validateProfile(remote(input)).installed.demo.source.resolved_commit, normalized);
  }
  assert.equal(validateProfile(remote(null)).installed.demo.source.resolved_commit, null);
  for (const input of rejected) {
    assert.throws(() => validateProfile(remote(input)), /exact remote identity/);
  }
});

test('canonical records refuse namespace, traversal, pack-prefix, and cross-pack claims', () => {
  // Arrange
  const candidates = [
    {
      installed: {
        demo: { files: ['.github/agents/dude-pack-other-worker.agent.md'], source: { type: 'local', location: '/catalog' } },
      },
    },
    {
      installed: {
        demo: { files: ['.github/agents/../dude-pack-demo-worker.agent.md'], source: { type: 'local', location: '/catalog' } },
      },
    },
    {
      installed: {
        demo: { files: [AGENT], source: { type: 'local', location: '/catalog' } },
        'demo-extra': { files: ['.github/agents/dude-pack-demo-extra-worker.agent.md'], source: { type: 'local', location: '/catalog' } },
      },
    },
    {
      installed: {
        demo: { files: [AGENT], source: { type: 'local', location: '/catalog' } },
        other: { files: [AGENT], source: { type: 'local', location: '/catalog' } },
      },
    },
  ];

  // Act + Assert
  for (const candidate of candidates) {
    assert.throws(() => validateProfile(candidate), /unsafe|owned|collide|claimed/);
  }
});

test('path resolution refuses unsafe suffixes and symbolic links without following them', () => {
  // Arrange
  const root = makeRoot();
  try {
    const paths = [
      '../.github/agents/dude-pack-demo-worker.agent.md',
      '.github/agents/dude-pack-demo-worker.md',
      '.github/agents/nested/dude-pack-demo-worker.agent.md',
      '.github\\agents\\dude-pack-demo-worker.agent.md',
      '.github/prompts/dude-pack-demo-worker.md',
    ];

    // Act + Assert
    for (const candidate of paths) {
      assert.throws(() => resolveProfileArtifact(root, candidate, 'demo'), /unsafe|approved|owned|supported/);
    }
    fs.mkdirSync(path.join(root, '.github', 'agents'), { recursive: true });
    fs.symlinkSync(path.join(root, 'outside'), path.join(root, '.github', 'agents', 'dude-pack-demo-worker.agent.md'));
    assert.throws(() => resolveProfileArtifact(root, AGENT, 'demo'), /symbolic link/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a complete immediate predecessor converts to an unknown remote commit and canonical round-trips it', () => {
  // Arrange
  const predecessor = {
    enabled_packs: ['demo', 'remote'],
    installed: {
      demo: predecessorEntry('demo', { type: 'library', location: '/catalog/packs', ref: '' }, [AGENT, SKILL]),
      remote: predecessorEntry('remote', { type: 'source', location: 'file:///catalog.git', ref: 'stable' }),
    },
  };

  // Act
  const converted = parseProfileDocument(document(predecessor));
  const canonical = serializeProfileDocument(converted);
  const reparsed = parseProfileDocument(canonical);

  // Assert
  assert.deepEqual(converted, {
    installed: {
      demo: { files: [AGENT, SKILL], source: { type: 'local', location: '/catalog/packs' } },
      remote: {
        files: [agentFor('remote')],
        source: { type: 'remote', repository: 'file:///catalog.git', requested_ref: 'stable', resolved_commit: null },
      },
    },
  });
  assert.deepEqual(reparsed, converted);
  assert.doesNotMatch(canonical, /enabled_packs|inventory|digest|sha256|installed_at/);
});

test('predecessor conversion binds each digest-consistent artifact kind to its exact installation root', () => {
  // Arrange
  const valid = {
    enabled_packs: ['demo'],
    installed: {
      demo: predecessorEntry('demo', { type: 'library', location: '/catalog/packs', ref: '' }),
    },
  };
  const wrongKind = structuredClone(valid);
  const artifact = wrongKind.installed.demo.inventory.artifacts[0];
  artifact.kind = 'skills';
  artifact.source = 'skills/dude-pack-demo-worker.agent.md';
  wrongKind.installed.demo.inventory.digest = predecessorDigest(wrongKind.installed.demo.inventory);
  const bytes = Buffer.from(document(wrongKind));

  // Act + Assert
  assert.deepEqual(parseProfileDocument(document(valid)).installed.demo.files, [AGENT], 'valid artifact binding must still convert');
  assert.throws(
    () => parseProfileDocument(bytes),
    /inconsistent predecessor artifact bindings/,
    'an agent-root path relabeled as skills must not convert merely because its digest matches',
  );
  assert.deepEqual(bytes, Buffer.from(document(wrongKind)), 'rejected predecessor bytes changed');
});

test('only complete predecessor profiles convert and every refusal leaves profile bytes unchanged', () => {
  // Arrange
  const valid = {
    enabled_packs: ['demo'],
    installed: {
      demo: predecessorEntry('demo', { type: 'library', location: '/catalog/packs', ref: '' }),
    },
  };
  const cases = [
    ['inventory-less', (value) => { delete value.installed.demo.inventory; }],
    ['unsupported version', (value) => { value.installed.demo.inventory.version = 2; }],
    ['malformed hash', (value) => { value.installed.demo.inventory.artifacts[0].installed_sha256 = 'bad'; }],
    ['wrong digest', (value) => { value.installed.demo.inventory.digest = 'f'.repeat(64); }],
    ['mixed old/new', (value) => { delete value.installed.demo.installed_at; }],
    ['unknown field', (value) => { value.installed.demo.inventory.extra = true; }],
    ['enabled ghost', (value) => { value.enabled_packs = ['demo', 'ghost']; }],
    ['unsafe file', (value) => { value.installed.demo.files = ['.github/agents/../dude-pack-demo-worker.agent.md']; }],
    ['ambiguous source', (value) => { value.installed.demo.inventory.source = { type: 'source', location: 'relative', ref: '' }; }],
  ];

  // Act + Assert
  for (const [label, mutate] of cases) {
    const candidate = structuredClone(valid);
    mutate(candidate);
    const bytes = Buffer.from(document(candidate));
    assert.throws(() => parseProfileDocument(bytes), /profile\.md/);
    assert.deepEqual(bytes, Buffer.from(document(candidate)), `${label}: parser mutated its input bytes`);
  }
});

// 096 T013: the explicit custom marker and a custom remote's folder.

const CUSTOM_REPOSITORY = 'https://github.com/acme/tools';

test('096 T013 marked local and remote sources round-trip their full locations beside unmarked built-ins', () => {
  // Arrange: the custom remote shares its repository with an unmarked record, so
  // only the marker distinguishes them.
  const profile = {
    installed: {
      builtin: { files: [agentFor('builtin')], source: { type: 'local', location: '/catalog/packs' } },
      folder: {
        files: [agentFor('folder')],
        source: {
          type: 'remote',
          repository: CUSTOM_REPOSITORY,
          requested_ref: 'main',
          resolved_commit: REMOTE_COMMIT,
          custom: true,
          folder: 'dude/packs',
        },
      },
      root: {
        files: [agentFor('root')],
        source: { type: 'remote', repository: 'file:///srv/packs.git', requested_ref: 'release', resolved_commit: null, custom: true },
      },
      single: {
        files: [agentFor('single'), '.github/skills/dude-pack-single-helper'],
        source: { type: 'local', location: 'C:\\Work\\team\\single', custom: true },
      },
      team: { files: [agentFor('team')], source: { type: 'local', location: '/work/team-packs', custom: true } },
      upstream: {
        files: [agentFor('upstream')],
        source: { type: 'remote', repository: CUSTOM_REPOSITORY, requested_ref: 'main', resolved_commit: REMOTE_COMMIT },
      },
    },
  };
  const spelled = structuredClone(profile);
  spelled.installed.folder.source.folder = './dude\\packs/';

  // Act
  const serialized = serializeProfileDocument(profile);
  const parsed = parseProfileDocument(serialized);
  const payload = /** @type {any} */ (parseProfilePayload(serialized));
  const normalized = parseProfileDocument(document(spelled));

  // Assert
  assert.deepEqual(parsed, profile, 'every marker, folder, location, ref, and file list survives');
  assert.equal(serializeProfileDocument(parsed), serialized, 'canonical bytes are stable');
  assert.deepEqual(Object.keys(payload.installed.team.source), ['type', 'location', 'custom']);
  assert.deepEqual(
    Object.keys(payload.installed.folder.source),
    ['type', 'repository', 'requested_ref', 'resolved_commit', 'custom', 'folder'],
  );
  assert.deepEqual(Object.keys(payload.installed.root.source), ['type', 'repository', 'requested_ref', 'resolved_commit', 'custom']);
  assert.deepEqual(Object.keys(payload.installed.builtin.source), ['type', 'location']);
  assert.deepEqual(Object.keys(payload.installed.upstream.source), ['type', 'repository', 'requested_ref', 'resolved_commit']);
  assert.deepEqual(normalized, profile, 'a folder is kept in its normalized catalog-path spelling');
});

test('096 T013 unmarked records stay built-in and byte-stable whatever location they record', () => {
  // Arrange: pre-change shapes, including obsolete absolute catalogs from either
  // platform and a repository that a saved custom source could also name.
  const profile = {
    installed: {
      legacy: { files: [agentFor('legacy')], source: { type: 'local', location: '/Users/someone/work/dude/library/packs' } },
      saved: {
        files: [agentFor('saved')],
        source: { type: 'remote', repository: CUSTOM_REPOSITORY, requested_ref: 'main', resolved_commit: null },
      },
      windows: { files: [agentFor('windows')], source: { type: 'local', location: 'C:\\Work\\dude\\library\\packs' } },
    },
  };
  const predecessor = {
    enabled_packs: ['old'],
    installed: { old: predecessorEntry('old', { type: 'source', location: '/Users/someone/team-packs', ref: '' }) },
  };

  // Act
  const serialized = serializeProfileDocument(profile);
  const parsed = parseProfileDocument(serialized);
  const converted = parseProfileDocument(document(predecessor));

  // Assert
  assert.equal(
    /```json\n([\s\S]*?)\n```/.exec(serialized)?.[1],
    JSON.stringify(profile, null, 2),
    'unmarked records emit exactly the pre-change canonical JSON',
  );
  assert.deepEqual(parsed, profile, 'no marker or folder is added on read');
  assert.equal(serializeProfileDocument(parsed), serialized);
  assert.deepEqual(converted.installed.old.source, { type: 'local', location: '/Users/someone/team-packs' });
  assert.doesNotMatch(serialized + serializeProfileDocument(converted), /"custom"|"folder"/);
});

test('096 T013 readers and writers accept only a literal true marker and a valid custom remote folder', () => {
  // Arrange
  const local = { type: 'local', location: '/work/team-packs' };
  const remote = { type: 'remote', repository: CUSTOM_REPOSITORY, requested_ref: 'main', resolved_commit: REMOTE_COMMIT };
  const invalidFolders = [
    '', ' ', '/packs', 'C:\\packs', 'C:packs', `${CUSTOM_REPOSITORY}/tree/main/packs`, 'git@github.com:acme/tools',
    '../packs', 'dude/../../packs', '.', './', 'dude//packs', 7, null, ['packs'],
  ];
  /** @type {Array<[Record<string, unknown>, RegExp]>} */
  const cases = [
    ...[false, 'true', 1, 0, null, {}, []].flatMap((custom) => /** @type {Array<[Record<string, unknown>, RegExp]>} */ ([
      [{ ...local, custom }, /source\.custom must be true, or absent for a built-in source/],
      [{ ...remote, custom }, /source\.custom must be true, or absent for a built-in source/],
    ])),
    [{ ...local, folder: 'packs' }, /source\.folder is supported only on a custom remote source/],
    [{ ...local, custom: true, folder: 'packs' }, /source\.folder is supported only on a custom remote source/],
    [{ ...remote, folder: 'packs' }, /source\.folder is supported only on a custom remote source/],
    ...invalidFolders.map((folder) => /** @type {[Record<string, unknown>, RegExp]} */ (
      [{ ...remote, custom: true, folder }, /source\.folder must /])),
    ...['team-packs', './team-packs', 'file:///work/team-packs'].map((location) => /** @type {[Record<string, unknown>, RegExp]} */ (
      [{ ...local, custom: true, location }, /source\.location must be an absolute folder for a custom source/])),
    [{ ...local, custom: true, ref: 'main' }, /exact local identity/],
    [{ ...remote, custom: true, ref: 'main' }, /exact remote identity/],
    [{ ...remote, custom: true, folder: 'packs', packs_path: 'packs' }, /exact remote identity/],
  ];

  // Act + Assert
  for (const [source, error] of cases) {
    const candidate = { installed: { demo: { files: [AGENT], source } } };
    const bytes = Buffer.from(document(candidate));
    assert.throws(() => parseProfileDocument(bytes), error, `read ${JSON.stringify(source)}`);
    assert.throws(() => serializeProfileDocument(/** @type {any} */ (candidate)), error, `write ${JSON.stringify(source)}`);
    assert.deepEqual(bytes, Buffer.from(document(candidate)), 'a refusal changed its input bytes');
  }
  assert.throws(
    () => serializeProfileDocument(/** @type {any} */ ({ installed: { demo: { files: [AGENT], source: { ...local, custom: undefined } } } })),
    /source\.custom must be true, or absent for a built-in source/,
    'a writer omits the marker rather than setting it to undefined',
  );
});

test('096 T013 a marked source keeps the installed entry shape and its file ownership rules', () => {
  // Arrange
  const marked = {
    type: 'remote',
    repository: CUSTOM_REPOSITORY,
    requested_ref: 'main',
    resolved_commit: REMOTE_COMMIT,
    custom: true,
    folder: 'dude/packs',
  };
  const profile = { installed: { demo: { files: [AGENT, SKILL], source: marked } } };
  const refused = [
    [{ installed: { demo: { files: [AGENT], source: { type: 'local', location: '/work/team-packs' }, custom: true } } }, /unsupported or missing fields/],
    [{ installed: { demo: { files: ['.github/agents/dude-pack-other-worker.agent.md'], source: marked } } }, /not owned by pack 'demo'/],
    [{ installed: { demo: { files: [SKILL, AGENT], source: marked } } }, /must be sorted/],
  ];
  const root = makeRoot();
  try {
    // Act
    const parsed = parseProfileDocument(serializeProfileDocument(profile, { root }), { root });

    // Assert
    assert.deepEqual(parsed.installed.demo, profile.installed.demo, 'a marked entry keeps exactly its files and source');
    for (const [candidate, error] of refused) {
      assert.throws(() => validateProfile(candidate, { root }), /** @type {RegExp} */ (error));
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('103 T001 canonical profiles accept .github/apps/dude-pack-<pack>-<slug> while predecessor validation stays unchanged', () => {
  const APP = '.github/apps/dude-pack-demo-prose-polisher';
  const profile = {
    installed: {
      demo: {
        files: [AGENT, APP, SKILL],
        source: { type: 'local', location: '/catalog/packs' },
      },
    },
  };

  // Rootless canonical validation & round-trip serialization accept apps.
  validateCanonicalArtifactPath(APP, 'demo');
  const serialized = serializeProfileDocument(profile);
  const parsed = parseProfileDocument(serialized);
  assert.deepEqual(parsed, profile);

  // Rootless canonical validation refuses foreign, nested, traversal, and empty-slug app paths.
  for (const bad of [
    '.github/apps/dude-pack-other-app',
    '.github/apps/dude-pack-demo-',
    '.github/apps/dude-pack-demo-app/index.html',
    '.github/apps/../dude-pack-demo-app',
    '.github/apps/custom',
  ]) {
    assert.throws(() => validateCanonicalArtifactPath(bad, 'demo'), /unsafe|outside|owned/);
  }

  // resolveProfileArtifact accepts regular/missing app dirs and refuses symlinked app dirs.
  const root = makeRoot();
  try {
    assert.equal(
      resolveProfileArtifact(root, APP, 'demo'),
      path.join(root, '.github', 'apps', 'dude-pack-demo-prose-polisher'),
    );
    const parsedWithRoot = parseProfileDocument(serialized, { root });
    assert.deepEqual(parsedWithRoot, profile);

    fs.mkdirSync(path.join(root, '.github', 'apps'), { recursive: true });
    fs.symlinkSync(
      path.join(root, 'outside'),
      path.join(root, '.github', 'apps', 'dude-pack-demo-prose-polisher'),
    );
    assert.throws(() => resolveProfileArtifact(root, APP, 'demo'), /symbolic link/);
    assert.throws(() => parseProfileDocument(serialized, { root }), /symbolic link/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }

  // Legacy predecessor profiles still refuse `apps` because PREDECESSOR_KINDS is unchanged.
  const predecessorWithApp = {
    enabled_packs: ['demo'],
    installed: {
      demo: predecessorEntry('demo', { type: 'library', location: '/catalog/packs', ref: '' }, [AGENT, APP]),
    },
  };
  assert.throws(
    () => parseProfileDocument(document(predecessorWithApp)),
    /malformed predecessor artifact/,
  );
});

test('104 T001 canonical exclude_apps round-trips only when literal true and refuses contradictory app paths', () => {
  const APP = '.github/apps/dude-pack-demo-prose-polisher';
  const baseProfile = {
    installed: {
      demo: {
        files: [AGENT, SKILL],
        source: { type: 'local', location: '/catalog/packs' },
      },
    },
  };
  const excludedProfile = {
    installed: {
      demo: {
        files: [AGENT, SKILL],
        source: { type: 'local', location: '/catalog/packs' },
        exclude_apps: /** @type {const} */ (true),
      },
    },
  };

  // Omitted exclude_apps keeps serialized profile byte-identical without mentioning exclude_apps.
  const baseSerialized = serializeProfileDocument(baseProfile);
  assert.doesNotMatch(baseSerialized, /exclude_apps/);
  assert.deepEqual(parseProfileDocument(baseSerialized), baseProfile);

  // Literal true exclude_apps round-trips canonically.
  const excludedSerialized = serializeProfileDocument(excludedProfile);
  assert.match(excludedSerialized, /"exclude_apps": true/);
  assert.deepEqual(parseProfileDocument(excludedSerialized), excludedProfile);

  // Non-true values for exclude_apps are rejected on both parse and serialize.
  for (const bad of [false, 'true', 1, 0, null, {}, [], undefined]) {
    const candidate = {
      installed: {
        demo: {
          files: [AGENT, SKILL],
          source: { type: 'local', location: '/catalog/packs' },
          exclude_apps: bad,
        },
      },
    };
    assert.throws(
      () => validateProfile(candidate),
      /exclude_apps must be true, or absent when pack apps are included/,
      `validateProfile(${JSON.stringify(bad)})`,
    );
    assert.throws(
      () => serializeProfileDocument(/** @type {any} */ (candidate)),
      /exclude_apps must be true, or absent when pack apps are included/,
      `serializeProfileDocument(${JSON.stringify(bad)})`,
    );
  }

  // Contradictory entry setting exclude_apps: true while recording .github/apps/* is refused.
  const contradictory = {
    installed: {
      demo: {
        files: [AGENT, APP, SKILL],
        source: { type: 'local', location: '/catalog/packs' },
        exclude_apps: /** @type {const} */ (true),
      },
    },
  };
  assert.throws(
    () => validateProfile(contradictory),
    /cannot set exclude_apps while recording \.github\/apps\/ files/,
  );
  assert.throws(
    () => serializeProfileDocument(contradictory),
    /cannot set exclude_apps while recording \.github\/apps\/ files/,
  );
});
