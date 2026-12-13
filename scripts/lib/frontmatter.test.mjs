import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseFrontMatter} from './frontmatter.mjs';

test('parses scalars, quoted strings, inline arrays, and comments', () => {
  const {data, body, errors} = parseFrontMatter(
    [
      '---',
      '# comment line',
      'title: PostgreSQL',
      'description: "Has: a colon"',
      "owner: 'DB Team'",
      'tags: [database, "postgresql"]  ',
      'tier: tier-1   # trailing comment',
      '---',
      '## Overview',
    ].join('\n'),
  );
  assert.deepEqual(errors, []);
  assert.equal(data.title, 'PostgreSQL');
  assert.equal(data.description, 'Has: a colon');
  assert.equal(data.owner, 'DB Team');
  assert.deepEqual(data.tags, ['database', 'postgresql']);
  assert.equal(data.tier, 'tier-1');
  assert.equal(body, '## Overview');
});

test('reports an unquoted value with ": " (invalid YAML)', () => {
  const {errors} = parseFrontMatter('---\ndescription: The warehouse: raw data\n---\n');
  assert.match(errors[0], /must be quoted/);
});

test('reports a line that is not key: value', () => {
  const {errors} = parseFrontMatter('---\njust text\n---\n');
  assert.match(errors[0], /not "key: value"/);
});

test('no front matter', () => {
  const result = parseFrontMatter('# Title\n');
  assert.equal(result.hasFrontMatter, false);
  assert.deepEqual(result.data, {});
});
