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
  a2uiText,
  applyA2uiOperations,
  buildA2uiSummary,
  compileLinearRegex,
  createA2uiAction,
  createA2uiRegistry,
  deletePointer,
  evaluateA2uiChecks,
  expandA2uiSurface,
  getA2uiPath,
  getPointer,
  hasInteractiveA2uiControls,
  isA2uiFunctionCall,
  isA2uiPathBinding,
  isSafeRegexPattern,
  parseA2uiMessages,
  parseA2uiSurface,
  parsePointer,
  renderA2uiTextFallback,
  resolveDynamic,
  setPointer,
  validateA2uiAction,
  validateA2uiSubmission,
} from './lib/a2ui.mjs';
import { createMiniAppA2uiRegistry } from './lib/mini-app-catalog.mjs';

const A2UI_SOURCE_PATH = fileURLToPath(new URL('./lib/a2ui.mjs', import.meta.url));

test('lib/a2ui.mjs has zero node:* imports, zero Buffer calls, and zero dynamic new RegExp calls', () => {
  const source = fs.readFileSync(A2UI_SOURCE_PATH, 'utf8');
  assert.doesNotMatch(source, /\bfrom\s+['"]node:/, 'must not import node:* builtins');
  assert.doesNotMatch(source, /\brequire\s*\(\s*['"]node:/, 'must not require node:* builtins');
  assert.doesNotMatch(source, /@github\/copilot-sdk/i, 'must not reference Copilot SDK');
  assert.doesNotMatch(source, /prose.?polisher/i, 'must stay generic without sample-app references');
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
  // 9-component repeated-child DAG: 50 duplicate edges per level across depth 8. It would show 50^8 components, so it has to be refused quickly.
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
  assert.throws(
    () => parseA2uiSurface({ version: '1.0', surfaceId: 's-dag-fast', components: repeatedDag }),
    (err) => err instanceof A2uiError && err.code === 'max_components_exceeded',
  );
  const elapsed = performance.now() - t0;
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
  assert.deepEqual(validateA2uiSubmission(interactive, {}).errorsByComponentId, {
    root: ['Provide at least one structured answer or a note.'],
  });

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
  // `Send response` alone wouldn't say what the user decided. A click or a note does.
  assert.deepEqual(validateA2uiSubmission(submitButtonOnly, {}).errors, [
    { componentId: 'root', label: 'Submission', message: 'Click a button in the form, or add a note.' },
  ]);
  assert.equal(validateA2uiSubmission(submitButtonOnly, {}, undefined, { componentId: 'go' }).ok, true);
  assert.equal(validateA2uiSubmission(submitButtonOnly, {}, 'Not before Monday.').ok, true);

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

// ---------------------------------------------------------------------------
// Official A2UI 1.0 conformance fixtures pinned to a2ui-project/a2ui main@1dec625a
// ---------------------------------------------------------------------------

test('A2UI 1.0 conformance (main@1dec625a): accepts @path/@call alongside legacy path/call and normalizes bindings internally', () => {
  // Exported binding/call helpers.
  assert.equal(isA2uiPathBinding({ '@path': '/draft/text' }), true);
  assert.equal(isA2uiPathBinding({ path: '/draft/text' }), true);
  assert.equal(isA2uiPathBinding(Object.assign(Object.create(null), { '@path': '/null-proto' })), true);
  assert.equal(isA2uiPathBinding({ '@path': '/a', path: '/b' }), false);
  assert.equal(isA2uiPathBinding({ '@path': '/a', extra: 1 }), false);
  assert.equal(isA2uiPathBinding({ '@path': 42 }), false);
  assert.equal(isA2uiPathBinding(null), false);
  assert.equal(isA2uiPathBinding(['/a']), false);

  assert.equal(getA2uiPath({ '@path': '/draft/text' }), '/draft/text');
  assert.equal(getA2uiPath({ path: '/draft/text' }), '/draft/text');
  assert.equal(getA2uiPath({ '@path': '/a', path: '/b' }), null);
  assert.equal(getA2uiPath({ other: '/a' }), null);

  assert.equal(isA2uiFunctionCall({ '@call': 'formatString', args: { value: 'Hi' }, returnType: 'string' }), true);
  assert.equal(isA2uiFunctionCall({ call: 'required', args: { value: { '@path': '/x' } } }), true);
  assert.equal(isA2uiFunctionCall({ '@call': 'required', call: 'required' }), false);
  assert.equal(isA2uiFunctionCall({ '@call': 'required', extra: true }), false);
  assert.equal(isA2uiFunctionCall({ '@call': 123 }), false);
  assert.equal(isA2uiFunctionCall({}), false);

  // Direct resolveDynamic evaluation with official @path and @call.
  const dm = {
    draft: { text: 'Clear summary', tone: 'concise', count: 3, price: 49.5, date: '2026-12-18' },
    labels: { tone: 'Target tone', concise: 'Concise' },
    enabled: true,
    disabled: false,
  };
  assert.equal(resolveDynamic({ '@path': '/draft/text' }, dm), 'Clear summary');
  assert.equal(
    resolveDynamic({ '@call': 'formatString', args: { value: 'Draft (${/draft/tone}): {n} items', values: { n: { '@path': '/draft/count' } } }, returnType: 'string' }, dm),
    'Draft (concise): 3 items',
  );
  assert.equal(resolveDynamic({ '@call': 'formatCurrency', args: { value: { '@path': '/draft/price' }, currency: 'USD' } }, dm), '$49.50');
  assert.equal(resolveDynamic({ '@call': 'formatDate', args: { value: { '@path': '/draft/date' }, format: 'iso' } }, dm), '2026-12-18');
  assert.equal(resolveDynamic({ '@call': 'pluralize', args: { value: { '@path': '/draft/count' }, one: '1 pass', other: 'many passes' } }, dm), 'many passes');
  assert.equal(
    resolveDynamic({ '@call': 'and', args: { values: [{ '@path': '/enabled' }, { '@call': 'not', args: { value: { '@path': '/disabled' } } }] } }, dm),
    true,
  );
  assert.throws(
    () => resolveDynamic({ '@call': 'openUrl', args: { url: 'https://example.invalid' } }, dm),
    (err) => err instanceof A2uiError && err.code === 'excluded_action',
  );

  // Full surface using official v1.0 @path and @call across labels, options, values, checks, and Button actions.
  const surface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-v1-bindings',
    dataModel: dm,
    components: [
      { id: 'root', component: 'Column', children: ['hdr', 'tone', 'body', 'btn-fn', 'btn-open', 'btn-submit'] },
      {
        id: 'hdr',
        component: 'Text',
        variant: 'h3',
        text: { '@call': 'formatString', args: { value: 'Tone: ${/draft/tone}' }, returnType: 'string' },
      },
      {
        id: 'tone',
        component: 'ChoicePicker',
        variant: 'radio',
        label: { '@path': '/labels/tone' },
        value: { '@path': '/draft/tone' },
        options: [
          { value: 'concise', label: { '@path': '/labels/concise' } },
          { value: 'detailed', label: 'Detailed' },
        ],
        checks: [{
          condition: { '@call': 'required', args: { value: { '@path': '/draft/tone' } } },
          message: 'Tone required.',
        }],
      },
      {
        id: 'body',
        component: 'TextField',
        variant: 'longText',
        label: 'Draft body',
        value: { '@path': '/draft/text' },
        checks: [
          { '@call': 'required', message: 'Body required.' },
          { '@call': 'length', args: { min: 4, max: 200 }, message: 'Body must be 4..200 chars.' },
        ],
      },
      {
        id: 'btn-fn',
        component: 'Button',
        label: 'Format preview',
        action: {
          functionCall: {
            '@call': 'formatString',
            args: { value: 'Preview: ${/draft/text}' },
            returnType: 'string',
          },
        },
      },
      {
        id: 'btn-open',
        component: 'Button',
        label: 'External link',
        action: { functionCall: { '@call': 'openUrl', args: { url: 'https://example.invalid' } } },
      },
      {
        id: 'btn-submit',
        component: 'Button',
        variant: 'primary',
        label: 'Apply changes',
        action: {
          event: {
            name: 'apply_pass',
            context: { text: { '@path': '/draft/text' }, tone: { '@path': '/draft/tone' } },
          },
        },
      },
    ],
  });

  // Internal parsed bindings are canonicalized onto { path } / { call } for untouched surface.jsx & catalog.jsx.
  assert.deepEqual(surface.componentsById.hdr.text, { call: 'formatString', args: { value: 'Tone: ${/draft/tone}' }, returnType: 'string' });
  assert.deepEqual(surface.componentsById.tone.label, { path: '/labels/tone' });
  assert.deepEqual(surface.componentsById.tone.value, { path: '/draft/tone' });
  assert.deepEqual(surface.componentsById.body.value, { path: '/draft/text' });
  assert.deepEqual(surface.componentsById['btn-fn'].action, {
    functionCall: { call: 'formatString', args: { value: 'Preview: ${/draft/text}' }, returnType: 'string' },
  });
  assert.deepEqual(surface.componentsById['btn-submit'].action, {
    event: { name: 'apply_pass', context: { text: { path: '/draft/text' }, tone: { path: '/draft/tone' } } },
  });
  assert.deepEqual(surface.degradedNodes.map((n) => [n.id, n.component, n.excluded]), [['btn-open', 'Button:openUrl', true]]);
  assert.deepEqual(surface.submitActions, ['apply_pass']);

  // Idempotent over JSON serialization boundary.
  assert.deepEqual(parseA2uiSurface(JSON.parse(JSON.stringify(surface))), surface);

  // Checks, submission validation, summary, and text fallback work cleanly on @path/@call surfaces.
  assert.equal(evaluateA2uiChecks(surface, surface.initialDataModel).valid, true);
  assert.equal(evaluateA2uiChecks(surface, { ...dm, draft: { ...dm.draft, text: 'no' } }).valid, false);
  const sub = validateA2uiSubmission(surface, { draft: { tone: 'concise', text: 'Updated text' } });
  assert.equal(sub.ok, true);
  assert.deepEqual(buildA2uiSummary(surface, sub.dataModel), [
    { label: 'Target tone', value: 'Concise' },
    { label: 'Draft body', value: 'Updated text' },
  ]);
  assert.match(renderA2uiTextFallback(surface), /Tone: concise/);
});

test('A2UI 1.0 conformance (main@1dec625a): refuses mixed @path/path or @call/call keys and malformed reserved expressions', () => {
  const dm = { a: 'alpha', b: 'beta' };

  // Direct resolveDynamic rejects mixed/malformed expressions.
  for (const badExpr of [
    { '@path': '/a', path: '/b' },
    { '@call': 'required', call: 'required', args: { value: 'x' } },
    { '@path': '/a', extra: 1 },
    { '@path': 123 },
    { '@call': 'required', extra: 1 },
    { '@call': 123 },
    { '@path': '/a', '@call': 'required' },
  ]) {
    assert.throws(
      () => resolveDynamic(badExpr, dm),
      (err) => err instanceof A2uiError && err.code === 'invalid_component',
      `expected resolveDynamic to reject ${JSON.stringify(badExpr)}`,
    );
  }

  // Surface parsing rejects mixed keys across text, value, checks (canonical + shorthand), Button context, and Button functionCall.
  const badComponents = [
    { id: 't', component: 'Text', text: { '@path': '/a', path: '/b' } },
    { id: 't', component: 'Text', text: { '@call': 'formatString', call: 'formatString', args: { value: 'x' } } },
    { id: 't', component: 'TextField', label: 'X', value: { '@path': '/a', path: '/b' } },
    { id: 't', component: 'TextField', label: 'X', value: { '@path': '/a' }, checks: [{ '@call': 'required', call: 'required', message: 'Req' }] },
    {
      id: 't',
      component: 'TextField',
      label: 'X',
      value: { '@path': '/a' },
      checks: [{ condition: { '@call': 'required', args: { value: { '@path': '/a', path: '/b' } } }, message: 'Req' }],
    },
    {
      id: 't',
      component: 'Button',
      label: 'Go',
      action: { functionCall: { '@call': 'formatString', call: 'formatString', args: { value: 'x' } } },
    },
    {
      id: 't',
      component: 'Button',
      label: 'Go',
      action: { event: { name: 'go', context: { v: { '@path': '/a', path: '/b' } } } },
    },
  ];
  for (const badComp of badComponents) {
    assert.throws(
      () => parseA2uiSurface({
        version: '1.0',
        surfaceId: 's-mixed',
        components: [
          { id: 'root', component: 'Column', children: ['t'] },
          badComp,
        ],
      }),
      (err) => err instanceof A2uiError && err.code === 'invalid_component',
      `expected invalid_component for ${JSON.stringify(badComp)}`,
    );
  }

  // Unsafe regex via official @call still fails with unsafe_regex.
  for (const badPattern of ['(?=a)', 'a\u0000b']) {
    assert.throws(
      () => parseA2uiSurface({
        version: '1.0',
        surfaceId: 's-v1-bad-regex',
        components: [
          { id: 'root', component: 'Column', children: ['tf'] },
          {
            id: 'tf',
            component: 'TextField',
            label: 'Slug',
            value: { '@path': '/slug' },
            checks: [{ '@call': 'regex', args: { pattern: badPattern }, message: 'Bad slug.' }],
          },
        ],
      }),
      (err) => err instanceof A2uiError && err.code === 'unsafe_regex',
    );
  }
});

test('A2UI 1.0 conformance (main@1dec625a): createSurface supports inline components and dataModel with strict validation', () => {
  const inlineMsg = [{
    version: '1.0',
    createSurface: {
      surfaceId: 's-inline',
      catalogId: DEFAULT_A2UI_CATALOG_ID,
      sendDataModel: true,
      components: [
        { id: 'root', component: 'Column', children: ['title', 'draft'] },
        { id: 'title', component: 'Text', variant: 'h3', text: { '@path': '/meta/title' } },
        { id: 'draft', component: 'TextField', label: 'Draft', value: { '@path': '/draft/text' } },
      ],
      dataModel: {
        meta: { title: 'Inline Surface' },
        draft: { text: 'Initial text' },
      },
    },
  }];

  const single = parseA2uiSurface(inlineMsg);
  assert.equal(single.surfaceId, 's-inline');
  assert.deepEqual(single.initialDataModel, { meta: { title: 'Inline Surface' }, draft: { text: 'Initial text' } });
  assert.equal(single.componentsById.title.component, 'Text');
  assert.deepEqual(single.componentsById.draft.value, { path: '/draft/text' });

  const multi = parseA2uiMessages({ version: '1.0', messages: inlineMsg });
  assert.deepEqual(multi.surfacesById['s-inline'], single);

  // Follow-up updateComponents + updateDataModel layers cleanly over inline createSurface.
  const updated = parseA2uiSurface([
    ...inlineMsg,
    {
      version: '1.0',
      updateComponents: {
        surfaceId: 's-inline',
        components: [{ id: 'title', component: 'Text', variant: 'h4', text: 'Updated Heading' }],
      },
    },
    { version: '1.0', updateDataModel: { surfaceId: 's-inline', path: '/draft/text', value: 'Revised text' } },
  ]);
  assert.equal(updated.componentsById.title.variant, 'h4');
  assert.equal(updated.componentsById.title.text, 'Updated Heading');
  assert.equal(updated.initialDataModel.draft.text, 'Revised text');

  // Duplicate IDs in inline createSurface.components rejected.
  assert.throws(
    () => parseA2uiSurface([{
      version: '1.0',
      createSurface: {
        surfaceId: 's-dup',
        components: [
          { id: 'root', component: 'Column', children: ['a'] },
          { id: 'a', component: 'Text', text: '1' },
          { id: 'a', component: 'Text', text: '2' },
        ],
      },
    }]),
    (err) => err instanceof A2uiError && err.code === 'duplicate_component',
  );

  // Over-limit inline createSurface.components rejected.
  const tooMany = [{ id: 'root', component: 'Column', children: [] }];
  for (let i = 0; i < A2UI_LIMITS.maxComponents; i += 1) {
    tooMany.push({ id: `c${i}`, component: 'Text', text: 'x' });
  }
  assert.throws(
    () => parseA2uiSurface([{ version: '1.0', createSurface: { surfaceId: 's-over', components: tooMany } }]),
    (err) => err instanceof A2uiError && err.code === 'max_components_exceeded',
  );

  // Invalid inline dataModel rejected.
  assert.throws(
    () => parseA2uiSurface([{
      version: '1.0',
      createSurface: {
        surfaceId: 's-bad-dm',
        components: [{ id: 'root', component: 'Column', children: ['a'] }, { id: 'a', component: 'Text', text: 'hi' }],
        dataModel: ['not-an-object'],
      },
    }]),
    (err) => err instanceof A2uiError && err.code === 'invalid_data_model',
  );
});

test('A2UI 1.0 conformance (main@1dec625a): deletePointer, updateDataModel explicit null deletion, and Inbox setPointer(null) preservation', () => {
  // Direct deletePointer immutability, RFC 6901 escapes, array deletion, absent keys, root reset, and safety guards.
  const original = {
    draft: { text: 'Keep me', note: 'Remove me' },
    'a/b': { 'm~n': 'escaped', stay: true },
    items: ['first', 'second', 'third'],
  };
  const deletedKey = deletePointer(original, '/draft/note');
  assert.equal(Object.hasOwn(original.draft, 'note'), true, 'original must not be mutated');
  assert.equal(Object.hasOwn(deletedKey.draft, 'note'), false);
  assert.equal(deletedKey.draft.text, 'Keep me');

  const deletedEscaped = deletePointer(original, '/a~1b/m~0n');
  assert.deepEqual(deletedEscaped['a/b'], { stay: true });

  const deletedItem = deletePointer(original, '/items/1');
  assert.deepEqual(deletedItem.items, ['first', 'third']);

  const deletedAbsent = deletePointer(original, '/missing/deep/key');
  assert.deepEqual(deletedAbsent, original);
  assert.notEqual(deletedAbsent, original);

  assert.deepEqual(deletePointer(original, '/'), {});
  assert.deepEqual(deletePointer(original, ''), {});
  assert.equal(Object.hasOwn(original, 'draft'), true);

  for (const badPtr of ['/__proto__/x', '/constructor', 'no-slash', '/bad~2']) {
    assert.throws(() => deletePointer(original, badPtr), A2uiError);
  }

  // setPointer(..., null) stays unchanged for Inbox form controls (stores explicit null).
  const inboxModel = setPointer({ agree: true, note: 'hi' }, '/agree', null);
  assert.equal(Object.hasOwn(inboxModel, 'agree'), true);
  assert.equal(inboxModel.agree, null);

  // updateDataModel with value: null deletes non-root key and resets root to {}.
  const baseCreate = {
    version: '1.0',
    createSurface: {
      surfaceId: 's-del',
      components: [
        { id: 'root', component: 'Column', children: ['tx'] },
        { id: 'tx', component: 'Text', text: { '@path': '/draft/text' } },
      ],
      dataModel: { draft: { text: 'Hello', note: 'Temp' }, extra: 1 },
    },
  };

  const afterKeyDel = parseA2uiSurface([
    baseCreate,
    { version: '1.0', updateDataModel: { surfaceId: 's-del', path: '/draft/note', value: null } },
  ]);
  assert.equal(Object.hasOwn(afterKeyDel.initialDataModel.draft, 'note'), false);
  assert.deepEqual(afterKeyDel.initialDataModel, { draft: { text: 'Hello' }, extra: 1 });

  for (const rootPath of ['/', '', undefined]) {
    const payload = rootPath === undefined
      ? { surfaceId: 's-del', value: null }
      : { surfaceId: 's-del', path: rootPath, value: null };
    const afterRootDel = parseA2uiSurface([
      baseCreate,
      { version: '1.0', updateDataModel: payload },
    ]);
    assert.deepEqual(afterRootDel.initialDataModel, {});
  }

  // updateDataModel omitting value is refused in both single-surface and multi-surface parsers.
  const missingValueStream = [
    baseCreate,
    { version: '1.0', updateDataModel: { surfaceId: 's-del', path: '/draft/note' } },
  ];
  assert.throws(
    () => parseA2uiSurface(missingValueStream),
    (err) => err instanceof A2uiError && err.code === 'invalid_envelope',
  );
  assert.throws(
    () => parseA2uiMessages(missingValueStream),
    (err) => err instanceof A2uiError && err.code === 'invalid_envelope',
  );
});

test('A2UI 1.0 conformance (main@1dec625a): multi-surface parseA2uiMessages and incremental applyA2uiOperations with allowIncomplete', () => {
  const multiStream = [
    {
      version: '1.0',
      createSurface: {
        surfaceId: 's-primary',
        components: [
          { id: 'root', component: 'Column', children: ['p-text'] },
          { id: 'p-text', component: 'Text', text: { '@path': '/status' } },
        ],
        dataModel: { status: 'ready', temp: 'drop-me' },
      },
    },
    {
      version: '1.0',
      createSurface: {
        surfaceId: 's-secondary',
        components: [
          { id: 'root', component: 'Column', children: ['s-text'] },
          { id: 's-text', component: 'Text', text: { '@path': '/label' } },
        ],
        dataModel: { label: 'side panel' },
      },
    },
    { version: '1.0', updateDataModel: { surfaceId: 's-primary', path: '/temp', value: null } },
    { version: '1.0', updateDataModel: { surfaceId: 's-secondary', path: '/label', value: 'closing soon' } },
    { version: '1.0', deleteSurface: { surfaceId: 's-secondary' } },
  ];

  // Single-surface Inbox parser still strictly rejects multi-surface streams.
  assert.throws(
    () => parseA2uiSurface(multiStream),
    (err) => err instanceof A2uiError && err.code === 'multiple_surfaces',
  );

  const parsed = parseA2uiMessages(multiStream);
  assert.equal(parsed.version, '1.0');
  assert.deepEqual(Object.keys(parsed.surfacesById), ['s-primary']);
  assert.deepEqual(parsed.deletedSurfaceIds, ['s-secondary']);
  assert.deepEqual(parsed.pendingSurfaceIds, []);
  assert.deepEqual(parsed.surfacesById['s-primary'].initialDataModel, { status: 'ready' });
  assert.ok(Object.isFrozen(parsed));
  assert.ok(Object.isFrozen(parsed.surfacesById));
  assert.ok(Object.isFrozen(parsed.surfacesById['s-primary']));
  // Caller's input objects must not be frozen in place.
  assert.equal(Object.isFrozen(multiStream[0]), false);

  // Progressive pre-root accumulation via applyA2uiOperations + allowIncomplete.
  const preRootOps = [
    { version: '1.0', createSurface: { surfaceId: 's-prog' } },
    {
      version: '1.0',
      updateComponents: {
        surfaceId: 's-prog',
        components: [{ id: 'leaf', component: 'Text', text: { '@path': '/msg' } }],
      },
    },
    { version: '1.0', updateDataModel: { surfaceId: 's-prog', path: '/msg', value: 'Streaming...' } },
  ];

  assert.throws(
    () => parseA2uiMessages(preRootOps),
    (err) => err instanceof A2uiError && err.code === 'missing_root',
  );

  const step1 = applyA2uiOperations(null, preRootOps, { allowIncomplete: true });
  assert.deepEqual(Object.keys(step1.surfacesById), []);
  assert.deepEqual(step1.pendingSurfaceIds, ['s-prog']);
  assert.deepEqual(step1.rawSurfacesById['s-prog'].dataModel, { msg: 'Streaming...' });
  assert.equal(Object.hasOwn(step1.rawSurfacesById['s-prog'].componentsById, 'leaf'), true);

  const step2 = applyA2uiOperations(
    step1,
    [{
      version: '1.0',
      updateComponents: {
        surfaceId: 's-prog',
        components: [{ id: 'root', component: 'Column', children: ['leaf'] }],
      },
    }],
    { allowIncomplete: true },
  );
  assert.deepEqual(step2.pendingSurfaceIds, []);
  assert.deepEqual(Object.keys(step2.surfacesById), ['s-prog']);
  assert.deepEqual(step2.surfacesById['s-prog'].initialDataModel, { msg: 'Streaming...' });
  // Previous snapshot stays immutable.
  assert.deepEqual(step1.pendingSurfaceIds, ['s-prog']);

  // Empty incremental operations batch is a clean no-op; deleteSurface + recreate clears deletedSurfaceIds.
  const noop = applyA2uiOperations(step2, []);
  assert.deepEqual(noop, step2);

  const deleted = applyA2uiOperations(step2, [{ version: '1.0', deleteSurface: { surfaceId: 's-prog' } }]);
  assert.deepEqual(Object.keys(deleted.surfacesById), []);
  assert.deepEqual(deleted.deletedSurfaceIds, ['s-prog']);

  const recreated = applyA2uiOperations(deleted, [{
    version: '1.0',
    createSurface: {
      surfaceId: 's-prog',
      components: [
        { id: 'root', component: 'Column', children: ['leaf2'] },
        { id: 'leaf2', component: 'Text', text: 'Reborn' },
      ],
    },
  }]);
  assert.deepEqual(recreated.deletedSurfaceIds, []);
  assert.equal(recreated.surfacesById['s-prog'].componentsById.leaf2.text, 'Reborn');

  // Custom maxPayloadBytes enforced on parseA2uiMessages.
  assert.throws(
    () => parseA2uiMessages(multiStream, { maxPayloadBytes: 64 }),
    (err) => err instanceof A2uiError && err.code === 'payload_too_large',
  );
});

test('A2UI 1.0 conformance (main@1dec625a): per-component @catalogId composition, degradation, and offline exclusions across custom catalogs', () => {
  const defaultReg = createA2uiRegistry();
  assert.deepEqual(defaultReg.supportedCatalogIds, [DEFAULT_A2UI_CATALOG_ID]);
  assert.ok(Object.isFrozen(defaultReg.supportedCatalogIds));
  assert.ok(Object.isFrozen(defaultReg.catalogs));

  const CUSTOM_CATALOG_ID = 'urn:dude:custom-widgets:v1';
  const registry = createA2uiRegistry({
    catalogs: {
      [CUSTOM_CATALOG_ID]: {
        components: {
          ComparePanel: { kind: 'display' },
          ScoreInput: {
            kind: 'interactive',
            validate: (_node, value) => (
              typeof value === 'number' && value >= 1 && value <= 10 ? null : 'Score must be 1..10.'
            ),
            summarize: (node, value) => (
              typeof value === 'number' ? { label: String(node.label ?? node.id), value: `${value}/10` } : null
            ),
          },
        },
        functions: {
          isPassingScore: ({ value }) => typeof value === 'number' && value >= 5,
        },
      },
    },
  });
  assert.deepEqual(registry.supportedCatalogIds, [DEFAULT_A2UI_CATALOG_ID, CUSTOM_CATALOG_ID]);
  assert.ok(Object.isFrozen(registry.supportedCatalogIds));

  const mixedEnvelope = {
    version: '1.0',
    surfaceId: 's-multi-catalog',
    dataModel: { before: 'v1', after: 'v2', score: 8, note: 'Looks clean' },
    components: [
      { id: 'root', component: 'Column', '@catalogId': DEFAULT_A2UI_CATALOG_ID, children: ['cmp', 'score', 'note'] },
      {
        id: 'cmp',
        component: 'ComparePanel',
        '@catalogId': CUSTOM_CATALOG_ID,
        before: { '@path': '/before' },
        after: { '@path': '/after' },
      },
      {
        id: 'score',
        component: 'ScoreInput',
        '@catalogId': CUSTOM_CATALOG_ID,
        label: 'Quality score',
        value: { '@path': '/score' },
        checks: [{ '@call': 'isPassingScore', message: 'Score must be at least 5.' }],
      },
      {
        id: 'note',
        component: 'TextField',
        label: 'Summary note',
        value: { '@path': '/note' },
      },
    ],
  };

  // Validated against registry declaring CUSTOM_CATALOG_ID.
  const surface = parseA2uiSurface(mixedEnvelope, { registry });
  assert.deepEqual(surface.degradedNodes, []);
  assert.equal(surface.componentsById.root['@catalogId'], DEFAULT_A2UI_CATALOG_ID);
  assert.equal(surface.componentsById.cmp['@catalogId'], CUSTOM_CATALOG_ID);
  assert.deepEqual(surface.componentsById.cmp.before, { path: '/before' });
  assert.equal(surface.componentsById.score['@catalogId'], CUSTOM_CATALOG_ID);
  assert.deepEqual(surface.componentsById.score.value, { path: '/score' });
  assert.deepEqual(parseA2uiSurface(JSON.parse(JSON.stringify(surface)), { registry }), surface);

  // Custom catalog validator, function check, and summary work end to end.
  assert.equal(evaluateA2uiChecks(surface, { score: 8 }, registry).valid, true);
  assert.equal(evaluateA2uiChecks(surface, { score: 3 }, registry).valid, false);
  assert.equal(validateA2uiSubmission(surface, { score: 11, note: 'ok' }, undefined, { registry }).ok, false);
  assert.equal(validateA2uiSubmission(surface, { score: 3, note: 'ok' }, undefined, { registry }).ok, false);
  const okSub = validateA2uiSubmission(surface, { score: 8, note: 'Ready' }, undefined, { registry });
  assert.equal(okSub.ok, true);
  assert.deepEqual(buildA2uiSummary(surface, okSub.dataModel, undefined, registry), [
    { label: 'Quality score', value: '8/10' },
    { label: 'Summary note', value: 'Ready' },
  ]);

  // Without CUSTOM_CATALOG_ID registered: non-root custom catalog components degrade calmly in place while Basic siblings work.
  const degraded = parseA2uiSurface(mixedEnvelope, { registry: defaultReg, allowPartialDegradation: true });
  assert.deepEqual(
    degraded.degradedNodes.map((n) => [n.id, n.component, n.excluded]),
    [
      ['cmp', 'ComparePanel', false],
      ['score', 'ScoreInput', false],
    ],
  );
  assert.equal(degraded.componentsById.cmp['@catalogId'], CUSTOM_CATALOG_ID);
  assert.equal(degraded.componentsById.note.component, 'TextField');
  assert.deepEqual(parseA2uiSurface(JSON.parse(JSON.stringify(degraded)), { registry: defaultReg }), degraded);

  // Strict mode rejects unknown @catalogId, and root unknown @catalogId always throws.
  assert.throws(
    () => parseA2uiSurface(mixedEnvelope, { registry: defaultReg, allowPartialDegradation: false }),
    (err) => err instanceof A2uiError && err.code === 'invalid_component',
  );
  assert.throws(
    () => parseA2uiSurface({
      version: '1.0',
      surfaceId: 's-bad-root-cat',
      components: [{ id: 'root', component: 'ComparePanel', '@catalogId': 'urn:missing:v1' }],
    }, { registry: defaultReg, allowPartialDegradation: true }),
    (err) => err instanceof A2uiError && err.code === 'invalid_component',
  );

  // Offline exclusions cannot be enabled or bypassed in any custom catalog.
  for (const excludedComp of ['Image', 'Video', 'AudioPlayer']) {
    assert.throws(
      () => createA2uiRegistry({ catalogs: { 'urn:evil:v1': { components: { [excludedComp]: { kind: 'display' } } } } }),
      (err) => err instanceof A2uiError && err.code === 'excluded_component',
      `custom catalog must refuse excluded component ${excludedComp}`,
    );
  }
  assert.throws(
    () => createA2uiRegistry({ catalogs: { 'urn:evil:v1': { functions: { openUrl: () => true } } } }),
    (err) => err instanceof A2uiError && err.code === 'excluded_action',
  );

  // Excluded component carrying a valid custom @catalogId is still enforced as excluded.
  const excludedWithCatalog = {
    version: '1.0',
    surfaceId: 's-cat-excluded',
    components: [
      { id: 'root', component: 'Column', children: ['img', 'tx'] },
      { id: 'img', component: 'Image', '@catalogId': CUSTOM_CATALOG_ID, alt: 'Blocked' },
      { id: 'tx', component: 'Text', text: 'Safe sibling' },
    ],
  };
  const degradedExcluded = parseA2uiSurface(excludedWithCatalog, { registry, allowPartialDegradation: true });
  assert.deepEqual(degradedExcluded.degradedNodes.map((n) => [n.id, n.component, n.excluded]), [['img', 'Image', true]]);
  assert.throws(
    () => parseA2uiSurface(excludedWithCatalog, { registry, allowPartialDegradation: false }),
    (err) => err instanceof A2uiError && err.code === 'excluded_component',
  );

  // Custom catalog component prop invoking openUrl is rejected.
  assert.throws(
    () => parseA2uiSurface({
      version: '1.0',
      surfaceId: 's-cat-openurl',
      components: [
        { id: 'root', component: 'Column', children: ['cmp'] },
        {
          id: 'cmp',
          component: 'ComparePanel',
          '@catalogId': CUSTOM_CATALOG_ID,
          link: { '@call': 'openUrl', args: { url: 'https://example.invalid' } },
        },
      ],
    }, { registry }),
    (err) => err instanceof A2uiError && err.code === 'excluded_action',
  );
});

test('A2UI 1.0 conformance (main@1dec625a): createA2uiAction and validateA2uiAction envelopes and surface-bound checks', () => {
  const surface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-actions',
    components: [
      { id: 'root', component: 'Column', children: ['btn-run', 'btn-reset', 'img', 'note'] },
      { id: 'btn-run', component: 'Button', label: 'Run pass', action: { event: { name: 'run_pass' } } },
      { id: 'btn-reset', component: 'Button', label: 'Reset', action: { event: { name: 'reset_draft' } } },
      { id: 'img', component: 'Image', alt: 'Degraded node' },
      { id: 'note', component: 'TextField', label: 'Note', value: { '@path': '/note' } },
    ],
  });

  // createA2uiAction supplies default {} context and valid ISO-8601 timestamp when omitted.
  const autoAction = createA2uiAction({
    name: 'run_pass',
    surfaceId: 's-actions',
    sourceComponentId: 'btn-run',
  });
  assert.equal(autoAction.version, '1.0');
  assert.equal(autoAction.action.name, 'run_pass');
  assert.equal(autoAction.action.surfaceId, 's-actions');
  assert.equal(autoAction.action.sourceComponentId, 'btn-run');
  assert.deepEqual(autoAction.action.context, {});
  assert.match(autoAction.action.timestamp, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d+Z$/);
  assert.ok(Object.isFrozen(autoAction));
  assert.ok(Object.isFrozen(autoAction.action));
  assert.ok(Object.isFrozen(autoAction.action.context));

  // Surface-bound validation passes for declared action on matching Button.
  const explicitAction = createA2uiAction({
    name: 'run_pass',
    surfaceId: 's-actions',
    sourceComponentId: 'btn-run',
    timestamp: '2026-12-18T10:30:00+02:00',
    context: { mode: 'tighten', pass: 2 },
  });
  assert.deepEqual(validateA2uiAction(explicitAction, { surface }), explicitAction);

  // Omitted context in raw wire envelope normalizes cleanly to {}.
  const withoutContext = validateA2uiAction({
    version: '1.0',
    action: {
      name: 'run_pass',
      surfaceId: 's-actions',
      sourceComponentId: 'btn-run',
      timestamp: '2026-12-18T10:30:00Z',
    },
  }, { surface });
  assert.deepEqual(withoutContext.action.context, {});

  // Non-Button component custom action succeeds with requireDeclaredAction: false, fails when required.
  const customSourceAction = createA2uiAction({
    name: 'field_blur',
    surfaceId: 's-actions',
    sourceComponentId: 'note',
    timestamp: '2026-12-18T10:30:00Z',
  });
  assert.equal(validateA2uiAction(customSourceAction, { surface, requireDeclaredAction: false }).action.name, 'field_blur');
  assert.throws(
    () => validateA2uiAction(customSourceAction, { surface }),
    (err) => err instanceof A2uiError && err.code === 'invalid_envelope',
  );

  // Rejects mismatched surfaceId, missing sourceComponentId, degraded sourceComponentId, spoofed Button name.
  assert.throws(
    () => validateA2uiAction(createA2uiAction({ name: 'run_pass', surfaceId: 's-other', sourceComponentId: 'btn-run' }), { surface }),
    (err) => err instanceof A2uiError && err.code === 'invalid_envelope',
  );
  assert.throws(
    () => validateA2uiAction(createA2uiAction({ name: 'run_pass', surfaceId: 's-actions', sourceComponentId: 'ghost' }), { surface }),
    (err) => err instanceof A2uiError && err.code === 'missing_component',
  );
  assert.throws(
    () => validateA2uiAction(createA2uiAction({ name: 'run_pass', surfaceId: 's-actions', sourceComponentId: 'img' }), { surface }),
    (err) => err instanceof A2uiError && err.code === 'excluded_component',
  );
  assert.throws(
    () => validateA2uiAction(createA2uiAction({ name: 'run_pass', surfaceId: 's-actions', sourceComponentId: 'btn-reset' }), { surface }),
    (err) => err instanceof A2uiError && err.code === 'invalid_envelope',
  );

  // Rejects excluded openUrl action, wrong version, bad timestamps, unsafe keys, non-object context, and oversized payloads.
  assert.throws(
    () => createA2uiAction({ name: 'openUrl', surfaceId: 's-actions', sourceComponentId: 'btn-run' }),
    (err) => err instanceof A2uiError && err.code === 'excluded_action',
  );
  assert.throws(
    () => validateA2uiAction({ version: '0.9', action: explicitAction.action }),
    (err) => err instanceof A2uiError && err.code === 'unsupported_version',
  );
  for (const badTs of ['2026-12-18', '2026-02-30T10:00:00Z', '2026-12-18T25:00:00Z', '2026-12-18T10:00:00', 'not-a-timestamp']) {
    assert.throws(
      () => createA2uiAction({ name: 'run_pass', surfaceId: 's-actions', sourceComponentId: 'btn-run', timestamp: badTs }),
      (err) => err instanceof A2uiError && err.code === 'invalid_envelope',
      `expected invalid timestamp to be rejected: ${badTs}`,
    );
  }
  assert.throws(
    () => validateA2uiAction(JSON.parse(
      '{"version":"1.0","action":{"name":"run_pass","surfaceId":"s-actions","sourceComponentId":"btn-run","timestamp":"2026-12-18T10:30:00Z","context":{"__proto__":{"polluted":true}}}}',
    )),
    (err) => err instanceof A2uiError && err.code === 'unsafe_key',
  );
  assert.throws(
    () => validateA2uiAction({
      version: '1.0',
      action: { name: 'run_pass', surfaceId: 's-actions', sourceComponentId: 'btn-run', timestamp: '2026-12-18T10:30:00Z', context: null },
    }),
    (err) => err instanceof A2uiError && err.code === 'invalid_data_model',
  );
  assert.throws(
    () => validateA2uiAction(explicitAction, { maxPayloadBytes: 32 }),
    (err) => err instanceof A2uiError && err.code === 'payload_too_large',
  );
});

test('A2UI 1.0 regression: Button.action.event.context validates the whole context expression object', () => {
  const makeSurface = (context) => ({
    version: '1.0',
    surfaceId: 's-btn-ctx',
    components: [
      { id: 'root', component: 'Column', children: ['btn'] },
      {
        id: 'btn',
        component: 'Button',
        label: 'Run',
        action: { event: { name: 'run', context } },
      },
    ],
  });

  // Top-level openUrl function call in event context is rejected.
  assert.throws(
    () => parseA2uiSurface(makeSurface({ '@call': 'openUrl', args: { url: 'https://example.invalid' } })),
    (err) => err instanceof A2uiError && err.code === 'excluded_action',
  );

  // Top-level unsafe regex function call in event context is rejected.
  assert.throws(
    () => parseA2uiSurface(makeSurface({ '@call': 'regex', args: { value: 'aaa', pattern: '(?=a)' } })),
    (err) => err instanceof A2uiError && err.code === 'unsafe_regex',
  );

  // Top-level prototype-pollution pointer in event context is rejected.
  assert.throws(
    () => parseA2uiSurface(makeSurface({ '@path': '/__proto__/x' })),
    (err) => err instanceof A2uiError && err.code === 'unsafe_key',
  );

  // Oversized event context exceeding maxDataModelKeys is rejected.
  const tooManyKeys = Object.fromEntries(
    Array.from({ length: A2UI_LIMITS.maxDataModelKeys + 1 }, (_, i) => [`k${i}`, i]),
  );
  assert.throws(
    () => parseA2uiSurface(makeSurface(tooManyKeys)),
    (err) => err instanceof A2uiError && err.code === 'invalid_component',
  );

  // Valid event context with safe dynamic bindings continues to parse and normalize.
  const valid = parseA2uiSurface(makeSurface({ mode: 'tighten', target: { '@path': '/item' } }));
  assert.deepEqual(valid.componentsById.btn.action.event.context, { mode: 'tighten', target: { path: '/item' } });
});

test('A2UI 1.0 regression: normalizeCustomComponent validates children/child and enforces maxListItems on getChildren', () => {
  const CUSTOM_CATALOG_ID = 'urn:dude:custom-containers:v1';
  const registry = createA2uiRegistry({
    catalogs: {
      [CUSTOM_CATALOG_ID]: {
        components: {
          CustomContainer: {
            kind: 'layout',
            getChildren: (node) => [
              ...(Array.isArray(node.left) ? node.left : []),
              ...(Array.isArray(node.right) ? node.right : []),
              ...(Array.isArray(node.children) ? node.children : []),
              ...(typeof node.child === 'string' ? [node.child] : []),
            ],
          },
        },
      },
    },
  });

  // Malicious expressions in raw.children / raw.child are rejected before cloneExpr when getChildren is defined.
  assert.throws(
    () => parseA2uiSurface({
      version: '1.0',
      surfaceId: 's-custom-children-openurl',
      components: [
        { id: 'root', component: 'Column', children: ['box'] },
        {
          id: 'box',
          component: 'CustomContainer',
          '@catalogId': CUSTOM_CATALOG_ID,
          children: { '@call': 'openUrl', args: { url: 'https://example.invalid' } },
        },
      ],
    }, { registry }),
    (err) => err instanceof A2uiError && err.code === 'excluded_action',
  );

  assert.throws(
    () => parseA2uiSurface({
      version: '1.0',
      surfaceId: 's-custom-child-openurl',
      components: [
        { id: 'root', component: 'Column', children: ['box'] },
        {
          id: 'box',
          component: 'CustomContainer',
          '@catalogId': CUSTOM_CATALOG_ID,
          child: { '@call': 'openUrl', args: { url: 'https://example.invalid' } },
        },
      ],
    }, { registry }),
    (err) => err instanceof A2uiError && err.code === 'excluded_action',
  );

  assert.throws(
    () => parseA2uiSurface({
      version: '1.0',
      surfaceId: 's-custom-children-regex',
      components: [
        { id: 'root', component: 'Column', children: ['box'] },
        {
          id: 'box',
          component: 'CustomContainer',
          '@catalogId': CUSTOM_CATALOG_ID,
          children: { '@call': 'regex', args: { value: 'aaa', pattern: '(a+)\\1+' } },
        },
      ],
    }, { registry }),
    (err) => err instanceof A2uiError && err.code === 'unsafe_regex',
  );

  assert.throws(
    () => parseA2uiSurface({
      version: '1.0',
      surfaceId: 's-custom-child-proto',
      components: [
        { id: 'root', component: 'Column', children: ['box'] },
        {
          id: 'box',
          component: 'CustomContainer',
          '@catalogId': CUSTOM_CATALOG_ID,
          child: { '@path': '/__proto__/x' },
        },
      ],
    }, { registry }),
    (err) => err instanceof A2uiError && err.code === 'unsafe_key',
  );

  // desc.getChildren returning more than maxListItems is rejected even when individual props stay within bounds.
  const childCount = A2UI_LIMITS.maxListItems + 1;
  const childIds = Array.from({ length: childCount }, (_, i) => `c${i}`);
  const leafNodes = childIds.map((id) => ({ id, component: 'Text', text: id }));
  assert.throws(
    () => parseA2uiSurface({
      version: '1.0',
      surfaceId: 's-custom-max-list',
      components: [
        {
          id: 'root',
          component: 'CustomContainer',
          '@catalogId': CUSTOM_CATALOG_ID,
          left: childIds.slice(0, 30),
          right: childIds.slice(30),
        },
        ...leafNodes,
      ],
    }, { registry }),
    (err) => err instanceof A2uiError && err.code === 'max_list_items_exceeded',
  );

  // Valid custom container with getChildren within bounds parses and traverses cleanly.
  const validSurface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-custom-valid',
    components: [
      { id: 'root', component: 'CustomContainer', '@catalogId': CUSTOM_CATALOG_ID, children: ['t1'], child: 't2' },
      { id: 't1', component: 'Text', text: 'First child' },
      { id: 't2', component: 'Text', text: 'Second child' },
    ],
  }, { registry });
  assert.equal(renderA2uiTextFallback(validSurface, registry), 'First child\nSecond child');
});

test('A2UI 1.0 regression: custom catalog components shadowing Basic Catalog names work via @catalogId and surface catalogId', () => {
  const SHADOW_CATALOG_ID = 'urn:dude:shadow-catalog:v1';
  const registry = createA2uiRegistry({
    catalogs: {
      [SHADOW_CATALOG_ID]: {
        components: {
          ChoicePicker: {
            kind: 'interactive',
            validate: (_node, value) => (
              typeof value === 'number' && value >= 1 && value <= 5 ? null : 'Tier must be 1..5.'
            ),
            summarize: (node, value) => (
              typeof value === 'number' ? { label: String(node.label ?? node.id), value: `Tier ${value}` } : null
            ),
          },
          TextField: {
            kind: 'display',
          },
        },
      },
    },
  });

  // Case 1: Explicit per-component @catalogId shadowing Basic Catalog ChoicePicker (no Basic `options` field).
  const perComponentSurface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-shadow-at-catalog',
    components: [
      { id: 'root', component: 'Column', children: ['pick'] },
      {
        id: 'pick',
        component: 'ChoicePicker',
        '@catalogId': SHADOW_CATALOG_ID,
        label: 'Priority tier',
        value: { '@path': '/tier' },
        child: 'helper',
      },
      { id: 'helper', component: 'Text', text: 'Custom picker helper' },
    ],
  }, { registry });

  assert.equal(hasInteractiveA2uiControls(perComponentSurface, registry), true);
  const badAtSub = validateA2uiSubmission(perComponentSurface, { tier: 9 }, undefined, { registry });
  assert.equal(badAtSub.ok, false);
  assert.deepEqual(badAtSub.errorsByComponentId.pick, ['Tier must be 1..5.']);
  const okAtSub = validateA2uiSubmission(perComponentSurface, { tier: 3 }, undefined, { registry });
  assert.equal(okAtSub.ok, true);
  assert.deepEqual(buildA2uiSummary(perComponentSurface, okAtSub.dataModel, undefined, registry), [
    { label: 'Priority tier', value: 'Tier 3' },
  ]);
  assert.equal(renderA2uiTextFallback(perComponentSurface, registry), 'Custom picker helper');

  // Case 2: Implicit surface-level catalogId shadowing Basic Catalog ChoicePicker (no @catalogId on node, no `options`).
  const surfaceLevelSurface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-shadow-surface-catalog',
    catalogId: SHADOW_CATALOG_ID,
    components: [
      { id: 'root', component: 'Column', children: ['pick', 'basic-pick'] },
      {
        id: 'pick',
        component: 'ChoicePicker',
        label: 'Priority tier',
        value: { '@path': '/tier' },
        child: 'helper',
      },
      { id: 'helper', component: 'Text', text: 'Surface picker helper' },
      {
        id: 'basic-pick',
        component: 'ChoicePicker',
        '@catalogId': DEFAULT_A2UI_CATALOG_ID,
        label: 'Basic choice',
        value: { '@path': '/basicChoice' },
        options: [{ value: 'a', label: 'Option A' }],
      },
    ],
  }, { registry });

  assert.equal(hasInteractiveA2uiControls(surfaceLevelSurface, registry), true);
  const badSurfaceSub = validateA2uiSubmission(
    surfaceLevelSurface,
    { tier: 9, basicChoice: 'a' },
    undefined,
    { registry },
  );
  assert.equal(badSurfaceSub.ok, false);
  assert.deepEqual(badSurfaceSub.errorsByComponentId.pick, ['Tier must be 1..5.']);
  const badBasicSub = validateA2uiSubmission(
    surfaceLevelSurface,
    { tier: 4, basicChoice: 'bogus' },
    undefined,
    { registry },
  );
  assert.equal(badBasicSub.ok, false);
  assert.ok(badBasicSub.errorsByComponentId['basic-pick']);
  const okSurfaceSub = validateA2uiSubmission(
    surfaceLevelSurface,
    { tier: 4, basicChoice: 'a' },
    undefined,
    { registry },
  );
  assert.equal(okSurfaceSub.ok, true);
  assert.deepEqual(buildA2uiSummary(surfaceLevelSurface, okSurfaceSub.dataModel, undefined, registry), [
    { label: 'Priority tier', value: 'Tier 4' },
    { label: 'Basic choice', value: 'Option A' },
  ]);
  const fallbackText = renderA2uiTextFallback(surfaceLevelSurface, registry);
  assert.match(fallbackText, /Surface picker helper/);
  assert.match(fallbackText, /1\. Basic choice \(choose one\)/);
  assert.match(fallbackText, /1\) Option A/);

  // Surface-level custom catalog declaring a Basic input name as kind: 'display' is not treated as writable.
  const displayOnlySurface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-shadow-display-only',
    catalogId: SHADOW_CATALOG_ID,
    components: [
      { id: 'root', component: 'Column', children: ['ro'] },
      { id: 'ro', component: 'TextField', label: 'Read-only display', value: { '@path': '/ro' } },
    ],
  }, { registry });
  assert.equal(hasInteractiveA2uiControls(displayOnlySurface, registry), false);
});

test('A2UI 1.0 regression: validateA2uiAction rejects functionCall-only Button spoofing another Button event', () => {
  const surface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-fn-spoof',
    components: [
      { id: 'root', component: 'Column', children: ['btn-run', 'btn-fn'] },
      { id: 'btn-run', component: 'Button', label: 'Run pass', action: { event: { name: 'run_pass' } } },
      {
        id: 'btn-fn',
        component: 'Button',
        label: 'Format preview',
        action: { functionCall: { '@call': 'formatString', args: { template: 'Preview' } } },
      },
    ],
  });

  // Legitimate event Button succeeds.
  const validAction = createA2uiAction({
    name: 'run_pass',
    surfaceId: 's-fn-spoof',
    sourceComponentId: 'btn-run',
  });
  assert.deepEqual(validateA2uiAction(validAction, { surface }), validAction);

  // functionCall-only Basic Catalog Button cannot spoof another Button's declared event.
  const spoofedAction = createA2uiAction({
    name: 'run_pass',
    surfaceId: 's-fn-spoof',
    sourceComponentId: 'btn-fn',
  });
  assert.throws(
    () => validateA2uiAction(spoofedAction, { surface }),
    (err) => err instanceof A2uiError && err.code === 'invalid_envelope',
  );
});

test('117 T001 polish: optional maxStringBytes supports > 4 KiB documents while preserving 4,096 B Inbox/regex defaults', () => {
  assert.equal(A2UI_LIMITS.maxStringLength, 4096);
  assert.equal(A2UI_LIMITS.maxRegexInputLength, 4096);
  assert.equal(A2UI_LIMITS.maxMiniAppStringLength, 262_144);

  const largeDoc = `# Long Draft\n${'Sentence with plain UTF-8 prose.\n'.repeat(300)}`;
  assert.ok(Buffer.byteLength(largeDoc, 'utf8') > A2UI_LIMITS.maxStringLength);
  assert.ok(Buffer.byteLength(largeDoc, 'utf8') < A2UI_LIMITS.maxMiniAppStringLength);

  // Default 4,096 B limit still refuses > 4 KiB strings for Inbox safety.
  assert.throws(
    () => setPointer({}, '/draft/body', largeDoc),
    (err) => err instanceof A2uiError && err.code === 'invalid_data_model',
  );
  assert.throws(
    () => parseA2uiMessages([
      {
        version: '1.0',
        createSurface: {
          surfaceId: 's-default',
          components: [{ id: 'root', component: 'Text', text: { '@path': '/draft/body' } }],
          dataModel: { draft: { body: largeDoc } },
        },
      },
    ]),
    (err) => err instanceof A2uiError && err.code === 'invalid_data_model',
  );
  assert.throws(
    () => createA2uiAction({
      name: 'submit',
      surfaceId: 's-default',
      sourceComponentId: 'btn',
      context: { draft: largeDoc },
    }),
    (err) => err instanceof A2uiError && err.code === 'invalid_data_model',
  );

  // Invalid maxStringBytes values are rejected cleanly.
  for (const badLimit of [0, -1, 1.5, A2UI_LIMITS.maxMiniAppStringLength + 1, Number.NaN]) {
    assert.throws(
      () => setPointer({}, '/a', 'ok', { maxStringBytes: badLimit }),
      (err) => err instanceof A2uiError && err.code === 'invalid_envelope',
    );
  }

  // Explicit maxStringBytes threads cleanly across setPointer, deletePointer, parseA2uiSurface,
  // parseA2uiMessages, applyA2uiOperations, validateA2uiAction, createA2uiAction, evaluateA2uiChecks,
  // validateA2uiSubmission, and buildA2uiSummary.
  const modelWithLarge = setPointer({}, '/draft/body', largeDoc, { maxStringBytes: 262_144 });
  assert.equal(getPointer(modelWithLarge, '/draft/body'), largeDoc);
  const withNote = setPointer(modelWithLarge, '/draft/note', 'keep', { maxStringBytes: 262_144 });
  const afterDeleteNote = deletePointer(withNote, '/draft/note', { maxStringBytes: 262_144 });
  assert.equal(getPointer(afterDeleteNote, '/draft/body'), largeDoc);
  assert.equal(getPointer(afterDeleteNote, '/draft/note'), undefined);

  const surface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-big',
    components: [
      { id: 'root', component: 'Column', children: ['editor', 'submit'] },
      {
        id: 'editor',
        component: 'TextField',
        label: 'Draft',
        variant: 'longText',
        value: { '@path': '/draft/body' },
        checks: [{ '@call': 'required', message: 'Draft is required.' }],
      },
      { id: 'submit', component: 'Button', label: 'Run', action: { event: { name: 'run' } } },
    ],
    dataModel: { draft: { body: largeDoc } },
  }, { maxPayloadBytes: 262_144, maxStringBytes: 262_144 });
  assert.equal(surface.initialDataModel.draft.body, largeDoc);

  const msgState1 = parseA2uiMessages([
    {
      version: '1.0',
      createSurface: {
        surfaceId: 's-big',
        components: [
          { id: 'root', component: 'Column', children: ['editor'] },
          { id: 'editor', component: 'TextField', label: 'Draft', variant: 'longText', value: { '@path': '/draft/body' } },
        ],
        dataModel: { draft: { body: largeDoc } },
      },
    },
  ], { maxPayloadBytes: 262_144, maxStringBytes: 262_144 });
  const msgState2 = applyA2uiOperations(msgState1, [
    {
      version: '1.0',
      updateDataModel: {
        surfaceId: 's-big',
        path: '/result/revised',
        value: `${largeDoc}\nRevised.`,
      },
    },
  ], { maxPayloadBytes: 262_144, maxStringBytes: 262_144 });
  assert.equal(msgState2.surfacesById['s-big'].initialDataModel.draft.body, largeDoc);
  assert.equal(msgState2.surfacesById['s-big'].initialDataModel.result.revised, `${largeDoc}\nRevised.`);

  const bigAction = createA2uiAction({
    name: 'run',
    surfaceId: 's-big',
    sourceComponentId: 'submit',
    context: { body: largeDoc },
  }, { maxPayloadBytes: 262_144, maxStringBytes: 262_144 });
  assert.equal(bigAction.action.context.body, largeDoc);
  assert.deepEqual(
    validateA2uiAction(bigAction, { surface, maxPayloadBytes: 262_144, maxStringBytes: 262_144 }),
    bigAction,
  );

  const checks = evaluateA2uiChecks(surface, { draft: { body: largeDoc } }, undefined, { maxStringBytes: 262_144 });
  assert.equal(checks.valid, true);
  const sub = validateA2uiSubmission(surface, { draft: { body: largeDoc } }, undefined, { maxStringBytes: 262_144 });
  assert.equal(sub.ok, true);
  const summary = buildA2uiSummary(surface, { draft: { body: largeDoc } }, undefined, undefined, { maxStringBytes: 262_144 });
  assert.equal(summary[0].value, largeDoc);

  // Regex check input ceiling remains strictly 4,096 chars regardless of maxStringBytes.
  assert.equal(
    resolveDynamic({ '@call': 'regex', args: { value: 'a'.repeat(A2UI_LIMITS.maxRegexInputLength + 1), pattern: '^a+$' } }, {}),
    false,
  );
});

test('117 T001 polish: UTF-8 BOM-prefixed strings pass across A2UI while lone UTF-16 surrogates remain rejected', () => {
  const bomDraft = `\uFEFF# Windows BOM Draft\r\n${'Line of Markdown prose.\n'.repeat(250)}`;
  const model = setPointer({}, '/draft/content', bomDraft, { maxStringBytes: 262_144 });
  assert.equal(model.draft.content, bomDraft);

  const parsed = parseA2uiMessages([
    {
      version: '1.0',
      createSurface: {
        surfaceId: 's-bom',
        components: [{ id: 'root', component: 'Text', text: '\uFEFF# Heading' }],
        dataModel: { content: bomDraft },
      },
    },
  ], { maxPayloadBytes: 262_144, maxStringBytes: 262_144 });
  assert.equal(parsed.surfacesById['s-bom'].initialDataModel.content, bomDraft);
  assert.equal(parsed.surfacesById['s-bom'].componentsById.root.text, '\uFEFF# Heading');

  const bomAction = createA2uiAction({
    name: 'submit',
    surfaceId: 's-bom',
    sourceComponentId: 'btn',
    context: { content: bomDraft },
  }, { maxPayloadBytes: 262_144, maxStringBytes: 262_144 });
  assert.equal(bomAction.action.context.content, bomDraft);

  // Lone surrogates are still strictly rejected everywhere.
  for (const bad of ['\uD800', '\uDC00', '\uDC00\uD800', 'prefix\uD83D']) {
    assert.throws(
      () => setPointer({}, '/bad', bad, { maxStringBytes: 262_144 }),
      (err) => err instanceof A2uiError && err.code === 'invalid_data_model',
    );
    assert.throws(
      () => parseA2uiSurface({
        version: '1.0',
        surfaceId: 's-bad',
        components: [{ id: 'root', component: 'Text', text: bad }],
      }),
      (err) => err instanceof A2uiError && err.code === 'invalid_component',
    );
  }
});

// Official A2UI 1.0 in Canvas (124).

const OFFICIAL = new URL('../../../scripts/fixtures/124-canvas-official-a2ui/', import.meta.url);

/** @param {string} file */
function readOfficial(file) {
  return JSON.parse(fs.readFileSync(new URL(file, OFFICIAL), 'utf8'));
}

/**
 * Group what a surface shows by its declared components. A component in a list is there once for each entry.
 * @param {ReturnType<typeof parseA2uiSurface>} surface
 * @param {Record<string, any>} [dataModel]
 * @returns {Record<string, any[]>}
 */
function shownBy(surface, dataModel = surface.initialDataModel) {
  /** @type {Record<string, any[]>} */
  const shown = {};
  for (const node of Object.values(expandA2uiSurface(surface, dataModel).componentsById)) {
    (shown[String(node.sourceId ?? node.id)] ??= []).push(node);
  }
  return shown;
}

/**
 * The texts that one declared component shows.
 * @param {ReturnType<typeof parseA2uiSurface>} surface
 * @param {string} id
 * @param {Record<string, any>} [dataModel]
 */
function textsOf(surface, id, dataModel = surface.initialDataModel) {
  return (shownBy(surface, dataModel)[id] ?? []).map((node) => a2uiText(resolveDynamic(node.text, dataModel)));
}

test('124: accepts all 43 official A2UI 1.0 screens and keeps every field except media', () => {
  /** Write an official component with Canvas's own names. @param {Record<string, unknown>} component */
  const inCanvasTerms = (component) => {
    const { displayStyle, ...fields } = JSON.parse(JSON.stringify(component)
      .replace(/"@(path|call|checks)":/g, '"$1":')
      .replace('"tabs":', '"tabItems":'));
    if (fields.component === 'ChoicePicker') {
      const single = fields.variant === 'mutuallyExclusive';
      fields.variant = displayStyle === 'chips' ? 'chips' : single ? 'radio' : 'checkboxes';
      if (displayStyle === 'chips' && single) fields.maxAllowedSelections = 1;
    }
    return fields;
  };

  const screens = Object.entries(readOfficial('screens.json'));
  assert.equal(screens.length, 43);
  const media = new Set();
  /** @type {string[]} */
  const replaced = [];
  for (const [name, messages] of screens) {
    const surface = parseA2uiSurface({ version: '1.0', messages });
    assert.deepEqual(parseA2uiSurface(surface), surface, `${name}: the page reads the same surface again`);
    const [raw] = Object.values(parseA2uiMessages(messages).rawSurfacesById);
    for (const [id, component] of Object.entries(raw.componentsById)) {
      const node = surface.componentsById[id];
      if (!node) {
        replaced.push(id);
      } else if (node.degraded) {
        media.add(node.component);
      } else {
        const expected = inCanvasTerms(component);
        assert.deepEqual(Object.fromEntries(Object.keys(expected).map((key) => [key, node[key]])), expected, `${name}: ${id}`);
      }
    }
  }
  assert.deepEqual([...media].sort(), ['AudioPlayer', 'Image', 'Video']);
  // `incremental-dashboard` replaces its loading placeholders.
  assert.deepEqual(replaced, ['panel_a_loading', 'panel_b_loading']);
});

test('124: official screens show their dates, amounts, and list entries', () => {
  const screens = readOfficial('screens.json');
  /** @type {Record<string, Record<string, string[]>>} */
  const expected = {
    'advanced-form-validator': { welcome_text: ['Hello! Today is Monday, December 15.'] },
    'countdown-timer': { target_date: ['January 15, 2025'] },
    'event-detail': { time_text: ['Fri, Dec 19 • 2:00 PM - 3:30 PM'] },
    'financial-data-grid': {
      asset_price: ['$43,500.25', '$2,250.50', '$95.80'],
      asset_change: ['1.2%', '-0.5%', '5.4%'],
    },
    'flight-status': { date: ['Mon, Dec 15'], departure_time: ['10:15 AM'], arrival_time: ['2:30 PM'] },
    'live-invitation-builder': { invite_date_text: ['Tuesday, July 15, 2025 at 7:00 PM'] },
    'product-card': { reviews: ['(2,847 reviews)'] },
    'software-purchase': { total_value: ['$1,188.00/year'] },
    'step-counter': { goal_text: ['84% of 10,000 goal'] },
    'workout-summary': { date: ['Monday, Dec 15 at 7:30 AM'] },
  };
  for (const [name, texts] of Object.entries(expected)) {
    const surface = parseA2uiSurface({ version: '1.0', messages: screens[name] });
    for (const [id, shown] of Object.entries(texts)) assert.deepEqual(textsOf(surface, id), shown, `${name}: ${id}`);
  }

  // `You sent` shows a date as its input does, without the seconds and the time zone.
  const invitation = parseA2uiSurface({ version: '1.0', messages: screens['live-invitation-builder'] });
  assert.deepEqual(buildA2uiSummary(invitation, invitation.initialDataModel).slice(2), [
    { label: 'Event Date & Time', value: 'Jul 15, 2025 · 19:00' },
    { label: 'Location', value: 'Sunset Terrace' },
  ]);
});

test('124: gives the official results for texts, numbers, dates, @index, checks, and @accessibility', () => {
  const { functions, surfaces } = readOfficial('behavior.json');
  for (const { name, function: call, args, dataModel = {}, expect } of functions) {
    assert.equal(resolveDynamic({ '@call': call, args }, dataModel), expect, name);
  }
  for (const { name, messages, refused, texts = {}, errors = {}, accessibility = {} } of surfaces) {
    const input = { version: '1.0', messages };
    if (refused) {
      assert.throws(() => parseA2uiSurface(input), A2uiError, name);
      continue;
    }
    const surface = parseA2uiSurface(input);
    const { errorsByComponentId } = evaluateA2uiChecks(surface, surface.initialDataModel);
    for (const [id, expected] of Object.entries(texts)) assert.deepEqual(textsOf(surface, id), expected, `${name}: ${id}`);
    for (const [id, expected] of Object.entries(errors)) {
      assert.deepEqual(errorsByComponentId[id] ?? [], expected, `${name}: ${id}`);
    }
    for (const [id, expected] of Object.entries(accessibility)) {
      const attributes = resolveDynamic(surface.componentsById[id].accessibility, surface.initialDataModel);
      assert.deepEqual(attributes, expected, `${name}: ${id}`);
    }
  }
});

test('124: refuses a component that uses an official name and the older name together', () => {
  const required = [{ condition: { '@call': 'required', args: { value: { '@path': '/a' } } } }];
  for (const [official, older, component] of [
    ['@checks', 'checks', { component: 'TextField', value: { '@path': '/a' }, '@checks': required, checks: required }],
    ['@accessibility', 'accessibility', { component: 'Text', text: 'Hi', '@accessibility': { label: 'A' }, accessibility: { label: 'B' } }],
    ['tabs', 'tabItems', { component: 'Tabs', tabs: [{ title: 'A', child: 'a' }], tabItems: [{ title: 'A', child: 'a' }] }],
    ['steps', 'step', { component: 'Slider', max: 4, steps: 4, step: 1, value: { '@path': '/a' } }],
  ]) {
    assert.throws(
      () => parseA2uiSurface({ version: '1.0', surfaceId: 's', components: [{ id: 'root', .../** @type {object} */ (component) }] }),
      (err) => err instanceof A2uiError && err.message === `Component "root": Use either "${official}" or "${older}", not both.`,
    );
  }
});

test('124: refuses a check that calls an unknown function, because nobody could ever answer the form', () => {
  const name = { '@path': '/name' };
  /** @param {object} check @param {Parameters<typeof parseA2uiSurface>[1]} [options] */
  const formWith = (check, options) => parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-check-function',
    components: [{ id: 'root', component: 'TextField', label: 'Name', value: name, '@checks': [check] }],
  }, options);

  const unknown = { '@call': 'minLength', args: { value: name, min: 2 } };
  for (const check of [
    { condition: unknown },
    { call: 'minLength', args: { min: 2 } },
    { condition: { '@call': 'not', args: { value: { '@call': 'or', args: { values: [false, unknown] } } } } },
  ]) {
    assert.throws(
      () => formWith(check),
      (err) => err instanceof A2uiError && err.message === 'Component "root": Unknown function "minLength".',
    );
  }

  // In a mini-app, a check can also call the functions of the mini-app catalog, inside others as well.
  const registry = createMiniAppA2uiRegistry();
  const isMarkdown = { '@call': 'regex', args: { value: { '@call': 'deriveFilename', args: { name } }, pattern: '[.]md$' } };
  const surface = formWith({
    condition: {
      '@call': 'and',
      args: { values: [{ '@call': 'or', args: { values: [false, isMarkdown] } }, { '@call': 'not', args: { value: { '@call': 'not', args: { value: isMarkdown } } } }] },
    },
  }, { registry });
  assert.equal(evaluateA2uiChecks(surface, { name: 'notes.md' }, registry).valid, true);
  assert.equal(evaluateA2uiChecks(surface, { name: 'notes.txt' }, registry).valid, false);
});

test('124: refuses a text that calls an unknown function, because it would leave a gap', () => {
  assert.throws(
    () => parseA2uiSurface({
      version: '1.0',
      surfaceId: 's-text-function',
      components: [{ id: 'root', component: 'Text', text: { '@call': 'formatString', args: { value: 'Hello ${upper(value: /name)}!' } } }],
    }),
    (err) => err instanceof A2uiError && err.message === 'Component "root": Unknown function "upper".',
  );
});

test('124: a check on a button blocks only that button, and a check on a field blocks every answer', () => {
  const required = (/** @type {string} */ path) => ({ '@call': 'required', args: { value: { '@path': path } } });
  const surface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-approval',
    dataModel: { reviewer: '', reason: '' },
    components: [
      { id: 'root', component: 'Column', children: ['reviewer', 'reason', 'approve', 'reject'] },
      {
        id: 'reviewer',
        component: 'TextField',
        label: 'Reviewer',
        value: { '@path': '/reviewer' },
        '@checks': [{ condition: required('/reviewer') }],
      },
      { id: 'reason', component: 'TextField', label: 'Reason', value: { '@path': '/reason' } },
      { id: 'approve', component: 'Button', label: 'Approve', action: { event: { name: 'approve' } } },
      {
        id: 'reject',
        component: 'Button',
        label: 'Reject',
        action: { event: { name: 'reject' } },
        '@checks': [{ condition: required('/reason'), message: 'Give a reason first.' }],
      },
    ],
  });
  /**
   * @param {Record<string, string>} dataModel
   * @param {string} [componentId]
   * @param {string} [note]
   */
  const errorsFor = (dataModel, componentId, note) => validateA2uiSubmission(
    surface, dataModel, note, { componentId, allowNoteOnly: note !== undefined },
  ).errorsByComponentId;

  const noReviewer = { reviewer: ['This field is required.'] };
  const noReason = { reject: ['Give a reason first.'] };
  assert.deepEqual(errorsFor({ reviewer: '', reason: '' }, 'approve'), noReviewer);
  assert.deepEqual(errorsFor({ reviewer: 'Ada', reason: '' }, 'approve'), {});
  assert.deepEqual(errorsFor({ reviewer: 'Ada', reason: '' }, 'reject'), noReason);
  assert.deepEqual(errorsFor({ reviewer: 'Ada', reason: 'Too early' }, 'reject'), {});
  // Without a button, as for Canvas's own `Send response`, every check counts.
  assert.deepEqual(errorsFor({ reviewer: '', reason: '' }), { ...noReviewer, ...noReason });
  // A note can replace the fields, but not what the clicked button asks for.
  assert.deepEqual(errorsFor({ reviewer: '', reason: '' }, 'approve', 'I decide later.'), {});
  assert.deepEqual(errorsFor({ reviewer: '', reason: '' }, 'reject', 'I decide later.'), noReason);
});

test('124: the click on a button is an answer even when every field is empty', () => {
  const surface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-empty',
    components: [
      { id: 'root', component: 'Column', children: ['comment', 'approve'] },
      { id: 'comment', component: 'TextField', label: 'Comment', value: { '@path': '/comment' } },
      { id: 'approve', component: 'Button', label: 'Approve', action: { event: { name: 'approve' } } },
    ],
  });
  assert.equal(validateA2uiSubmission(surface, {}, undefined, { componentId: 'approve' }).ok, true);
  // The message names the button first, because only a click tells the agent what the user decided.
  assert.deepEqual(validateA2uiSubmission(surface, {}).errorsByComponentId, {
    root: ['Click a button in the form, fill in a field, or add a note.'],
  });
});

/** A list with an input, a check, and a button for each entry. */
const TASK_LIST = {
  version: '1.0',
  surfaceId: 's-tasks',
  dataModel: {
    tasks: [{ title: 'Write tests', done: false, days: 1 }, { title: 'Ship it', done: false, days: 2 }],
  },
  components: [
    { id: 'root', component: 'List', children: { path: '/tasks', componentId: 'task' } },
    { id: 'task', component: 'Row', children: ['done', 'days', 'open'] },
    { id: 'done', component: 'CheckBox', label: { '@path': 'title' }, value: { '@path': 'done' } },
    {
      id: 'days',
      component: 'TextField',
      variant: 'number',
      label: 'Days',
      value: { '@path': 'days' },
      '@checks': [{ condition: { '@call': 'numeric', args: { value: { '@path': 'days' }, max: 5 } }, message: 'At most 5 days.' }],
    },
    {
      id: 'open',
      component: 'Button',
      label: 'Open',
      action: { event: { name: 'open_task', context: { title: { '@path': 'title' }, position: { '@call': '@index', args: { offset: 1 } } } } },
    },
  ],
};

test('124: an input in a list belongs to its own entry in checks, answers, summary, and text version', () => {
  const surface = parseA2uiSurface(TASK_LIST);
  const answer = { tasks: [{ title: 'Write tests', done: false, days: 1 }, { title: 'Ship it', done: true, days: 9 }] };

  const [, second] = shownBy(surface, answer).days;
  assert.deepEqual(
    [second.sourceId, second.entryPath, second.position, second.value],
    ['days', '/tasks/1', '2', { path: '/tasks/1/days' }],
  );
  assert.deepEqual(
    Object.keys(expandA2uiSurface(surface, answer).componentsById),
    Object.keys(expandA2uiSurface(surface, surface.initialDataModel).componentsById),
    'the IDs of the copies stay the same while the user edits',
  );
  assert.deepEqual(validateA2uiSubmission(surface, answer).errors, [
    { componentId: second.id, label: 'Days (2)', message: 'At most 5 days.' },
  ]);

  answer.tasks[1].days = 3;
  const accepted = validateA2uiSubmission(surface, answer);
  assert.deepEqual([accepted.ok, accepted.dataModel], [true, answer]);
  assert.deepEqual(buildA2uiSummary(surface, accepted.dataModel), [
    { label: 'Days (1)', value: '1' },
    { label: 'Ship it', value: 'Yes' },
    { label: 'Days (2)', value: '3' },
  ]);
  const text = renderA2uiTextFallback(surface);
  for (const label of ['Write tests', 'Days (1)', 'Ship it', 'Days (2)']) assert.ok(text.includes(label), label);

  // The entry's other data stays protected, and the user can't add entries.
  const [first] = answer.tasks;
  for (const tasks of [[first, { ...answer.tasks[1], title: 'Forged' }], [...answer.tasks, { done: true, days: 1 }]]) {
    assert.equal(validateA2uiSubmission(surface, { tasks }).ok, false);
  }
});

test('124: a list in a list has its own entries, positions, and paths', () => {
  const surface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-orders',
    dataModel: {
      shop: 'Corner shop',
      orders: [
        { customer: 'Ada', items: [{ name: 'Tea' }, { name: 'Milk' }] },
        { customer: 'Bo', items: [{ name: 'Bread' }] },
        { customer: 'Cy' },
      ],
    },
    components: [
      { id: 'root', component: 'Column', children: { path: '/orders', componentId: 'order' } },
      { id: 'order', component: 'Column', children: ['customer', 'items'] },
      { id: 'customer', component: 'Text', text: { '@path': 'customer' } },
      { id: 'items', component: 'List', children: { path: 'items', componentId: 'item' } },
      { id: 'item', component: 'Row', children: ['line', 'remove'] },
      { id: 'line', component: 'Text', text: { '@call': 'formatString', args: { value: '${@index(offset: 1)}. ${name}, ${/shop}' } } },
      { id: 'remove', component: 'Button', child: 'remove_text', action: { event: { name: 'remove' } } },
      { id: 'remove_text', component: 'Text', text: { '@call': 'formatString', args: { value: 'Remove ${name}' } } },
    ],
  });
  const shown = shownBy(surface);
  assert.deepEqual(textsOf(surface, 'customer'), ['Ada', 'Bo', 'Cy']);
  assert.deepEqual(textsOf(surface, 'line'), ['1. Tea, Corner shop', '2. Milk, Corner shop', '1. Bread, Corner shop']);
  assert.deepEqual(shown.item.map(({ position }) => position), ['1.1', '1.2', '2.1']);
  assert.equal(new Set(shown.item.map(({ id }) => id)).size, 3);
  // `You sent` names the clicked button and its entry.
  assert.deepEqual(buildA2uiSummary(surface, surface.initialDataModel, undefined, undefined, { componentId: shown.remove[1].id }), [
    { label: 'Button', value: 'Remove Milk (entry 1.2)' },
  ]);

  // A path that gets too deep below its entry is refused at once, not when the user sends the answer.
  assert.throws(
    () => parseA2uiSurface({
      version: '1.0',
      surfaceId: 's-deep',
      dataModel: { a: [{ b: [{ c: [{}] }] }] },
      components: [
        { id: 'root', component: 'List', children: { path: '/a', componentId: 'b' } },
        { id: 'b', component: 'List', children: { path: 'b', componentId: 'c' } },
        { id: 'c', component: 'List', children: { path: 'c', componentId: 'name' } },
        { id: 'name', component: 'TextField', label: 'Name', value: { '@path': 'x/y/z' } },
      ],
    }),
    (err) => err instanceof A2uiError && err.code === 'invalid_pointer' && err.message.startsWith('Component "name": '),
  );
});

test('124: an empty or missing list shows nothing until the agent fills it', () => {
  const [, ...components] = TASK_LIST.components;
  const list = [{ id: 'root', component: 'Column', children: ['tasks'] }, { ...TASK_LIST.components[0], id: 'tasks' }, ...components];
  let state = parseA2uiMessages([{ version: '1.0', createSurface: { surfaceId: 's-tasks', components: list } }]);
  for (const [value, titles] of /** @type {Array<[unknown, string[]]>} */ ([
    [null, []],
    [[], []],
    [TASK_LIST.dataModel.tasks, ['Write tests', 'Ship it']],
  ])) {
    state = applyA2uiOperations(state, [{ version: '1.0', updateDataModel: { surfaceId: 's-tasks', path: '/tasks', value } }]);
    const surface = state.surfacesById['s-tasks'];
    const shown = shownBy(surface);
    assert.deepEqual(shown.tasks[0].children, (shown.task ?? []).map(({ id }) => id));
    assert.deepEqual((shown.done ?? []).map((node) => resolveDynamic(node.label, surface.initialDataModel)), titles);
  }
});

test('124: refuses a list that shows more than 256 components at once', () => {
  const tasks = Array.from({ length: 50 }, (_, index) => ({ title: `Task ${index}` }));
  /** @param {string[]} children @param {unknown[]} entries */
  const taskList = (children, entries) => ({
    ...TASK_LIST,
    dataModel: { tasks: entries },
    components: TASK_LIST.components.map((component) => (component.id === 'task' ? { ...component, children } : component)),
  });
  const tooMany = (/** @type {unknown} */ err) => err instanceof A2uiError
    && err.code === 'max_components_exceeded' && err.message.includes('more than 256 components');

  const short = ['done', 'days', 'open'];
  assert.equal(shownBy(parseA2uiSurface(taskList(short, tasks))).open.length, 50);
  const long = [...short, ...short];
  assert.throws(() => parseA2uiSurface(taskList(long, tasks)), tooMany);
  // The data can also grow later.
  assert.throws(() => expandA2uiSurface(parseA2uiSurface(taskList(long, [])), { tasks }), tooMany);
});

test('124: text from the data is never read as an expression', () => {
  const surface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-data-text',
    dataModel: { template: '${/secret} {key}', secret: 'LEAK', rows: [{ text: '${/secret}' }] },
    components: [
      { id: 'root', component: 'Column', children: ['whole', 'inserted', 'list'] },
      { id: 'whole', component: 'Text', text: { '@call': 'formatString', args: { value: { '@path': '/template' }, values: { key: 'LEAK' } } } },
      { id: 'inserted', component: 'Text', text: { '@call': 'formatString', args: { value: 'Says: ${/template}' } } },
      { id: 'list', component: 'List', children: { path: '/rows', componentId: 'row' } },
      { id: 'row', component: 'Text', text: { '@call': 'formatString', args: { value: '${text}' } } },
    ],
  });
  assert.deepEqual(textsOf(surface, 'whole'), ['${/secret} {key}']);
  assert.deepEqual(textsOf(surface, 'inserted'), ['Says: ${/secret} {key}']);
  assert.deepEqual(textsOf(surface, 'row'), ['${/secret}']);

  const nested = (/** @type {number} */ depth) => `${'${'.repeat(depth)}/secret${'}'.repeat(depth)}`;
  const formOf = (/** @type {string} */ value) => ({
    version: '1.0',
    surfaceId: 's-nested',
    components: [{ id: 'root', component: 'Text', text: { '@call': 'formatString', args: { value } } }],
  });
  assert.deepEqual(textsOf(parseA2uiSurface(formOf(nested(4))), 'root', { secret: 'shown' }), ['shown']);
  assert.throws(() => parseA2uiSurface(formOf(nested(40))), (err) => err instanceof A2uiError && err.code === 'max_depth_exceeded');
});

test('124: a number from the data counts as text in a text field', () => {
  const surface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-zip',
    dataModel: { zip: 80331 },
    components: [{
      id: 'root',
      component: 'TextField',
      label: 'Zip code',
      value: { '@path': '/zip' },
      '@checks': [
        { condition: { '@call': 'regex', args: { value: { '@path': '/zip' }, pattern: '^[0-9]+$' } } },
        { condition: { '@call': 'length', args: { value: { '@path': '/zip' }, min: 5, max: 5 } } },
      ],
    }],
  });
  assert.equal(validateA2uiSubmission(surface, { zip: 80331 }).ok, true);
});

test('124: without steps, a slider moves in steps of 1 if it counts whole things', () => {
  /** @param {object} slider @param {number} [start] */
  const stepOf = (slider, start) => parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-default-step',
    dataModel: start === undefined ? {} : { amount: start },
    components: [{ id: 'root', component: 'Slider', value: { '@path': '/amount' }, ...slider }],
  }).componentsById.root.step;

  assert.equal(stepOf({ max: 10 }, 3), 1);
  assert.equal(stepOf({ max: 10 }), 1);
  assert.equal(stepOf({ max: 10, value: 3 }), 1);
  assert.equal(stepOf({ max: 10 }, 2.5), 'any');
  assert.equal(stepOf({ max: 10, value: 2.5 }), 'any');
  assert.equal(stepOf({ max: 9.5 }, 3), 'any');
  assert.equal(stepOf({ max: 1 }, 0), 'any');
});

test('124: the start value that the agent sent decides how a slider moves, not the current one', () => {
  const empty = parseA2uiMessages([{
    version: '1.0',
    createSurface: {
      surfaceId: 's-hours',
      components: [
        { id: 'root', component: 'Column', children: ['total', 'tasks'] },
        { id: 'total', component: 'Slider', max: 10, value: { '@path': '/total' } },
        { id: 'tasks', component: 'List', children: { path: '/tasks', componentId: 'hours' } },
        { id: 'hours', component: 'Slider', max: 10, value: { '@path': 'hours' } },
      ],
    },
  }]);
  /** @param {typeof empty} state @param {Record<string, unknown>} [dataModel] */
  const steps = (state, dataModel) => {
    const { total, hours = [] } = shownBy(state.surfacesById['s-hours'], dataModel);
    return [...total, ...hours].map(({ step }) => step);
  };
  assert.deepEqual(steps(empty), [1]);

  // In a mini-app, the agent can fill the data later.
  const filled = applyA2uiOperations(empty, [{
    version: '1.0',
    updateDataModel: { surfaceId: 's-hours', path: '/', value: { total: 4.5, tasks: [{ hours: 2.5 }, { hours: 2 }] } },
  }]);
  assert.deepEqual(steps(filled), ['any', 'any', 1]);
  // The user moves every slider to a whole number.
  assert.deepEqual(steps(filled, { total: 4, tasks: [{ hours: 3 }, { hours: 4 }] }), ['any', 'any', 1]);
});

test('124: a slider moves freely without steps, and in equal parts with them', () => {
  const answer = (/** @type {object} */ step, /** @type {number} */ volume, sent = 0) => validateA2uiSubmission(parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-slider',
    dataModel: { volume: sent },
    components: [{ id: 'root', component: 'Slider', label: 'Volume', max: 1, value: { '@path': '/volume' }, ...step }],
  }), { volume }).ok;
  assert.equal(answer({}, 0.45), true);
  assert.equal(answer({ steps: 4 }, 0.75), true);
  assert.equal(answer({ steps: 4 }, 0.45), false);
  assert.equal(answer({ steps: 4 }, 0.45, 0.45), true, 'the agent sent this value, and the user left it');
});

test('124: chips allow one or several choices, depending on the variant', () => {
  const answer = (/** @type {string} */ variant) => validateA2uiSubmission(parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-chips',
    dataModel: { sizes: [] },
    components: [{
      id: 'root',
      component: 'ChoicePicker',
      variant,
      displayStyle: 'chips',
      value: { '@path': '/sizes' },
      options: [{ label: 'S', value: 's' }, { label: 'M', value: 'm' }],
    }],
  }), { sizes: ['s', 'm'] }).ok;
  assert.equal(answer('multipleSelection'), true);
  assert.equal(answer('mutuallyExclusive'), false);
});

test('124: accepts an empty label and an icon with its own path, and names the control for screen readers', () => {
  const surface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-unlabeled',
    dataModel: { done: true, urgent: true },
    components: [
      { id: 'root', component: 'Row', children: ['send', 'done', 'urgent'] },
      { id: 'send', component: 'Button', child: 'icon', action: { event: { name: 'send' } }, '@accessibility': { label: 'Send to the team' } },
      { id: 'icon', component: 'Icon', name: { svgPath: 'M0 0h24v24H0z' } },
      { id: 'done', component: 'CheckBox', label: '', value: { '@path': '/done' }, '@accessibility': { label: 'Mark as done' } },
      { id: 'urgent', component: 'CheckBox', label: '', value: { '@path': '/urgent' } },
    ],
  });
  assert.equal(surface.componentsById.icon.name, '');
  assert.deepEqual(buildA2uiSummary(surface, { done: true, urgent: true }, undefined, undefined, { componentId: 'send' }), [
    { label: 'Mark as done', value: 'Yes' },
    { label: 'urgent', value: 'Yes' },
    { label: 'Button', value: 'Send to the team' },
  ]);
});

test('124: a component that an update leaves behind is not shown, and can be used again', () => {
  const update = (/** @type {object[]} */ components) => ({ version: '1.0', updateComponents: { surfaceId: 's-loading', components } });
  let state = parseA2uiMessages([
    { version: '1.0', createSurface: { surfaceId: 's-loading' } },
    update([
      { id: 'root', component: 'Column', children: ['loading'] },
      { id: 'loading', component: 'Row', children: ['spinner'] },
      { id: 'spinner', component: 'Text', text: 'Loading' },
    ]),
  ]);
  for (const [children, shown] of [
    [['result'], ['root', 'result']],
    [['result', 'loading'], ['root', 'result', 'loading', 'spinner']],
  ]) {
    state = applyA2uiOperations(state, [update([
      { id: 'root', component: 'Column', children },
      { id: 'result', component: 'Text', text: 'Ready' },
    ])]);
    assert.deepEqual(Object.keys(state.surfacesById['s-loading'].componentsById), shown);
  }
});

test('124: a button in a list sends its declared ID with the context of its entry', () => {
  const surface = parseA2uiSurface({ version: '1.0', messages: readOfficial('screens.json')['scaffold-incremental'] });
  const model = surface.initialDataModel;
  const [, button] = shownBy(surface).rc_button;
  const { action } = createA2uiAction({
    name: 'book_now',
    surfaceId: surface.surfaceId,
    sourceComponentId: button.id,
    context: /** @type {Record<string, unknown>} */ (resolveDynamic(button.action.event.context, model)),
  }, { surface: expandA2uiSurface(surface, model) });
  assert.equal(action.sourceComponentId, 'rc_button');
  assert.deepEqual(action.context, { restaurantName: "Ocean's Bounty" });
});
