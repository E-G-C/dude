// @ts-check
/**
 * Conformance, security, and surface-agnostic extension tests for the
 * pure zero-dependency internal A2UI v1.0 protocol core (`lib/a2ui.mjs`).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  A2UI_EXCLUDED_COMPONENTS,
  A2UI_EXCLUDED_FUNCTIONS,
  A2UI_LIMITS,
  A2uiError,
  DEFAULT_A2UI_CATALOG_ID,
  buildA2uiSummary,
  compileLinearRegex,
  createA2uiRegistry,
  evaluateA2uiChecks,
  getPointer,
  hasInteractiveA2uiControls,
  isSafeRegexPattern,
  parseA2uiSurface,
  parsePointer,
  renderA2uiTextFallback,
  resolveDynamic,
  setPointer,
  validateA2uiSubmission,
} from './lib/a2ui.mjs';

const A2UI_SOURCE_PATH = fileURLToPath(new URL('./lib/a2ui.mjs', import.meta.url));

test('lib/a2ui.mjs has zero node:* imports, zero Buffer calls, and zero dynamic new RegExp calls', () => {
  const source = fs.readFileSync(A2UI_SOURCE_PATH, 'utf8');
  assert.doesNotMatch(source, /\bfrom\s+['"]node:/, 'must not import node:* builtins');
  assert.doesNotMatch(source, /\brequire\s*\(\s*['"]node:/, 'must not require node:* builtins');
  // Check code outside comments for Buffer identifier usage and backtracking new RegExp calls.
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(withoutComments, /\bBuffer\b/, 'must use TextEncoder/TextDecoder instead of Buffer');
  assert.doesNotMatch(withoutComments, /\bnew\s+RegExp\b/, 'must use linear-time Thompson NFA instead of backtracking new RegExp');
  assert.equal(DEFAULT_A2UI_CATALOG_ID, 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json');
  assert.ok(Object.isFrozen(A2UI_LIMITS));
  assert.ok(Object.isFrozen(A2UI_EXCLUDED_COMPONENTS));
  assert.ok(Object.isFrozen(A2UI_EXCLUDED_FUNCTIONS));
  assert.deepEqual(Object.keys(A2UI_EXCLUDED_COMPONENTS).sort(), ['AudioPlayer', 'Image', 'Video']);
  assert.deepEqual(Object.keys(A2UI_EXCLUDED_FUNCTIONS), ['openUrl']);
});

test('parses, normalizes, freezes, and idempotently re-parses all 15 supported A2UI v1.0 components', () => {
  const envelope = {
    version: '1.0',
    surfaceId: 'surface-all-15',
    dataModel: {
      strategy: 'full',
      topics: ['chips', 'slider'],
      theme: 'clearline',
      chips: ['tabs'],
      agree: true,
      handle: 'eg-review',
      notes: 'Multiline\nnote',
      count: 42,
      email: 'reviewer@example.com',
      secret: 'top-secret-token',
      limit: 64,
      targetDate: '2026-12-15',
      targetTime: '14:30',
      targetDateTime: '2026-12-15T14:30',
    },
    components: [
      { id: 'root', component: 'Column', children: ['hdr', 'div1', 'tabs', 'card', 'list', 'modal', 'actions'] },
      { id: 'hdr', component: 'Row', align: 'start', children: ['ic1', 'tx1'] },
      { id: 'ic1', component: 'Icon', name: 'info' },
      { id: 'tx1', component: 'Text', variant: 'h3', text: 'Configure rollout' },
      { id: 'div1', component: 'Divider', axis: 'horizontal' },
      {
        id: 'tabs',
        component: 'Tabs',
        tabItems: [
          { title: 'Choices', child: 'tab-choices' },
          { title: 'Fields', child: 'tab-fields' },
        ],
      },
      {
        id: 'tab-choices',
        component: 'Column',
        children: ['cp-radio', 'cp-check', 'cp-select', 'cp-chips', 'cb-agree'],
      },
      {
        id: 'cp-radio',
        component: 'ChoicePicker',
        variant: 'radio',
        label: 'Rollout strategy',
        hint: 'Pick one plan.',
        value: { path: '/strategy' },
        options: [
          { value: 'full', label: 'Full 15 controls', description: 'Ship all safe Basic Catalog controls.' },
          { value: 'partial', label: 'Partial controls', description: 'Defer additive controls.' },
        ],
        checks: [{ condition: { call: 'required', args: { value: { path: '/strategy' } } }, message: 'Strategy required.' }],
      },
      {
        id: 'cp-check',
        component: 'ChoicePicker',
        variant: 'checkboxes',
        label: 'Priority topics',
        value: { path: '/topics' },
        maxAllowedSelections: 3,
        options: [
          { value: 'chips', label: 'Chips' },
          { value: 'slider', label: 'Slider' },
          { value: 'tabs', label: 'Tabs' },
          { value: 'modal', label: 'Modal' },
        ],
      },
      {
        id: 'cp-select',
        component: 'ChoicePicker',
        variant: 'select',
        filterable: true,
        label: 'Reference theme',
        placeholder: 'Choose a theme',
        value: { path: '/theme' },
        options: [
          { value: 'clearline', label: 'Clearline' },
          { value: 'dude', label: 'Dude' },
          { value: 'strata', label: 'Strata' },
        ],
      },
      {
        id: 'cp-chips',
        component: 'ChoicePicker',
        variant: 'chips',
        label: 'Focus chips',
        value: { path: '/chips' },
        options: [
          { value: 'tabs', label: 'Tabs' },
          { value: 'slider', label: 'Slider' },
        ],
      },
      {
        id: 'cb-agree',
        component: 'CheckBox',
        label: 'Enforce gzip budget',
        hint: 'Keeps assets <= 358,400 B.',
        value: { path: '/agree' },
      },
      {
        id: 'tab-fields',
        component: 'Column',
        children: ['tf-short', 'tf-long', 'tf-num', 'tf-email', 'tf-secret', 'sl-limit', 'dt-date', 'dt-time', 'dt-both'],
      },
      {
        id: 'tf-short',
        component: 'TextField',
        variant: 'shortText',
        label: 'Reviewer handle',
        placeholder: 'e.g. eg-review',
        value: { path: '/handle' },
        checks: [
          { call: 'required', message: 'Handle is required.' },
          { call: 'length', args: { min: 3, max: 32 }, message: '3-32 chars.' },
          { call: 'regex', args: { pattern: '^[a-z0-9][a-z0-9._-]*$' }, message: 'Lowercase slug only.' },
        ],
      },
      { id: 'tf-long', component: 'TextField', variant: 'longText', label: 'Detailed notes', value: { path: '/notes' } },
      { id: 'tf-num', component: 'TextField', variant: 'number', label: 'Expected count', value: { path: '/count' } },
      { id: 'tf-email', component: 'TextField', variant: 'email', label: 'Reviewer email', value: { path: '/email' } },
      { id: 'tf-secret', component: 'TextField', variant: 'obscured', label: 'Access token', value: { path: '/secret' } },
      { id: 'sl-limit', component: 'Slider', label: 'Max components', min: 16, max: 128, step: 8, unit: 'components', value: { path: '/limit' } },
      { id: 'dt-date', component: 'DateTimeInput', label: 'Target date', enableDate: true, enableTime: false, min: '2026-12-01', max: '2027-03-31', value: { path: '/targetDate' } },
      { id: 'dt-time', component: 'DateTimeInput', label: 'Target time', enableDate: false, enableTime: true, min: '08:00', max: '18:00', value: { path: '/targetTime' } },
      { id: 'dt-both', component: 'DateTimeInput', label: 'Target slot', enableDate: true, enableTime: true, min: '2026-12-01T00:00', max: '2027-03-31T23:59', value: { path: '/targetDateTime' } },
      { id: 'card', component: 'Card', title: 'Summary card', child: 'card-text' },
      { id: 'card-text', component: 'Text', variant: 'caption', text: { call: 'formatString', args: { value: 'Handle: ${/handle}' } } },
      { id: 'list', component: 'List', direction: 'vertical', align: 'stretch', children: ['list-item'] },
      { id: 'list-item', component: 'Text', text: 'Offline CSP enforced.' },
      // Upstream aliases entryPointChild / contentChild normalize cleanly to trigger / content.
      { id: 'modal', component: 'Modal', entryPointChild: 'modal-trigger', contentChild: 'modal-content', title: 'Details' },
      { id: 'modal-trigger', component: 'Text', text: 'Compare options' },
      { id: 'modal-content', component: 'Text', text: 'Modal body content.' },
      { id: 'actions', component: 'Row', children: ['btn-submit'] },
      { id: 'btn-submit', component: 'Button', variant: 'primary', label: 'Submit choices', action: { event: { name: 'submit_scope', context: { handle: { path: '/handle' } } } } },
    ],
  };

  const surface = parseA2uiSurface(envelope);
  assert.equal(surface.version, '1.0');
  assert.equal(surface.surfaceId, 'surface-all-15');
  assert.equal(surface.catalogId, DEFAULT_A2UI_CATALOG_ID);
  assert.equal(surface.rootId, 'root');
  assert.deepEqual(surface.degradedNodes, []);
  assert.deepEqual(surface.submitActions, ['submit_scope']);
  assert.equal(surface.componentsById.modal.trigger, 'modal-trigger');
  assert.equal(surface.componentsById.modal.content, 'modal-content');
  assert.equal(Object.hasOwn(surface.componentsById.modal, 'entryPointChild'), false);
  assert.ok(Object.isFrozen(surface));
  assert.ok(Object.isFrozen(surface.componentsById));
  assert.ok(Object.isFrozen(surface.componentsById.root));
  assert.ok(Object.isFrozen(surface.initialDataModel));

  // Idempotent re-parse over JSON serialization boundary (as sent over GET /api/needs-you).
  const roundTripped = parseA2uiSurface(JSON.parse(JSON.stringify(surface)));
  assert.deepEqual(roundTripped, surface);

  // Validate full submission and verify summary rows.
  const validated = validateA2uiSubmission(surface, surface.initialDataModel, '  Ship it  ');
  assert.equal(validated.ok, true);
  assert.deepEqual(validated.errors, []);

  const summary = buildA2uiSummary(surface, validated.dataModel, '  Ship it  ');
  assert.deepEqual(summary, [
    { label: 'Rollout strategy', value: 'Full 15 controls' },
    { label: 'Priority topics', value: 'Chips; Slider' },
    { label: 'Reference theme', value: 'Clearline' },
    { label: 'Focus chips', value: 'Tabs' },
    { label: 'Enforce gzip budget', value: 'Yes' },
    { label: 'Reviewer handle', value: 'eg-review' },
    { label: 'Detailed notes', value: 'Multiline\nnote' },
    { label: 'Expected count', value: '42' },
    { label: 'Reviewer email', value: 'reviewer@example.com' },
    { label: 'Access token', value: '••••••••' },
    { label: 'Max components', value: '64 components' },
    { label: 'Target date', value: 'Dec 15, 2026' },
    { label: 'Target time', value: '14:30' },
    { label: 'Target slot', value: 'Dec 15, 2026 · 14:30' },
    { label: 'Note', value: '  Ship it  ' },
  ]);

  // Deterministic plain-text chat fallback contains zero raw A2UI JSON.
  const fallback = renderA2uiTextFallback(surface);
  assert.match(fallback, /1\. Rollout strategy \(choose one\)/);
  assert.match(fallback, /1\) Full 15 controls — Ship all safe Basic Catalog controls\./);
  assert.match(fallback, /Max components \(range 16-128 components, step 8\)/);
  assert.match(fallback, /Target date \(YYYY-MM-DD, min 2026-12-01, max 2027-03-31\)/);
  assert.doesNotMatch(fallback, /[{}]|"components"|"surfaceId"|"version"/);
});

test('supports v1.0 message-array envelopes (wrapped and bare) and rejects deleted or multi-surface envelopes', () => {
  const messages = [
    { version: '1.0', createSurface: { surfaceId: 's-msg', catalogId: DEFAULT_A2UI_CATALOG_ID } },
    {
      version: '1.0',
      updateComponents: {
        surfaceId: 's-msg',
        components: [
          { id: 'root', component: 'Column', children: ['q1'] },
          {
            id: 'q1',
            component: 'ChoicePicker',
            variant: 'mutuallyExclusive',
            label: 'Mode',
            value: { path: '/prefs/mode' },
            options: [
              { value: 'fast', label: 'Fast' },
              { value: 'safe', label: 'Safe' },
            ],
          },
        ],
      },
    },
    { version: '1.0', updateDataModel: { surfaceId: 's-msg', path: '/', value: { prefs: { mode: 'safe' } } } },
    { version: '1.0', updateDataModel: { surfaceId: 's-msg', path: '/prefs/mode', value: 'fast' } },
  ];

  const fromWrapped = parseA2uiSurface({ version: '1.0', messages });
  const fromBare = parseA2uiSurface(messages);
  assert.deepEqual(fromWrapped, fromBare);
  assert.equal(fromWrapped.surfaceId, 's-msg');
  assert.equal(fromWrapped.componentsById.q1.variant, 'radio');
  assert.deepEqual(fromWrapped.initialDataModel, { prefs: { mode: 'fast' } });

  // Deleted surface is rejected.
  assert.throws(
    () => parseA2uiSurface([...messages, { version: '1.0', deleteSurface: { surfaceId: 's-msg' } }]),
    (err) => err instanceof A2uiError && err.code === 'surface_deleted',
  );

  // Multiple surface IDs in one envelope are rejected.
  assert.throws(
    () => parseA2uiSurface([
      { version: '1.0', createSurface: { surfaceId: 's-one' } },
      { version: '1.0', createSurface: { surfaceId: 's-two' } },
    ]),
    (err) => err instanceof A2uiError && err.code === 'multiple_surfaces',
  );
});

test('implements all 13 standard A2UI v1.0 client-side functions cleanly', () => {
  const registry = createA2uiRegistry();
  const dm = {
    name: 'Ada',
    empty: '',
    items: ['a', 'b'],
    emptyList: [],
    price: 1234.5,
    qty: 1,
    date: '2026-12-15',
    email: 'ada@example.com',
    badEmail: 'not-an-email',
    flag: true,
    off: false,
  };

  // Validation (5)
  assert.equal(resolveDynamic({ call: 'required', args: { value: { path: '/name' } } }, dm, registry), true);
  assert.equal(resolveDynamic({ call: 'required', args: { value: { path: '/empty' } } }, dm, registry), false);
  assert.equal(resolveDynamic({ call: 'required', args: { value: { path: '/items' } } }, dm, registry), true);
  assert.equal(resolveDynamic({ call: 'required', args: { value: { path: '/emptyList' } } }, dm, registry), false);
  assert.equal(resolveDynamic({ call: 'required', args: { value: { path: '/off' } } }, dm, registry), false);

  assert.equal(resolveDynamic({ call: 'regex', args: { value: { path: '/name' }, pattern: '^[A-Z][a-z]+$' } }, dm, registry), true);
  assert.equal(resolveDynamic({ call: 'regex', args: { value: '123', pattern: '^[A-Z][a-z]+$' } }, dm, registry), false);

  assert.equal(resolveDynamic({ call: 'length', args: { value: { path: '/name' }, min: 2, max: 5 } }, dm, registry), true);
  assert.equal(resolveDynamic({ call: 'length', args: { value: { path: '/name' }, min: 4 } }, dm, registry), false);
  assert.equal(resolveDynamic({ call: 'length', args: { value: { path: '/items' }, min: 1, max: 2 } }, dm, registry), true);

  assert.equal(resolveDynamic({ call: 'numeric', args: { value: { path: '/price' }, min: 100, max: 2000 } }, dm, registry), true);
  assert.equal(resolveDynamic({ call: 'numeric', args: { value: { path: '/price' }, max: 100 } }, dm, registry), false);
  assert.equal(resolveDynamic({ call: 'numeric', args: { value: '' } }, dm, registry), false);
  assert.equal(resolveDynamic({ call: 'numeric', args: { value: false } }, dm, registry), false);

  assert.equal(resolveDynamic({ call: 'email', args: { value: { path: '/email' } } }, dm, registry), true);
  assert.equal(resolveDynamic({ call: 'email', args: { value: { path: '/badEmail' } } }, dm, registry), false);
  assert.equal(resolveDynamic({ call: 'email', args: { value: 'a..b@example.com' } }, dm, registry), false);

  // Formatting (5)
  assert.equal(
    resolveDynamic({ call: 'formatString', args: { value: 'Hello ${/name}!' } }, dm, registry),
    'Hello Ada!',
  );
  assert.equal(
    resolveDynamic({ call: 'formatString', args: { template: 'Hi {who}', values: { who: { path: '/name' } } } }, dm, registry),
    'Hi Ada',
  );
  // Single-pass formatString never re-interpolates replacement values in either direction.
  assert.equal(
    resolveDynamic(
      { call: 'formatString', args: { template: 'Hi {who}', values: { who: '${/name}' } } },
      dm,
      registry,
    ),
    'Hi ${/name}',
  );
  assert.equal(
    resolveDynamic(
      { call: 'formatString', args: { value: 'Raw: ${/lit}', values: { secret: 'LEAK' } } },
      { lit: '{secret}' },
      registry,
    ),
    'Raw: {secret}',
  );
  assert.equal(resolveDynamic({ call: 'formatNumber', args: { value: { path: '/price' }, decimals: 2 } }, dm, registry), '1,234.50');
  assert.equal(resolveDynamic({ call: 'formatCurrency', args: { value: { path: '/price' }, currency: 'USD' } }, dm, registry), '$1,234.50');
  assert.equal(resolveDynamic({ call: 'formatDate', args: { value: { path: '/date' }, format: 'medium' } }, dm, registry), 'Dec 15, 2026');
  assert.equal(resolveDynamic({ call: 'formatDate', args: { value: { path: '/date' }, format: 'iso' } }, dm, registry), '2026-12-15');
  assert.equal(resolveDynamic({ call: 'formatDate', args: { value: { path: '/date' }, format: 'toString' } }, dm, registry), 'Dec 15, 2026');
  assert.equal(resolveDynamic({ call: 'pluralize', args: { value: 0, zero: 'no items', one: 'one item', other: 'many items' } }, dm, registry), 'no items');
  assert.equal(resolveDynamic({ call: 'pluralize', args: { value: { path: '/qty' }, one: 'one item', other: 'many items' } }, dm, registry), 'one item');
  assert.equal(resolveDynamic({ call: 'pluralize', args: { value: 5, one: 'one item', other: 'many items' } }, dm, registry), 'many items');

  // Boolean logic (3)
  assert.equal(resolveDynamic({ call: 'and', args: { values: [{ path: '/flag' }, true] } }, dm, registry), true);
  assert.equal(resolveDynamic({ call: 'and', args: { values: [{ path: '/flag' }, { path: '/off' }] } }, dm, registry), false);
  assert.equal(resolveDynamic({ call: 'or', args: { values: [{ path: '/off' }, { path: '/flag' }] } }, dm, registry), true);
  assert.equal(resolveDynamic({ call: 'or', args: { values: [{ path: '/off' }, false] } }, dm, registry), false);
  assert.equal(resolveDynamic({ call: 'not', args: { value: { path: '/off' } } }, dm, registry), true);
  assert.equal(resolveDynamic({ call: 'not', args: { value: { path: '/flag' } } }, dm, registry), false);

  // Nested boolean combinator in check evaluation.
  const surface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-logic',
    components: [
      { id: 'root', component: 'Column', children: ['email'] },
      {
        id: 'email',
        component: 'TextField',
        label: 'Optional Email',
        value: { path: '/email' },
        checks: [{
          condition: {
            call: 'or',
            args: {
              values: [
                { call: 'not', args: { value: { call: 'required', args: { value: { path: '/email' } } } } },
                { call: 'email', args: { value: { path: '/email' } } },
              ],
            },
          },
          message: 'Enter a valid email or leave blank.',
        }],
      },
    ],
  });
  assert.equal(evaluateA2uiChecks(surface, { email: '' }).valid, true);
  assert.equal(evaluateA2uiChecks(surface, { email: 'bad' }).valid, false);
  assert.equal(evaluateA2uiChecks(surface, { email: 'ok@example.com' }).valid, true);
});

test('bounded linear-time Thompson NFA rejects invalid, unsupported, oversized, and over-cap patterns', () => {
  const rejected = [
    '',
    'a\u0000b',
    'a\u0007b',
    'a\u007fb',
    '\uD800',
    '(\\u{1,128})+',
    '(\\p{1,128})+',
    '(\\P{1,128})+',
    '(\\x+x)+',
    '(\\u123)+',
    '\\cA',
    '\\07',
    '\\',
    '(?=a)',
    '(?!a)',
    '(?<=a)',
    '(?<!a)',
    '((?=a))+',
    '(?<a>x)(?<a>y)',
    '(?<1bad>x)',
    '(unclosed',
    'unopened)',
    '('.repeat(9) + 'a' + ')'.repeat(9),
    '(a+)\\1+',
    '(?<name>a)\\k<name>',
    'a{65}',
    'a{200}',
    'a{2,1}',
    '{2}',
    '^{2}',
    '$+',
    '\\b+',
    'a++',
    'a+*',
    'a{1}{2}',
    '*a',
    '[z-a]',
    '[',
    '(?:a{64}){10}',
    '(' + '()'.repeat(35) + 'a){64}',
    'a'.repeat(A2UI_LIMITS.maxRegexPatternLength + 1),
  ];
  const regexStart = performance.now();
  for (const pattern of rejected) {
    assert.equal(compileLinearRegex(pattern), null, `expected compileLinearRegex to reject: ${pattern.slice(0, 40)}`);
    assert.equal(isSafeRegexPattern(pattern), false, `expected isSafeRegexPattern to reject: ${pattern.slice(0, 40)}`);
    assert.equal(
      resolveDynamic({ call: 'regex', args: { value: 'a'.repeat(30) + '!', pattern } }, {}),
      false,
      `regex evaluation must fail closed quickly for ${pattern.slice(0, 40)}`,
    );
  }
  for (const nonString of [null, undefined, 123, {}]) {
    assert.equal(compileLinearRegex(/** @type {any} */ (nonString)), null);
    assert.equal(isSafeRegexPattern(/** @type {any} */ (nonString)), false);
  }
  const regexElapsed = performance.now() - regexStart;
  assert.ok(regexElapsed < 1000, `rejected regex checks must complete without hanging (< 1000ms, got ${regexElapsed.toFixed(2)}ms)`);

  const accepted = [
    '^[a-z0-9][a-z0-9._-]*$',
    '^[a-z0-9][a-z0-9-]*$',
    '^[a-z0-9]+(-[a-z0-9]+)*$',
    '^[a-z]+(\\.[a-z]+)*$',
    '^[a-f0-9]{64}$',
    '^(dev|staging|prod)$',
    '^(a|b)-(c|d)$',
    '^[A-Z]{2,4}-\\d{1,6}$',
    '^[a-z0-9]+-[a-z0-9]+$',
    '^[a-z0-9]+(?:-|_)[a-z0-9]+$',
    '^[a+b*]+$',
    '^a+b+$',
    '^\\d+(?:\\.\\d+)?$',
    '^\\x61+$',
    '^\\u0061+$',
    '\\bfoo\\b',
    '^$',
    '[^a-z]+',
    '[a-z._-]+@[a-z.-]+\\.[a-z]{2,}$',
  ];
  for (const pattern of accepted) {
    assert.equal(isSafeRegexPattern(pattern), true, `expected safe regex accepted: ${pattern}`);
    assert.ok(compileLinearRegex(pattern) !== null, `expected compileLinearRegex to accept: ${pattern}`);
  }
  // Slug regex with repeated separated group works cleanly via DEFAULT_FUNCTIONS.regex.
  assert.equal(
    resolveDynamic({ call: 'regex', args: { value: 'canvas-rich-new-work', pattern: '^[a-z0-9]+(-[a-z0-9]+)*$' } }, {}),
    true,
  );
  assert.equal(
    resolveDynamic({ call: 'regex', args: { value: 'bad--slug', pattern: '^[a-z0-9]+(-[a-z0-9]+)*$' } }, {}),
    false,
  );
  assert.equal(resolveDynamic({ call: 'regex', args: { value: 'my-feature-113', pattern: '^[a-z0-9]+(-[a-z0-9]+)*$' } }, {}), true);
  assert.equal(resolveDynamic({ call: 'regex', args: { value: '-bad', pattern: '^[a-z0-9]+(-[a-z0-9]+)*$' } }, {}), false);
  assert.equal(resolveDynamic({ call: 'regex', args: { value: 'a--b', pattern: '^[a-z0-9]+(-[a-z0-9]+)*$' } }, {}), false);

  // Oversized input rejected even for safe pattern.
  assert.equal(
    resolveDynamic({ call: 'regex', args: { value: 'a'.repeat(A2UI_LIMITS.maxRegexInputLength + 1), pattern: '^a+$' } }, {}),
    false,
  );

  // Surface admission rejects invalid, unsupported, oversized, and over-cap literal regexes
  // (including inside nested boolean combinators) with A2uiError('unsafe_regex').
  for (const badPattern of [
    '',
    'a{65}',
    '(?:a{64}){10}',
    '(?=a)',
    '(a+)\\1+',
    '[z-a]',
    'a\u0000b',
    'a'.repeat(A2UI_LIMITS.maxRegexPatternLength + 1),
  ]) {
    assert.throws(
      () => parseA2uiSurface({
        version: '1.0',
        surfaceId: 's-bad-regex',
        components: [
          { id: 'root', component: 'Column', children: ['tf'] },
          {
            id: 'tf',
            component: 'TextField',
            label: 'Tag',
            value: { path: '/tag' },
            checks: [{ call: 'regex', args: { pattern: badPattern }, message: 'Bad' }],
          },
        ],
      }),
      (err) => err instanceof A2uiError && err.code === 'unsafe_regex',
      `expected unsafe_regex on surface admission for ${badPattern.slice(0, 40)}`,
    );
  }
  assert.throws(
    () => parseA2uiSurface({
      version: '1.0',
      surfaceId: 's-bad-nested-regex',
      components: [
        { id: 'root', component: 'Column', children: ['tf'] },
        {
          id: 'tf',
          component: 'TextField',
          label: 'Tag',
          value: { path: '/tag' },
          checks: [{
            condition: {
              call: 'and',
              args: {
                values: [
                  { call: 'required', args: { value: { path: '/tag' } } },
                  { call: 'regex', args: { value: { path: '/tag' }, pattern: '(?:a{64}){10}' } },
                ],
              },
            },
            message: 'Bad nested',
          }],
        },
      ],
    }),
    (err) => err instanceof A2uiError && err.code === 'unsafe_regex',
  );
});

test('compileLinearRegex matches RegExp.test parity across form regexes and executes adversarial inputs in linear time', () => {
  /** @type {Array<[string, string[]]>} */
  const parityCases = [
    ['^[a-z0-9][a-z0-9-]*$', ['', 'a', 'a-1-b', '-a', 'A1', 'abc_1', '0-9']],
    ['^[a-z0-9]+(-[a-z0-9]+)*$', ['', 'a', 'a-1-b', 'canvas-rich-new-work', 'my-feature-113', '-a', 'a-', 'a--b', 'A1', 'abc_1']],
    ['^[A-Z]{2,4}-\\d{1,6}$', ['AB-1', 'ABCD-123456', 'A-1', 'ABCDE-1', 'AB-1234567', 'ab-1', 'AB-']],
    ['^\\d+(?:\\.\\d+)?$', ['0', '42', '3.14159', '.5', '5.', '1.2.3', '', 'a1']],
    ['^(dev|staging|prod)$', ['dev', 'staging', 'prod', 'dev2', 'preprod', '']],
    ['^(a|b)-(c|d)$', ['a-c', 'b-d', 'a-d', 'a-e', 'ab-cd']],
    ['\\bfoo\\b', ['foo', 'bar foo baz', 'foo!', '(foo)', 'foobar', 'afoo', 'foo_bar', '']],
    ['\\Bfoo\\B', ['afoob', '1foo2', 'foo', 'afoo', 'foob', '']],
    ['^$', ['', ' ', '\n', 'a']],
    ['[a-z._-]+@[a-z.-]+\\.[a-z]{2,}$', ['ada@example.com', 'a.b_c-1@sub.example.co', 'prefix ada@example.com', 'bad@example.c', '@example.com', 'ada@bad', '']],
    ['[^a-z]+', ['', 'abc', '123', 'a1b', 'ABC', '\n']],
    ['foo', ['foo', 'xxfooyy', 'fo', 'FOO', '']],
    ['^a|b$', ['a', 'ax', 'xb', 'b', 'xa', 'bx', '']],
    ['a.b', ['axb', 'a b', 'a\nb', 'a\rb', 'a\u2028b', 'a\u2029b', 'ab']],
    ['\\d\\D\\w\\W\\s\\S', ['1a_! x', '12_! x', '1a_!ax', '1a_!  ', '']],
    ['\\t\\n\\r\\f\\v\\0\\x41\\u0042\\.', ['\t\n\r\f\v\0AB.', '\t\n\r\f\v\0ABx', '']],
    ['[]', ['', 'a', ']']],
    ['[^]', ['', 'a', '\n', ']']],
    ['[-a]', ['-', 'a', 'b', '']],
    ['[a-]', ['-', 'a', 'b', '']],
    ['[a\\-z]', ['a', '-', 'z', 'm', '']],
    ['[a-\\d]', ['a', '-', '5', 'm', '']],
    ['[\\d-a]', ['a', '-', '5', 'm', '']],
    ['[\\b]', ['\b', 'b', '']],
    ['[^^]', ['^', 'a', '']],
    ['[--0]', ['-', '.', '/', '0', '1', 'a']],
    ['a{0}b', ['b', 'ab', 'c']],
    ['^a{2,4}?$', ['a', 'aa', 'aaa', 'aaaa', 'aaaaa']],
    ['^a+?b*?c??$', ['a', 'aaabbc', 'ab', 'ac', 'b', 'aaacc']],
    ['^(?<env>dev|prod)$', ['dev', 'prod', 'qa']],
    ['(?:a*)*b', ['b', 'aaab', 'aaa', '']],
    ['(?:)*b', ['b', 'xb', 'a', '']],
    ['(?:a*)*', ['', 'aaa', 'b']],
  ];

  for (const [pattern, inputs] of parityCases) {
    const linear = compileLinearRegex(pattern);
    assert.ok(linear !== null, `expected compileLinearRegex to compile: ${pattern}`);
    assert.equal(isSafeRegexPattern(pattern), true, `expected isSafeRegexPattern parity for: ${pattern}`);
    const native = new RegExp(pattern);
    for (const sample of inputs) {
      assert.equal(
        linear(sample),
        native.test(sample),
        `parity mismatch for /${pattern}/ on ${JSON.stringify(sample)}`,
      );
      assert.equal(
        resolveDynamic({ call: 'regex', args: { value: sample, pattern } }, {}),
        native.test(sample),
        `DEFAULT_FUNCTIONS.regex parity mismatch for /${pattern}/ on ${JSON.stringify(sample)}`,
      );
    }
  }

  // Budget enforcement: empty pattern, > 512 NFA states, > 2048 compile steps, or > 64 quantifier bound fail closed with null.
  assert.equal(compileLinearRegex(''), null);
  assert.equal(compileLinearRegex('(?:a{64}){10}'), null);
  assert.equal(compileLinearRegex('(' + '()'.repeat(35) + 'a){64}'), null);
  assert.equal(compileLinearRegex('a{65}'), null);
  assert.equal(compileLinearRegex('(?<a>x)(?<a>y)'), null);

  // Nested zero-state quantifiers short-circuit in O(1) without compile-time DoS.
  const zeroStateNested = [
    '((((((((){64}){64}){64}){64}){64}){64}){64}){64}',
    '((((((((a{0}){64}){64}){64}){64}){64}){64}){64}){64}',
    '(((((((|a{0}){64}){64}){64}){64}){64}){64}){64}',
  ];
  for (const pattern of zeroStateNested) {
    const t0 = performance.now();
    const matcher = compileLinearRegex(pattern);
    const elapsed = performance.now() - t0;
    assert.ok(matcher !== null, `expected zero-state nested pattern to compile cleanly: ${pattern}`);
    assert.ok(
      elapsed < 500,
      `expected < 500ms compile time for zero-state nested pattern ${pattern}, got ${elapsed.toFixed(2)}ms`,
    );
    assert.equal(matcher(''), true, `expected empty string match for ${pattern}`);
    assert.equal(matcher('abc'), true, `expected non-empty string match for ${pattern}`);
  }
  const zeroStateWithSuffix = compileLinearRegex('(((((((|a{0}){64}){64}){64}){64}){64}){64}){64}b');
  assert.ok(zeroStateWithSuffix !== null);
  assert.equal(zeroStateWithSuffix('b'), true);
  assert.equal(zeroStateWithSuffix('a'), false);
  // Anchors are assertions (not zero-state) and must remain enforced under quantifiers.
  const anchoredRepeat = compileLinearRegex('(^){64}a');
  assert.ok(anchoredRepeat !== null);
  assert.equal(anchoredRepeat('ab'), true);
  assert.equal(anchoredRepeat('ba'), false);

  // Adversarial worst-case ReDoS inputs execute in strictly linear time (< 500ms budget for shared CI VMs; zero backtracking)
  // through both compileLinearRegex and DEFAULT_FUNCTIONS.regex.
  const adversarial = [
    '(a+)+b',
    '(.*a){20}z',
    '([a-z]+)*b',
    '((a|a))+b',
    '(a|aa)+b',
    '(?:a*)*b',
    '(?:)*b',
    '(a|)'.repeat(38) + 'b',
    '(a|.)'.repeat(31) + 'b',
    '(a|.|\\w)'.repeat(19) + 'b',
    '.*b.*b.*b.*b.*b.*c',
    'a+aa+aa+aa+aa+aa+b',
    'a+(b?a+)(b?a+)(b?a+)(b?a+)(b?a+)c',
    '([^](a+)+])',
    '[a-z._-]+@[a-z.-]+\\.[a-z]{2,}$',
  ];
  const worstInput = 'a'.repeat(A2UI_LIMITS.maxRegexInputLength) + '!';
  const boundedWorstInput = 'a'.repeat(A2UI_LIMITS.maxRegexInputLength - 1) + '!';
  for (const pattern of adversarial) {
    const matcher = compileLinearRegex(pattern);
    assert.ok(matcher !== null, `expected NFA to compile adversarial pattern: ${pattern.slice(0, 40)}`);
    const t0 = performance.now();
    const matched = matcher(worstInput);
    const fnMatched = resolveDynamic({ call: 'regex', args: { value: boundedWorstInput, pattern } }, {});
    const elapsed = performance.now() - t0;
    assert.equal(matched, false, `expected adversarial non-match for ${pattern.slice(0, 40)}`);
    assert.equal(fnMatched, false, `expected DEFAULT_FUNCTIONS.regex non-match for ${pattern.slice(0, 40)}`);
    assert.ok(
      elapsed < 500,
      `expected < 500ms linear-time execution for ${pattern.slice(0, 40)}, got ${elapsed.toFixed(2)}ms`,
    );
  }
});

test('degrades excluded external media, openUrl buttons, and unknown components in place while keeping siblings intact', () => {
  const raw = {
    version: '1.0',
    surfaceId: 's-degrade',
    dataModel: { choice: '' },
    components: [
      { id: 'root', component: 'Column', children: ['img', 'vid', 'aud', 'ext-btn', 'mystery', 'cp'] },
      { id: 'img', component: 'Image', alt: 'Remote screenshot', url: 'https://example.invalid/a.png' },
      { id: 'vid', component: 'Video', title: 'Demo clip' },
      { id: 'aud', component: 'AudioPlayer', title: 'Podcast' },
      { id: 'ext-btn', component: 'Button', label: 'Visit external', action: { functionCall: { call: 'openUrl', args: { url: 'https://example.invalid' } } } },
      { id: 'mystery', component: 'FutureWidget', foo: 'bar' },
      {
        id: 'cp',
        component: 'ChoicePicker',
        variant: 'radio',
        label: 'Keep spacing?',
        value: { path: '/choice' },
        options: [
          { value: 'yes', label: 'Yes' },
          { value: 'no', label: 'No' },
        ],
      },
    ],
  };

  const surface = parseA2uiSurface(raw);
  assert.deepEqual(
    surface.degradedNodes.map((n) => [n.id, n.component, n.excluded]),
    [
      ['img', 'Image', true],
      ['vid', 'Video', true],
      ['aud', 'AudioPlayer', true],
      ['ext-btn', 'Button:openUrl', true],
      ['mystery', 'FutureWidget', false],
    ],
  );
  assert.deepEqual(surface.submitActions, []);
  assert.equal(surface.componentsById.cp.component, 'ChoicePicker');

  // Re-parsing the normalized surface (including degraded openUrl button) is idempotent.
  assert.deepEqual(parseA2uiSurface(JSON.parse(JSON.stringify(surface))), surface);

  // Valid sibling control still validates and summarizes cleanly.
  const sub = validateA2uiSubmission(surface, { choice: 'yes' });
  assert.equal(sub.ok, true);
  assert.deepEqual(buildA2uiSummary(surface, sub.dataModel), [{ label: 'Keep spacing?', value: 'Yes' }]);

  // Strict mode (`allowPartialDegradation: false`) rejects excluded/unknown nodes.
  assert.throws(
    () => parseA2uiSurface(raw, { allowPartialDegradation: false }),
    (err) => err instanceof A2uiError && err.code === 'excluded_component',
  );

  // Direct `openUrl` call in resolveDynamic fails closed.
  assert.throws(
    () => resolveDynamic({ call: 'openUrl', args: { url: 'https://example.invalid' } }, {}),
    (err) => err instanceof A2uiError && err.code === 'excluded_action',
  );

  // Excluded components/functions cannot be re-enabled through createA2uiRegistry.
  assert.throws(
    () => createA2uiRegistry({ components: { Image: { kind: 'display' } } }),
    (err) => err instanceof A2uiError && err.code === 'excluded_component',
  );
  assert.throws(
    () => createA2uiRegistry({ functions: { openUrl: () => true } }),
    (err) => err instanceof A2uiError && err.code === 'excluded_action',
  );
});

test('enforces strict envelope, root, cycle, depth, count, list, check, and byte limits', () => {
  // undefined payload returns invalid_envelope (not payload_too_large).
  assert.throws(
    () => parseA2uiSurface(undefined),
    (err) => err instanceof A2uiError && err.code === 'invalid_envelope',
  );
  // Wrong version
  assert.throws(
    () => parseA2uiSurface({ version: '0.8', surfaceId: 's', components: [{ id: 'root', component: 'Column', children: [] }] }),
    (err) => err instanceof A2uiError && err.code === 'unsupported_version',
  );
  // Missing root
  assert.throws(
    () => parseA2uiSurface({ version: '1.0', surfaceId: 's', components: [{ id: 'other', component: 'Text', text: 'hi' }] }),
    (err) => err instanceof A2uiError && err.code === 'missing_root',
  );
  // Duplicate IDs
  assert.throws(
    () => parseA2uiSurface({
      version: '1.0',
      surfaceId: 's',
      components: [
        { id: 'root', component: 'Column', children: [] },
        { id: 'root', component: 'Column', children: [] },
      ],
    }),
    (err) => err instanceof A2uiError && err.code === 'duplicate_component',
  );
  // Missing child reference
  assert.throws(
    () => parseA2uiSurface({
      version: '1.0',
      surfaceId: 's',
      components: [{ id: 'root', component: 'Column', children: ['ghost'] }],
    }),
    (err) => err instanceof A2uiError && err.code === 'missing_component',
  );
  // Cycle detection
  assert.throws(
    () => parseA2uiSurface({
      version: '1.0',
      surfaceId: 's',
      components: [
        { id: 'root', component: 'Column', children: ['a'] },
        { id: 'a', component: 'Column', children: ['root'] },
      ],
    }),
    (err) => err instanceof A2uiError && err.code === 'cycle_detected',
  );
  // Max depth exceeded (depth 9 > 8)
  const deepComponents = [{ id: 'root', component: 'Column', children: ['d1'] }];
  for (let d = 1; d <= A2UI_LIMITS.maxDepth + 1; d += 1) {
    deepComponents.push({
      id: `d${d}`,
      component: 'Column',
      children: d <= A2UI_LIMITS.maxDepth ? [`d${d + 1}`] : [],
    });
  }
  assert.throws(
    () => parseA2uiSurface({ version: '1.0', surfaceId: 's-deep', components: deepComponents }),
    (err) => err instanceof A2uiError && err.code === 'max_depth_exceeded',
  );
  // Max components exceeded (> 64)
  const tooMany = [{ id: 'root', component: 'Column', children: [] }];
  for (let i = 0; i < A2UI_LIMITS.maxComponents; i += 1) {
    tooMany.push({ id: `t${i}`, component: 'Text', text: 'x' });
  }
  assert.throws(
    () => parseA2uiSurface({ version: '1.0', surfaceId: 's-many', components: tooMany }),
    (err) => err instanceof A2uiError && err.code === 'max_components_exceeded',
  );
  // Max list items exceeded (> 50 options)
  const tooManyOptions = Array.from({ length: A2UI_LIMITS.maxListItems + 1 }, (_, i) => ({ value: `v${i}`, label: `L${i}` }));
  assert.throws(
    () => parseA2uiSurface({
      version: '1.0',
      surfaceId: 's-opts',
      components: [
        { id: 'root', component: 'Column', children: ['cp'] },
        { id: 'cp', component: 'ChoicePicker', variant: 'select', label: 'Many', options: tooManyOptions },
      ],
    }),
    (err) => err instanceof A2uiError && err.code === 'max_list_items_exceeded',
  );
  // Max checks exceeded (> 8)
  const tooManyChecks = Array.from({ length: A2UI_LIMITS.maxChecksPerComponent + 1 }, () => ({ call: 'required', message: 'Req' }));
  assert.throws(
    () => parseA2uiSurface({
      version: '1.0',
      surfaceId: 's-checks',
      components: [
        { id: 'root', component: 'Column', children: ['tf'] },
        { id: 'tf', component: 'TextField', label: 'X', value: { path: '/x' }, checks: tooManyChecks },
      ],
    }),
    (err) => err instanceof A2uiError && err.code === 'max_checks_exceeded',
  );
  // Payload byte limit (> 64 KiB)
  const bigComponents = [{ id: 'root', component: 'Column', children: [] }];
  for (let i = 0; i < 20; i += 1) {
    bigComponents[0].children.push(`t${i}`);
    bigComponents.push({ id: `t${i}`, component: 'Text', text: 'a'.repeat(3800) });
  }
  assert.throws(
    () => parseA2uiSurface({ version: '1.0', surfaceId: 's-big', components: bigComponents }),
    (err) => err instanceof A2uiError && err.code === 'payload_too_large',
  );
});

test('rejects prototype-pollution keys across envelopes, dataModels, RFC 6901 pointers, and registry extensions', () => {
  const pollutedEnvelope = JSON.parse(
    '{"version":"1.0","surfaceId":"s-p","components":[{"id":"root","component":"Column","children":[]}],"dataModel":{"__proto__":{"polluted":true}}}',
  );
  assert.throws(
    () => parseA2uiSurface(pollutedEnvelope),
    (err) => err instanceof A2uiError && err.code === 'unsafe_key',
  );

  const constructorKey = JSON.parse(
    '{"version":"1.0","surfaceId":"s-p","components":[{"id":"root","component":"Column","children":[]}],"dataModel":{"nested":{"constructor":"bad"}}}',
  );
  assert.throws(
    () => parseA2uiSurface(constructorKey),
    (err) => err instanceof A2uiError && err.code === 'unsafe_key',
  );

  for (const badPtr of ['/__proto__/x', '/a/constructor', '/prototype', 'no-leading-slash', '/bad~2escape', '/trailing~']) {
    assert.throws(() => parsePointer(badPtr), A2uiError, `pointer must be rejected: ${badPtr}`);
  }

  // RFC 6901 escape decoding order: ~1 -> /, ~0 -> ~, so ~01 -> ~1 (NOT /).
  assert.deepEqual(parsePointer('/a~1b/m~0n/x~01y'), ['a/b', 'm~n', 'x~1y']);

  // Non-mutating setPointer & prototype-safe getPointer.
  const original = { a: { b: 1 } };
  const updated = setPointer(original, '/a/c', 2);
  assert.deepEqual(original, { a: { b: 1 } });
  assert.deepEqual(updated, { a: { b: 1, c: 2 } });
  assert.equal(getPointer(updated, '/a/c'), 2);
  assert.equal(getPointer(updated, '/toString'), undefined);

  // Poisoned dataModel in validateA2uiSubmission fails cleanly.
  const surface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-clean',
    components: [
      { id: 'root', component: 'Column', children: ['tf'] },
      { id: 'tf', component: 'TextField', label: 'Name', value: { path: '/name' } },
    ],
  });
  const badSub = validateA2uiSubmission(surface, JSON.parse('{"name":"ok","__proto__":{"polluted":true}}'));
  assert.equal(badSub.ok, false);
  assert.equal(/** @type {any} */ ({}).polluted, undefined);
});

test('validateA2uiSubmission rejects tampered values and supports verbatim note-only fact replies', () => {
  const surface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-validate',
    dataModel: { pick: '', multi: [], limit: 20, date: '', agree: false },
    components: [
      { id: 'root', component: 'Column', children: ['cp1', 'cp2', 'sl', 'dt', 'cb'] },
      {
        id: 'cp1',
        component: 'ChoicePicker',
        variant: 'radio',
        label: 'Pick one',
        value: { path: '/pick' },
        options: [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }],
        checks: [{ call: 'required', message: 'Pick one.' }],
      },
      {
        id: 'cp2',
        component: 'ChoicePicker',
        variant: 'checkboxes',
        label: 'Pick up to two',
        maxAllowedSelections: 2,
        value: { path: '/multi' },
        options: [
          { value: 'x', label: 'X' },
          { value: 'y', label: 'Y' },
          { value: 'z', label: 'Z' },
        ],
      },
      { id: 'sl', component: 'Slider', label: 'Limit', min: 10, max: 30, step: 5, value: { path: '/limit' } },
      { id: 'dt', component: 'DateTimeInput', label: 'Date', enableDate: true, min: '2026-01-01', max: '2026-12-31', value: { path: '/date' } },
      { id: 'cb', component: 'CheckBox', label: 'Agree', value: { path: '/agree' } },
    ],
  });

  // Tampered option, too many selections, off-step slider, non-existent calendar date, non-boolean checkbox.
  assert.equal(validateA2uiSubmission(surface, { pick: 'tampered', limit: 20 }).ok, false);
  assert.equal(validateA2uiSubmission(surface, { pick: 'a', multi: ['x', 'y', 'z'], limit: 20 }).ok, false);
  assert.equal(validateA2uiSubmission(surface, { pick: 'a', limit: 23 }).ok, false);
  assert.equal(validateA2uiSubmission(surface, { pick: 'a', limit: 99 }).ok, false);
  assert.equal(validateA2uiSubmission(surface, { pick: 'a', limit: 20, date: '2026-02-30' }).ok, false);
  assert.equal(validateA2uiSubmission(surface, { pick: 'a', limit: 20, date: '2027-01-01' }).ok, false);
  assert.equal(validateA2uiSubmission(surface, { pick: 'a', limit: 20, agree: 'yes' }).ok, false);

  // Note-only fails when allowNoteOnly is false.
  assert.equal(
    validateA2uiSubmission(surface, surface.initialDataModel, '  Custom note  ', { allowNoteOnly: false }).ok,
    false,
  );

  // Note-only succeeds on `fact` when allowNoteOnly is true, preserving verbatim whitespace.
  const noteOnly = validateA2uiSubmission(surface, surface.initialDataModel, '  Custom  answer  ', { allowNoteOnly: true });
  assert.equal(noteOnly.ok, true);
  assert.deepEqual(
    buildA2uiSummary(surface, noteOnly.dataModel, '  Custom  answer  '),
    [{ label: 'Note', value: '  Custom  answer  ' }],
  );

  // Tampered dataModel is STILL rejected even with allowNoteOnly + note.
  assert.equal(
    validateA2uiSubmission(surface, { pick: 'tampered', limit: 20 }, 'My note', { allowNoteOnly: true }).ok,
    false,
  );

  // CheckBox treats explicit null as unset (matching ChoicePicker, TextField, Slider, DateTimeInput),
  // including when reconcileDataModel pads an omitted writable CheckBox in a mixed read-only array.
  assert.equal(validateA2uiSubmission(surface, { pick: 'a', limit: 20, agree: null }).ok, true);
  const mixedArraySurface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-mixed-checkbox-array',
    dataModel: { items: [false, 'Server label'], pick: '' },
    components: [
      { id: 'root', component: 'Column', children: ['cb0', 'cp0'] },
      { id: 'cb0', component: 'CheckBox', label: { path: '/items/1' }, value: { path: '/items/0' } },
      {
        id: 'cp0',
        component: 'ChoicePicker',
        variant: 'radio',
        label: 'Pick',
        value: { path: '/pick' },
        options: [{ value: 'ok', label: 'OK' }],
      },
    ],
  });
  const omittedCheckboxRes = validateA2uiSubmission(mixedArraySurface, { pick: 'ok' });
  assert.equal(omittedCheckboxRes.ok, true);
  assert.deepEqual(omittedCheckboxRes.dataModel.items, [null, 'Server label']);
  assert.deepEqual(buildA2uiSummary(mixedArraySurface, omittedCheckboxRes.dataModel), [
    { label: 'Pick', value: 'OK' },
  ]);
});

test('parseA2uiSurface memoizes DAG heights in O(V+E) while enforcing maxDepth on diamond paths', () => {
  // 9-component repeated-child DAG: 50 duplicate edges per level across depth 8 (50^8 paths without memoization).
  const repeatedDag = [
    { id: 'root', component: 'Column', children: Array(A2UI_LIMITS.maxListItems).fill('n1') },
    { id: 'n1', component: 'Column', children: Array(A2UI_LIMITS.maxListItems).fill('n2') },
    { id: 'n2', component: 'Column', children: Array(A2UI_LIMITS.maxListItems).fill('n3') },
    { id: 'n3', component: 'Column', children: Array(A2UI_LIMITS.maxListItems).fill('n4') },
    { id: 'n4', component: 'Column', children: Array(A2UI_LIMITS.maxListItems).fill('n5') },
    { id: 'n5', component: 'Column', children: Array(A2UI_LIMITS.maxListItems).fill('n6') },
    { id: 'n6', component: 'Column', children: Array(A2UI_LIMITS.maxListItems).fill('n7') },
    { id: 'n7', component: 'Column', children: Array(A2UI_LIMITS.maxListItems).fill('n8') },
    { id: 'n8', component: 'Text', text: 'leaf' },
  ];
  const t0 = performance.now();
  const parsedDag = parseA2uiSurface({ version: '1.0', surfaceId: 's-dag-fast', components: repeatedDag });
  const elapsed = performance.now() - t0;
  assert.equal(parsedDag.surfaceId, 's-dag-fast');
  assert.ok(elapsed < 500, `expected memoized DAG walk < 500ms, got ${elapsed.toFixed(2)}ms`);

  // Diamond DAG: short path caches `shared` with height 2; deeper path reaching `shared` at depth 6 succeeds (6 + 2 = 8).
  const okDiamond = [
    { id: 'root', component: 'Column', children: ['short', 'l1'] },
    { id: 'short', component: 'Column', children: ['shared'] },
    { id: 'l1', component: 'Column', children: ['l2'] },
    { id: 'l2', component: 'Column', children: ['l3'] },
    { id: 'l3', component: 'Column', children: ['l4'] },
    { id: 'l4', component: 'Column', children: ['l5'] },
    { id: 'l5', component: 'Column', children: ['shared'] },
    { id: 'shared', component: 'Column', children: ['sub1'] },
    { id: 'sub1', component: 'Column', children: ['leaf'] },
    { id: 'leaf', component: 'Text', text: 'ok' },
  ];
  assert.equal(
    parseA2uiSurface({ version: '1.0', surfaceId: 's-diamond-ok', components: okDiamond }).surfaceId,
    's-diamond-ok',
  );

  // Deeper incoming path reaches cached `shared` (height 2) at depth 7 -> 7 + 2 = 9 > maxDepth (8).
  const deepDiamond = [
    { id: 'root', component: 'Column', children: ['short', 'l1'] },
    { id: 'short', component: 'Column', children: ['shared'] },
    { id: 'l1', component: 'Column', children: ['l2'] },
    { id: 'l2', component: 'Column', children: ['l3'] },
    { id: 'l3', component: 'Column', children: ['l4'] },
    { id: 'l4', component: 'Column', children: ['l5'] },
    { id: 'l5', component: 'Column', children: ['l6'] },
    { id: 'l6', component: 'Column', children: ['shared'] },
    { id: 'shared', component: 'Column', children: ['sub1'] },
    { id: 'sub1', component: 'Column', children: ['leaf'] },
    { id: 'leaf', component: 'Text', text: 'too deep' },
  ];
  assert.throws(
    () => parseA2uiSurface({ version: '1.0', surfaceId: 's-diamond-deep', components: deepDiamond }),
    (err) => err instanceof A2uiError && err.code === 'max_depth_exceeded',
  );
});

test('validateA2uiSubmission rejects undeclared keys and tampered read-only initialDataModel paths while restoring omitted read-only server values', () => {
  const surface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-ro-guard',
    dataModel: {
      theme: '',
      count: 0,
      prefs: { mode: 'safe', locked: true },
      optionALabel: 'Clearline (server)',
      minLimit: 10,
    },
    components: [
      { id: 'root', component: 'Column', children: ['cp', 'tf', 'mode'] },
      {
        id: 'cp',
        component: 'ChoicePicker',
        variant: 'radio',
        label: 'Theme',
        value: { path: '/theme' },
        options: [
          { value: 'clearline', label: { path: '/optionALabel' } },
          { value: 'strata', label: 'Strata' },
        ],
        checks: [{ call: 'required', message: 'Pick a theme.' }],
      },
      {
        id: 'tf',
        component: 'TextField',
        variant: 'number',
        label: 'Count',
        value: { path: '/count' },
        checks: [{
          condition: { call: 'numeric', args: { value: { path: '/count' }, min: { path: '/minLimit' } } },
          message: 'Count below minimum.',
        }],
      },
      {
        id: 'mode',
        component: 'ChoicePicker',
        variant: 'radio',
        label: 'Mode',
        value: { path: '/prefs/mode' },
        options: [{ value: 'safe', label: 'Safe' }, { value: 'fast', label: 'Fast' }],
      },
    ],
  });

  // Extra undeclared top-level key rejected.
  assert.equal(
    validateA2uiSubmission(surface, { theme: 'clearline', count: 15, role: 'admin' }).ok,
    false,
  );
  // Extra undeclared nested sibling key rejected.
  assert.equal(
    validateA2uiSubmission(surface, { theme: 'clearline', count: 15, prefs: { mode: 'fast', injected: true } }).ok,
    false,
  );
  // Extra undeclared key rejected EVEN on note-only `fact` replies.
  assert.equal(
    validateA2uiSubmission(surface, { injected: 'spoof' }, 'Custom note', { allowNoteOnly: true }).ok,
    false,
  );
  // Tampered read-only dynamic label rejected.
  assert.equal(
    validateA2uiSubmission(surface, { theme: 'clearline', count: 15, optionALabel: 'FORGED' }).ok,
    false,
  );
  // Tampered read-only check bound rejected.
  assert.equal(
    validateA2uiSubmission(surface, { theme: 'clearline', count: 5, minLimit: 1 }).ok,
    false,
  );
  // Tampered nested read-only sibling rejected.
  assert.equal(
    validateA2uiSubmission(surface, { theme: 'clearline', count: 15, prefs: { mode: 'fast', locked: false } }).ok,
    false,
  );

  // Omitting read-only `/minLimit` cannot weaken checks (5 < authoritative server minLimit 10).
  const weakened = validateA2uiSubmission(surface, { theme: 'clearline', count: 5 });
  assert.equal(weakened.ok, false);
  assert.deepEqual(weakened.errorsByComponentId.tf, ['Count below minimum.']);

  // Omitting read-only keys restores authoritative server values so dynamic summary labels stay intact.
  const omittedRo = validateA2uiSubmission(surface, { theme: 'clearline', count: 15, prefs: { mode: 'fast' } });
  assert.equal(omittedRo.ok, true);
  assert.equal(omittedRo.dataModel.optionALabel, 'Clearline (server)');
  assert.equal(omittedRo.dataModel.minLimit, 10);
  assert.deepEqual(omittedRo.dataModel.prefs, { mode: 'fast', locked: true });
  assert.deepEqual(buildA2uiSummary(surface, omittedRo.dataModel), [
    { label: 'Theme', value: 'Clearline (server)' },
    { label: 'Count', value: '15' },
    { label: 'Mode', value: 'Fast' },
  ]);

  // Submitting identical read-only values also succeeds.
  const echoedRo = validateA2uiSubmission(surface, {
    theme: 'clearline',
    count: 15,
    prefs: { mode: 'safe', locked: true },
    optionALabel: 'Clearline (server)',
    minLimit: 10,
  });
  assert.equal(echoedRo.ok, true);
});

test('handles Object.prototype property names as component IDs without TypeError collisions', () => {
  const surface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-proto-ids',
    dataModel: { a: '', b: 10, c: '' },
    components: [
      { id: 'root', component: 'Column', children: ['toString', 'valueOf', 'hasOwnProperty'] },
      {
        id: 'toString',
        component: 'TextField',
        label: 'Name',
        value: { path: '/a' },
        checks: [{ call: 'required', message: 'Name is required.' }],
      },
      {
        id: 'valueOf',
        component: 'Slider',
        label: 'Score',
        min: 0,
        max: 10,
        value: { path: '/b' },
      },
      {
        id: 'hasOwnProperty',
        component: 'ChoicePicker',
        variant: 'radio',
        label: 'Option',
        value: { path: '/c' },
        options: [{ value: 'ok', label: 'OK' }],
        checks: [{ call: 'required', message: 'Option required.' }],
      },
    ],
  });

  // Check evaluation failing on prototype-named IDs produces clean own-property arrays.
  const checkRes = evaluateA2uiChecks(surface, { a: '', b: 5, c: '' });
  assert.equal(checkRes.valid, false);
  assert.equal(Object.hasOwn(checkRes.errorsByComponentId, 'toString'), true);
  assert.deepEqual(checkRes.errorsByComponentId.toString, ['Name is required.']);
  assert.equal(Object.hasOwn(checkRes.errorsByComponentId, 'hasOwnProperty'), true);
  assert.deepEqual(checkRes.errorsByComponentId.hasOwnProperty, ['Option required.']);

  // Control validation failing on prototype-named IDs produces clean structured error return.
  const subInvalid = validateA2uiSubmission(surface, { a: 123, b: 99, c: 'bad' });
  assert.equal(subInvalid.ok, false);
  assert.equal(Object.hasOwn(subInvalid.errorsByComponentId, 'toString'), true);
  assert.equal(Object.hasOwn(subInvalid.errorsByComponentId, 'valueOf'), true);
  assert.equal(Object.hasOwn(subInvalid.errorsByComponentId, 'hasOwnProperty'), true);
  assert.equal(subInvalid.errors.length, 3);

  // Check failure during submission validation also returns cleanly.
  const subCheckFail = validateA2uiSubmission(surface, { a: '', b: 5, c: 'ok' });
  assert.equal(subCheckFail.ok, false);
  assert.deepEqual(subCheckFail.errorsByComponentId.toString, ['Name is required.']);
});

test('supports surface-agnostic custom internal registry extensions including custom container getChildren (SC-004)', () => {
  const customRegistry = createA2uiRegistry({
    catalogId: 'https://dude.internal/a2ui/custom-v1',
    components: {
      CustomSection: {
        kind: 'layout',
        getChildren: (node) => [
          ...(typeof node.header === 'string' ? [node.header] : []),
          ...(typeof node.body === 'string' ? [node.body] : []),
        ],
      },
      CustomRating: {
        kind: 'interactive',
        validate: (_node, value) => (
          typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5
            ? null
            : 'Rating must be 1..5.'
        ),
        summarize: (node, value) => (
          typeof value === 'number' ? { label: String(node.label), value: `${value} / 5` } : null
        ),
      },
    },
    functions: {
      isEven: ({ value }) => typeof value === 'number' && value % 2 === 0,
    },
  });

  const surface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-custom',
    components: [
      { id: 'root', component: 'CustomSection', header: 'hdr', body: 'rate' },
      { id: 'hdr', component: 'Text', text: 'Rate confidence' },
      {
        id: 'rate',
        component: 'CustomRating',
        label: 'Confidence',
        value: { path: '/score' },
        checks: [{ call: 'isEven', message: 'Pick an even rating.' }],
      },
    ],
  }, { registry: customRegistry });

  assert.equal(surface.catalogId, 'https://dude.internal/a2ui/custom-v1');
  assert.deepEqual(surface.degradedNodes, []);
  assert.equal(validateA2uiSubmission(surface, { score: 6 }, undefined, { registry: customRegistry }).ok, false);
  assert.equal(validateA2uiSubmission(surface, { score: 3 }, undefined, { registry: customRegistry }).ok, false);
  assert.equal(validateA2uiSubmission(surface, { score: 4, extra: 1 }, undefined, { registry: customRegistry }).ok, false);
  const ok = validateA2uiSubmission(surface, { score: 4 }, undefined, { registry: customRegistry });
  assert.equal(ok.ok, true);
  assert.deepEqual(
    buildA2uiSummary(surface, ok.dataModel, undefined, customRegistry),
    [{ label: 'Confidence', value: '4 / 5' }],
  );
  assert.match(renderA2uiTextFallback(surface, customRegistry), /Rate confidence/);
});

test('rejects missing or empty children on Column, Row, and List and rejects unreachable orphan components', () => {
  for (const container of ['Column', 'Row', 'List']) {
    for (const rawNode of [
      { id: 'root', component: container },
      { id: 'root', component: container, children: [] },
      { id: 'root', component: container, children: { explicitList: [] } },
    ]) {
      assert.throws(
        () => parseA2uiSurface({ version: '1.0', surfaceId: `s-empty-${container}`, components: [rawNode] }),
        (err) => err instanceof A2uiError && err.code === 'invalid_component',
        `${container} must reject missing/empty children`,
      );
    }
  }

  // Exact stripped incident payload (`root: Column` without `children` + `cp-baseline: ChoicePicker`).
  assert.throws(
    () => parseA2uiSurface({
      version: '1.0',
      surfaceId: 's-stripped-incident',
      components: [
        { id: 'root', component: 'Column' },
        { id: 'cp-baseline', component: 'ChoicePicker' },
      ],
    }),
    (err) => err instanceof A2uiError && err.code === 'invalid_component',
  );

  // Valid non-empty Column plus an unrelated orphan component is rejected.
  assert.throws(
    () => parseA2uiSurface({
      version: '1.0',
      surfaceId: 's-orphan',
      components: [
        { id: 'root', component: 'Column', children: ['tx'] },
        { id: 'tx', component: 'Text', text: 'Visible' },
        { id: 'stray', component: 'Text', text: 'Unreachable orphan' },
      ],
    }),
    (err) => err instanceof A2uiError && err.code === 'invalid_component',
  );
});

test('prunes descendants of degraded nodes without false orphan errors and re-parses idempotently (FR-006)', () => {
  const raw = {
    version: '1.0',
    surfaceId: 's-degrade-prune',
    dataModel: { pick: '' },
    components: [
      { id: 'root', component: 'Column', children: ['ext-btn', 'mystery', 'mystery-tabs', 'shared-lbl', 'cp'] },
      {
        id: 'ext-btn',
        component: 'Button',
        child: 'lbl',
        action: { functionCall: { call: 'openUrl', args: { url: 'https://example.invalid' } } },
      },
      { id: 'lbl', component: 'Row', children: ['lbl-ic', 'lbl-tx'] },
      { id: 'lbl-ic', component: 'Icon', name: 'link' },
      { id: 'lbl-tx', component: 'Text', text: 'External docs' },
      { id: 'mystery', component: 'FutureContainer', children: ['sub', 'shared-lbl'] },
      { id: 'sub', component: 'Text', text: 'Pruned child' },
      {
        id: 'mystery-tabs',
        component: 'FutureTabs',
        tabItems: [{ title: 'Hidden', child: 'hidden-modal' }],
      },
      { id: 'hidden-modal', component: 'Modal', entryPointChild: 'hm-trig', contentChild: 'hm-body' },
      { id: 'hm-trig', component: 'Text', text: 'Trigger' },
      { id: 'hm-body', component: 'Text', text: 'Body' },
      { id: 'shared-lbl', component: 'Text', text: 'Still reachable from root' },
      {
        id: 'cp',
        component: 'ChoicePicker',
        variant: 'radio',
        label: 'Continue?',
        value: { path: '/pick' },
        options: [{ value: 'yes', label: 'Yes' }],
      },
    ],
  };

  const surface = parseA2uiSurface(raw);
  assert.deepEqual(
    surface.degradedNodes.map((n) => [n.id, n.component, n.excluded]),
    [
      ['ext-btn', 'Button:openUrl', true],
      ['mystery', 'FutureContainer', false],
      ['mystery-tabs', 'FutureTabs', false],
    ],
  );
  // Pruned descendants are omitted from componentsById, while shared live sibling remains.
  for (const prunedId of ['lbl', 'lbl-ic', 'lbl-tx', 'sub', 'hidden-modal', 'hm-trig', 'hm-body']) {
    assert.equal(Object.hasOwn(surface.componentsById, prunedId), false, `${prunedId} should be pruned`);
  }
  assert.equal(Object.hasOwn(surface.componentsById, 'shared-lbl'), true);

  // Idempotent re-parse over JSON serialization boundary passes cleanly.
  assert.deepEqual(parseA2uiSurface(JSON.parse(JSON.stringify(surface))), surface);

  // An unrelated orphan alongside a degraded parent is still rejected.
  assert.throws(
    () => parseA2uiSurface({
      ...raw,
      components: [...raw.components, { id: 'true-orphan', component: 'Text', text: 'Unreferenced' }],
    }),
    (err) => err instanceof A2uiError && err.code === 'invalid_component',
  );
});

test('hasInteractiveA2uiControls distinguishes interactive/submit surfaces from display-only and all-degraded surfaces', () => {
  const interactive = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-interactive',
    components: [
      { id: 'root', component: 'Column', children: ['tf'] },
      { id: 'tf', component: 'TextField', label: 'Handle', value: { path: '/handle' } },
    ],
  });
  assert.equal(hasInteractiveA2uiControls(interactive), true);

  const submitButtonOnly = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-submit-only',
    components: [
      { id: 'root', component: 'Column', children: ['msg', 'go'] },
      { id: 'msg', component: 'Text', text: 'Confirm release?' },
      { id: 'go', component: 'Button', label: 'Confirm', action: { event: { name: 'confirm' } } },
    ],
  });
  assert.equal(hasInteractiveA2uiControls(submitButtonOnly), true);
  assert.equal(validateA2uiSubmission(submitButtonOnly, {}).ok, true);

  // parseA2uiSurface stays surface-agnostic: display-only and all-degraded surfaces still parse.
  const displayOnly = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-display-only',
    components: [
      { id: 'root', component: 'Column', children: ['tx'] },
      { id: 'tx', component: 'Text', text: 'Informational only.' },
    ],
  });
  assert.equal(hasInteractiveA2uiControls(displayOnly), false);
  assert.equal(validateA2uiSubmission(displayOnly, {}).ok, false);
  assert.equal(validateA2uiSubmission(displayOnly, {}, 'Noted').ok, true);

  const allDegraded = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-all-degraded',
    components: [
      { id: 'root', component: 'Column', children: ['img'] },
      { id: 'img', component: 'Image', alt: 'External image', url: 'https://example.invalid/x.png' },
    ],
  });
  assert.equal(hasInteractiveA2uiControls(allDegraded), false);

  const unboundControl = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-unbound',
    components: [
      { id: 'root', component: 'Column', children: ['cp'] },
      { id: 'cp', component: 'ChoicePicker', label: 'Unbound', options: [{ value: 'a', label: 'A' }] },
    ],
  });
  assert.equal(hasInteractiveA2uiControls(unboundControl), false);
});
