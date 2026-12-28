// @ts-check
// Protects the official sources at the end of the two skills: a later feature will use them to keep
// packs up to date. An update changes revisions, dates, purposes, and rows, so nothing here pins them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packRoot = fileURLToPath(new URL('./', import.meta.url));
const skills = ['dude-pack-agent-ui-a2ui', 'dude-pack-agent-ui-ag-ui'];
const tableHead = `
| Source | What it is for | Revision | Checked (UTC) |
| --- | --- | --- | --- |
`;
const userLinks = [
  'https://github.com/a2ui-project/a2ui',
  'https://github.com/a2ui-project/a2ui/tree/main/docs/site',
  'https://github.com/ag-ui-protocol/ag-ui',
  'https://github.com/ag-ui-protocol/ag-ui/tree/main/docs',
  'https://github.com/CopilotKit/CopilotKit',
  'https://docs.copilotkit.ai',
  'https://docs.ag-ui.com/introduction',
];

/** @param {string} skill */
function sourceRows(skill) {
  const text = fs.readFileSync(path.join(packRoot, 'skills', skill, 'SKILL.md'), 'utf8');
  const [, table = ''] = text.split(tableHead);
  return table.split('\n').filter((line) => line.includes('|')).map((row) => {
    const [, source, purpose, revision, date] = row.split('|')
      .map((cell) => cell.replaceAll('`', '').trim());
    return { row, source, purpose, revision, date };
  });
}

test('the source tables keep the seven links that the user sent', () => {
  const sources = skills.flatMap(sourceRows).map(({ source }) => source);
  // Whole addresses, because the first link is also the start of the second.
  const missing = userLinks.filter((link) => !sources.includes(link));

  assert.deepEqual(missing, [], 'links missing from the source tables');
});

for (const skill of skills) {
  test(`every source in ${skill} has an address, a purpose, a full revision, and a date`, () => {
    const rows = sourceRows(skill);

    assert.notEqual(rows.length, 0, `${skill}: the source table is missing or empty`);
    for (const { row, source, purpose, revision, date } of rows) {
      assert.match(source, /^https:\/\/\S+$/, `${skill}: no full address in ${row}`);
      assert.ok(purpose, `${skill}: no purpose in ${row}`);
      assert.match(revision, /^[0-9a-f]{40}$/, `${skill}: no full revision in ${row}`);
      // Only a real date comes back unchanged: 2026-13-40 gives null, and 2026-02-30 gives 2026-03-02.
      assert.ok(new Date(date).toJSON()?.startsWith(`${date}T`), `${skill}: no real date in ${row}`);
    }
  });

  test(`${skill} is short enough for agents to see all its sources`, () => {
    const { size } = fs.statSync(path.join(packRoot, 'skills', skill, 'SKILL.md'));

    assert.ok(size < 20_000, `${skill} has ${size} bytes, but agents see only about the first 20,000. `
      + 'The sources at the end would disappear for them, so shorten something else in the skill.');
  });
}
