import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  deref,
  exampleFor,
  inline,
  kebab,
  operations,
  renderApiDocs,
  renderOperation,
  schemaRows,
  sidebarCategory,
  summarize,
  typeLabel,
  validateManifest,
} from './openapi-md.mjs';

const spec = {
  openapi: '3.0.3',
  info: {title: 'Test API', version: '1.2.3', description: 'Line one.\n\nUse `<id>` here.'},
  servers: [{url: 'https://api.example.com/v1'}],
  security: [{bearer: []}],
  tags: [{name: 'B'}, {name: 'A'}],
  components: {
    parameters: {
      Id: {name: 'itemId', in: 'path', required: true, schema: {type: 'string'}, example: 'item 1'},
      Reason: {name: 'X-Reason', in: 'header', required: true, schema: {type: 'string', minLength: 5}},
    },
    schemas: {
      State: {type: 'string', enum: ['on', 'off']},
      Item: {
        type: 'object',
        required: ['id'],
        properties: {
          id: {type: 'string', example: 'a1', description: 'ID with a | pipe and <tag>.'},
          state: {$ref: '#/components/schemas/State'},
          parent: {$ref: '#/components/schemas/Item'},
          runs: {type: 'array', items: {type: 'object', properties: {at: {type: 'string', format: 'date-time'}}}},
        },
      },
    },
    responses: {NotFound: {description: 'Not found.'}},
  },
  paths: {
    '/items/{itemId}': {
      parameters: [{$ref: '#/components/parameters/Id'}],
      get: {
        tags: ['A'],
        operationId: 'getItem',
        summary: 'Get an item',
        responses: {
          200: {description: 'OK', content: {'application/json': {schema: {$ref: '#/components/schemas/Item'}}}},
          404: {$ref: '#/components/responses/NotFound'},
        },
      },
      post: {
        tags: ['B'],
        operationId: 'updateItem',
        summary: 'Update an item',
        parameters: [{$ref: '#/components/parameters/Reason'}],
        requestBody: {
          required: true,
          content: {'application/json': {schema: {type: 'object', properties: {force: {type: 'boolean', default: true}}}}},
        },
        responses: {204: {description: 'Done.'}},
      },
    },
  },
};

test('kebab turns operationIds into page names', () => {
  assert.equal(kebab('pausePipeline'), 'pause-pipeline');
  assert.equal(kebab('getReplicationStatus'), 'get-replication-status');
  assert.equal(kebab('get-/items/{id}'), 'get-items-id');
});

test('inline escapes HTML, braces and pipes, but not inside code spans', () => {
  assert.equal(inline('a <b> {c} | `<d> {e}`'), 'a &lt;b&gt; \\{c\\} \\| `<d> {e}`');
  assert.equal(inline('one\ntwo'), 'one two');
});

test('deref follows local refs and rejects others', () => {
  assert.equal(deref(spec, {$ref: '#/components/schemas/State'}).enum[0], 'on');
  assert.throws(() => deref(spec, {$ref: 'other.json#/x'}), /Only local/);
  assert.throws(() => deref(spec, {$ref: '#/components/schemas/Missing'}), /Unresolved/);
});

test('typeLabel names refs, arrays, and inlines enum refs', () => {
  assert.equal(typeLabel(spec, {$ref: '#/components/schemas/Item'}), 'Item');
  assert.equal(typeLabel(spec, {$ref: '#/components/schemas/State'}), 'string');
  assert.equal(typeLabel(spec, {type: 'array', items: {$ref: '#/components/schemas/Item'}}), 'array of Item');
  assert.equal(typeLabel(spec, {type: 'string', format: 'date', nullable: true}), 'string (date), nullable');
});

test('schemaRows flattens nested fields and stops at recursive refs', () => {
  const rows = schemaRows(spec, {$ref: '#/components/schemas/Item'});
  assert.deepEqual(
    rows.map((r) => r.name),
    ['id', 'state', 'parent', 'runs', 'runs[].at'],
  );
  assert.equal(rows[0].required, true);
  assert.match(rows[1].description, /One of: `on`, `off`/);
});

test('exampleFor uses example, then default, then enum, then type', () => {
  assert.deepEqual(exampleFor(spec, {$ref: '#/components/schemas/Item'}), {
    id: 'a1',
    state: 'on',
    parent: null,
    runs: [{at: '2026-01-31T03:00:00Z'}],
  });
});

test('operations keep path-level parameters and reject duplicate page names', () => {
  const ops = operations(spec);
  assert.deepEqual(ops.map((o) => o.slug), ['get-item', 'update-item']);
  assert.equal(ops[1].op.parameters.length, 2);
  const dup = structuredClone(spec);
  dup.paths['/items/{itemId}'].post.operationId = 'getItem';
  assert.throws(() => operations(dup), /get-item/);
});

test('renderOperation writes parameters, body, responses and a curl example', () => {
  const page = renderOperation(spec, operations(spec)[1], 'test');
  assert.match(page, /^---\ntitle: "Update an item"\n/);
  assert.match(page, /`POST \/items\/\{itemId\}`/);
  assert.match(page, /\| `X-Reason` \| header \| string \| yes \| Minimum length: 5\. \|/);
  assert.match(page, /## Request body\n\nRequired\. Content type: `application\/json`\./);
  assert.match(page, /### 204\n\nDone\./);
  assert.match(page, /curl -X POST 'https:\/\/api\.example\.com\/v1\/items\/item%201'/);
  assert.match(page, /-d '\{"force":true\}'/);
  assert.match(page, /-H "Authorization: Bearer \$TOKEN"/);
  assert.match(page, /\[OpenAPI document\]\(pathname:\/\/\/openapi\/test\.json\)/);
  assert.doesNotMatch(page, /<tag>/);
});

test('summarize keeps the first sentence', () => {
  assert.equal(summarize('Get a job. Poll it until done.\n\nMore.'), 'Get a job.');
  assert.equal(summarize('Use v1.2 of `x`'), 'Use v1.2 of `x`');
});

test('a named response schema gets its field table once per page', () => {
  const page = renderOperation(spec, {...operations(spec)[0], op: {...operations(spec)[0].op, responses: {
    404: {description: 'A', content: {'application/json': {schema: {$ref: '#/components/schemas/Item'}}}},
    409: {description: 'B', content: {'application/json': {schema: {$ref: '#/components/schemas/Item'}}}},
  }}}, 'test');
  assert.equal(page.match(/\| `id` \|/g).length, 1);
  assert.match(page, /Schema: `Item` \(fields above\)\./);
});

test('sidebarCategory nests tags under the API and follows the tag order', () => {
  const category = sidebarCategory(spec, operations(spec), 'test');
  assert.equal(category.label, 'Test API');
  assert.deepEqual(category.link, {type: 'doc', id: 'api/test/index'});
  assert.deepEqual(category.items.map((i) => i.label), ['B', 'A']);
  assert.deepEqual(category.items[0].items[0], {type: 'doc', id: 'api/test/update-item', label: 'Update an item', className: 'api-method post'});
});

test('validateManifest accepts unique URL-safe ids and rejects the rest', () => {
  assert.doesNotThrow(() => validateManifest([{id: 'ops', spec: 'a.json'}, {id: 'lineage-v2', spec: 'https://x/openapi.json'}]));
  assert.throws(() => validateManifest([]), /non-empty/);
  assert.throws(() => validateManifest([{id: 'Ops', spec: 'a.json'}]), /lower-case/);
  assert.throws(() => validateManifest([{id: 'index', spec: 'a.json'}]), /not "index"/);
  assert.throws(() => validateManifest([{id: 'a', spec: 'a.json'}, {id: 'a', spec: 'b.json'}]), /used twice/);
  assert.throws(() => validateManifest([{id: 'a'}]), /needs "spec"/);
});

test('renderApiDocs writes a catalog, a folder per API, the sidebar, and the manifest', () => {
  const text = JSON.stringify(spec);
  const files = renderApiDocs([
    {id: 'one', spec, specText: text},
    {id: 'two', spec: {...spec, info: {title: 'Second API', version: '2.0.0'}}, specText: text},
  ]);
  assert.deepEqual(Object.keys(files).sort(), [
    '_specs/one.json', '_specs/two.json', 'apis.json', 'index.md',
    'one/get-item.md', 'one/index.md', 'one/update-item.md',
    'sidebar.json',
    'two/get-item.md', 'two/index.md', 'two/update-item.md',
  ]);
  assert.match(files['index.md'], /slug: "\/api"/);
  assert.match(files['index.md'], /\| \[Second API\]\(\.\/two\/index\.md\) \| `2\.0\.0` \| 2 \|/);
  assert.match(files['two/index.md'], /slug: "\/api\/two"/);
  assert.equal(files['_specs/one.json'], text);
  assert.deepEqual(JSON.parse(files['sidebar.json']).map((i) => i.label), ['All APIs', 'Test API', 'Second API']);
  assert.deepEqual(JSON.parse(files['apis.json'])[1], {id: 'two', title: 'Second API', version: '2.0.0', operations: ['get-item', 'update-item']});
  assert.throws(() => renderApiDocs([{id: 'old', spec: {swagger: '2.0', paths: {}}, specText: ''}]), /API "old": only OpenAPI 3/);
});

test('the APIs in openapi/apis.json render', () => {
  const list = validateManifest(JSON.parse(fs.readFileSync(new URL('../../openapi/apis.json', import.meta.url))));
  const apis = list.map(({id, spec: file}) => {
    const specText = fs.readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
    return {id, spec: JSON.parse(specText), specText};
  });
  const files = renderApiDocs(apis);
  assert.match(files['ops/index.md'], /\[Pause a pipeline\]\(\.\/pause-pipeline\.md\)/);
  assert.match(files['ops/pause-pipeline.md'], /\| `cancel_running` \| boolean \| no \| Also cancel runs in progress\. Default: `false`\. \|/);
  assert.match(files['lineage/get-downstream.md'], /\| `depth` \| query \| integer \| no \|/);
});
