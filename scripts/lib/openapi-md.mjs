// OpenAPI 3.x -> Markdown pages for the API reference (no dependencies).
//
// One page per operation (docs/api/<kebab-operationId>.md), one overview page (docs/api/index.md),
// and a sidebar grouped by tag (docs/api/sidebar.json). The pages are plain CommonMark, so the
// same file is the site page and the LLM-readable .md copy.

import fs from 'node:fs/promises';
import path from 'node:path';

export const METHODS = ['get', 'put', 'post', 'delete', 'patch', 'options', 'head', 'trace'];

/** pausePipeline -> pause-pipeline */
export const kebab = (s) =>
  s
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();

/** Read an OpenAPI document from a file path (relative to rootDir) or an http(s) URL. */
export async function readSpecText(specPath, rootDir) {
  if (/^https?:\/\//.test(specPath)) {
    const res = await fetch(specPath);
    if (!res.ok) throw new Error(`Cannot fetch OpenAPI document ${specPath}: HTTP ${res.status}`);
    return res.text();
  }
  return fs.readFile(path.resolve(rootDir, specPath), 'utf8');
}

/** Escape text for a Markdown table cell or inline text: code spans are kept as they are. */
export function inline(text) {
  return String(text ?? '')
    .replace(/\s*\n\s*/g, ' ')
    .split(/(`[^`]*`)/)
    .map((part, i) =>
      i % 2
        ? part.replace(/\|/g, '\\|')
        : part
            .replace(/\|/g, '\\|')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/[{}]/g, (c) => `\\${c}`),
    )
    .join('');
}

/** Escape a multi-line description: like inline(), but keeps the paragraphs. */
const block = (text) =>
  String(text ?? '')
    .split(/\n{2,}/)
    .map(inline)
    .join('\n\n');

const refName = (ref) => ref.split('/').pop();

/** Follow a local $ref ("#/components/..."). Returns the target object. */
export function deref(spec, obj) {
  let current = obj;
  const seen = new Set();
  while (current?.$ref) {
    if (seen.has(current.$ref)) throw new Error(`Circular $ref: ${current.$ref}`);
    seen.add(current.$ref);
    if (!current.$ref.startsWith('#/')) throw new Error(`Only local $ref is supported: ${current.$ref}`);
    current = current.$ref
      .slice(2)
      .split('/')
      .map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'))
      .reduce((node, key) => node?.[key], spec);
    if (current === undefined) throw new Error(`Unresolved $ref: ${[...seen].pop()}`);
  }
  return current;
}

/** Short type label: `string (date-time)`, `Pipeline`, `array of Pipeline`, `string, one of: a, b`. */
export function typeLabel(spec, schema) {
  if (!schema) return '';
  if (schema.$ref) {
    const target = deref(spec, schema);
    if (target.enum || !['object', 'array'].includes(target.type ?? 'object')) {
      return typeLabel(spec, target);
    }
    return refName(schema.$ref);
  }
  if (schema.type === 'array') return `array of ${typeLabel(spec, schema.items) || 'any'}`;
  for (const key of ['oneOf', 'anyOf']) {
    if (schema[key]) return schema[key].map((s) => typeLabel(spec, s)).join(' or ');
  }
  if (schema.allOf) return schema.allOf.map((s) => typeLabel(spec, s)).join(' and ');
  let label = schema.type ?? 'object';
  if (schema.format) label += ` (${schema.format})`;
  if (schema.nullable) label += ', nullable';
  return label;
}

/** Facts about a schema for the description column: enum, default, limits, example. */
function facts(spec, schema) {
  const s = schema?.$ref ? deref(spec, schema) : (schema ?? {});
  const out = [];
  if (s.enum) out.push(`One of: ${s.enum.map((v) => `\`${v}\``).join(', ')}.`);
  if (s.default !== undefined) out.push(`Default: \`${JSON.stringify(s.default)}\`.`);
  if (s.minimum !== undefined) out.push(`Minimum: ${s.minimum}.`);
  if (s.maximum !== undefined) out.push(`Maximum: ${s.maximum}.`);
  if (s.minLength !== undefined) out.push(`Minimum length: ${s.minLength}.`);
  if (s.maxLength !== undefined) out.push(`Maximum length: ${s.maxLength}.`);
  return out;
}

/** Merge allOf parts into one object schema (properties and required). */
function objectView(spec, schema) {
  const s = deref(spec, schema);
  if (!s.allOf) return s;
  const merged = {type: 'object', properties: {}, required: []};
  for (const part of s.allOf.map((p) => objectView(spec, p))) {
    Object.assign(merged.properties, part.properties ?? {});
    merged.required.push(...(part.required ?? []));
  }
  return merged;
}

/**
 * Flatten a schema into table rows: [{name, type, required, description}].
 * Nested objects use dotted names (`last_run.state`), array items use `[]` (`items[].id`).
 */
export function schemaRows(spec, schema, prefix = '', depth = 0, refs = new Set()) {
  if (!schema || depth > 5) return [];
  if (schema.$ref) {
    if (refs.has(schema.$ref)) return []; // recursive schema: stop
    refs = new Set(refs).add(schema.$ref);
  }
  const s = objectView(spec, schema);
  if (s.type === 'array') return schemaRows(spec, s.items, `${prefix}[]`, depth + 1, refs);
  const rows = [];
  const required = new Set(s.required ?? []);
  for (const [name, prop] of Object.entries(s.properties ?? {})) {
    const full = prefix ? `${prefix}.${name}` : name;
    const target = prop.$ref ? deref(spec, prop) : prop;
    rows.push({
      name: full,
      type: typeLabel(spec, prop),
      required: required.has(name),
      description: [target.description ?? prop.description, ...facts(spec, prop)].filter(Boolean).join(' '),
    });
    const inner = target.type === 'array' ? target.items : prop;
    const innerTarget = inner && (inner.$ref ? deref(spec, inner) : inner);
    if (innerTarget && (innerTarget.properties || innerTarget.allOf)) {
      rows.push(...schemaRows(spec, inner, target.type === 'array' ? `${full}[]` : full, depth + 1, refs));
    }
  }
  return rows;
}

/** Example value for a schema: example, then default, then enum, then a value by type. */
export function exampleFor(spec, schema, depth = 0, refs = new Set()) {
  if (!schema || depth > 6) return null;
  if (schema.$ref) {
    if (refs.has(schema.$ref)) return null;
    refs = new Set(refs).add(schema.$ref);
  }
  const s = objectView(spec, schema);
  if (s.example !== undefined) return s.example;
  if (s.default !== undefined) return s.default;
  if (s.enum) return s.enum[0];
  if (s.oneOf || s.anyOf) return exampleFor(spec, (s.oneOf ?? s.anyOf)[0], depth + 1, refs);
  switch (s.type) {
    case 'array':
      return [exampleFor(spec, s.items, depth + 1, refs)].filter((v) => v !== null);
    case 'integer':
    case 'number':
      return s.minimum ?? 0;
    case 'boolean':
      return false;
    case 'string':
      return {date: '2026-01-31', 'date-time': '2026-01-31T03:00:00Z', uuid: '00000000-0000-0000-0000-000000000000'}[s.format] ?? 'string';
    default: {
      const obj = {};
      for (const [name, prop] of Object.entries(s.properties ?? {})) {
        obj[name] = exampleFor(spec, prop, depth + 1, refs);
      }
      return obj;
    }
  }
}

/** Every operation in document order: [{method, path, op, id, slug, tag}]. */
export function operations(spec) {
  const list = [];
  const slugs = new Set();
  for (const [p, item] of Object.entries(spec.paths ?? {})) {
    for (const method of METHODS) {
      const op = item[method];
      if (!op) continue;
      const id = op.operationId ?? `${method}-${p}`;
      const slug = kebab(id);
      if (slugs.has(slug)) throw new Error(`Two operations have the page name "${slug}": set unique operationIds`);
      slugs.add(slug);
      const parameters = [...(item.parameters ?? []), ...(op.parameters ?? [])];
      list.push({method, path: p, op: {...op, parameters}, id, slug, tag: op.tags?.[0] ?? 'Other'});
    }
  }
  return list;
}

const table = (header, rows) =>
  rows.length
    ? [`| ${header.join(' | ')} |`, `|${header.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`), '']
    : [];

const frontMatter = (fields) => [
  '---',
  ...Object.entries(fields).map(([k, v]) => `${k}: ${JSON.stringify(v)}`),
  '---',
  '',
];

/** First sentence of the first paragraph, for the page description (search and llms.txt). */
export const summarize = (text) => String(text ?? '').split(/\n/)[0].split(/(?<=\.)\s/)[0].trim();

const json = (value) => ['```json', JSON.stringify(value, null, 2), '```', ''];

function curlExample(spec, {method, path: p, op}) {
  const server = spec.servers?.[0]?.url ?? 'https://api.example.com';
  const params = op.parameters.map((x) => deref(spec, x));
  const value = (x) => x.example ?? exampleFor(spec, x.schema) ?? x.name;
  let url = server + p.replace(/\{([^}]+)\}/g, (m, name) => {
    const param = params.find((x) => x.in === 'path' && x.name === name);
    return param ? encodeURIComponent(value(param)) : m;
  });
  const query = params.filter((x) => x.in === 'query' && x.required);
  if (query.length) url += `?${query.map((x) => `${x.name}=${encodeURIComponent(value(x))}`).join('&')}`;
  const lines = [`curl -X ${method.toUpperCase()} '${url}'`];
  if (spec.security?.length || op.security?.length) lines.push(`-H "Authorization: Bearer $TOKEN"`);
  for (const h of params.filter((x) => x.in === 'header' && x.required)) lines.push(`-H '${h.name}: ${value(h)}'`);
  const body = op.requestBody && deref(spec, op.requestBody).content?.['application/json'];
  if (body) {
    lines.push(`-H 'Content-Type: application/json'`);
    lines.push(`-d '${JSON.stringify(body.example ?? exampleFor(spec, body.schema))}'`);
  }
  return ['```bash', lines.join(' \\\n  '), '```', ''];
}

/** Markdown page for one operation. */
export function renderOperation(spec, entry) {
  const {method, path: p, op} = entry;
  const title = op.summary ?? `${method.toUpperCase()} ${p}`;
  const out = frontMatter({
    title,
    description: summarize(op.description ?? title),
    sidebar_label: title,
  });
  out.push(`\`${method.toUpperCase()} ${p}\``, '');
  if (op.deprecated) out.push('**Deprecated.**', '');
  if (op.description) out.push(block(op.description), '');

  const params = op.parameters.map((x) => deref(spec, x));
  if (params.length) {
    out.push('## Parameters', '');
    out.push(
      ...table(
        ['Name', 'In', 'Type', 'Required', 'Description'],
        params.map((x) => [
          `\`${x.name}\``,
          x.in,
          inline(typeLabel(spec, x.schema)),
          x.required ? 'yes' : 'no',
          inline(
            [x.description, ...facts(spec, x.schema), x.example !== undefined ? `Example: \`${x.example}\`.` : '']
              .filter(Boolean)
              .join(' '),
          ),
        ]),
      ),
    );
  }

  if (op.requestBody) {
    const body = deref(spec, op.requestBody);
    const [mediaType, media] = Object.entries(body.content ?? {})[0] ?? [];
    out.push('## Request body', '');
    out.push(`${body.required ? 'Required' : 'Optional'}. Content type: \`${mediaType}\`.`, '');
    if (body.description) out.push(block(body.description), '');
    const rows = schemaRows(spec, media?.schema);
    out.push(...table(['Field', 'Type', 'Required', 'Description'], rows.map(fieldRow)));
    if (media?.schema) out.push('Example:', '', ...json(media.example ?? exampleFor(spec, media.schema)));
  }

  out.push('## Responses', '');
  const shown = new Set(); // a named schema gets its field table once per page
  for (const [status, ref] of Object.entries(op.responses ?? {})) {
    const res = deref(spec, ref);
    const media = res.content?.['application/json'];
    out.push(`### ${status}`, '', block(res.description ?? ''), '');
    if (media?.schema) {
      const label = typeLabel(spec, media.schema);
      const ref = media.schema.$ref;
      if (ref) out.push(`Schema: \`${label}\`${shown.has(ref) ? ' (fields above)' : ''}.`, '');
      if (!shown.has(ref)) {
        out.push(...table(['Field', 'Type', 'Required', 'Description'], schemaRows(spec, media.schema).map(fieldRow)));
      }
      if (ref) shown.add(ref);
      if (/^2/.test(status)) out.push('Example:', '', ...json(media.example ?? exampleFor(spec, media.schema)));
    }
  }

  out.push('## Example request', '', ...curlExample(spec, entry));
  out.push(
    `Source: the \`${entry.id}\` operation in the [OpenAPI document](pathname:///openapi.json).`,
    '',
  );
  return out.join('\n');
}

const fieldRow = (r) => [`\`${r.name}\``, inline(r.type), r.required ? 'yes' : 'no', inline(r.description)];

/** Overview page: API description, servers, authentication, and all operations by tag. */
export function renderIndex(spec, ops) {
  const info = spec.info ?? {};
  const out = frontMatter({
    title: info.title ?? 'API Reference',
    description: summarize(info.description ?? 'API reference.'),
    sidebar_label: 'Overview',
    slug: '/api',
  });
  out.push(`Version \`${info.version ?? '-'}\`. OpenAPI \`${spec.openapi}\`.`, '');
  if (info.description) out.push(block(info.description), '');
  out.push('Download the [OpenAPI document](pathname:///openapi.json).', '');

  if (spec.servers?.length) {
    out.push('## Servers', '', ...table(['URL', 'Description'], spec.servers.map((s) => [`\`${s.url}\``, inline(s.description ?? '')])));
  }
  const schemes = Object.entries(spec.components?.securitySchemes ?? {});
  if (schemes.length) {
    out.push('## Authentication', '');
    out.push(
      ...table(
        ['Name', 'Type', 'Description'],
        schemes.map(([name, s]) => [
          `\`${name}\``,
          inline([s.type, s.scheme, s.bearerFormat].filter(Boolean).join(', ')),
          inline(s.description ?? ''),
        ]),
      ),
    );
  }
  out.push('## Operations', '');
  for (const tag of tagOrder(spec, ops)) {
    const description = spec.tags?.find((t) => t.name === tag)?.description;
    out.push(`### ${tag}`, '');
    if (description) out.push(inline(description), '');
    out.push(
      ...table(
        ['Operation', 'Method', 'Path'],
        ops
          .filter((o) => o.tag === tag)
          .map((o) => [`[${inline(o.op.summary ?? o.id)}](./${o.slug}.md)`, o.method.toUpperCase(), `\`${o.path}\``]),
      ),
    );
  }
  return out.join('\n');
}

/** Tags in the order of the document's `tags` list, then any other tag in operation order. */
export function tagOrder(spec, ops) {
  const order = (spec.tags ?? []).map((t) => t.name).filter((name) => ops.some((o) => o.tag === name));
  for (const o of ops) if (!order.includes(o.tag)) order.push(o.tag);
  return order;
}

/** Docusaurus sidebar items: the overview, then one category per tag. */
export function buildSidebar(spec, ops) {
  return [
    {type: 'doc', id: 'api/index', label: 'Overview'},
    ...tagOrder(spec, ops).map((tag) => ({
      type: 'category',
      label: tag,
      collapsed: false,
      items: ops
        .filter((o) => o.tag === tag)
        .map((o) => ({type: 'doc', id: `api/${o.slug}`, label: o.op.summary ?? o.id, className: `api-method ${o.method}`})),
    })),
  ];
}

/** All files to write, as {relative path: content}. */
export function renderApiDocs(spec) {
  if (!/^3\./.test(String(spec.openapi))) {
    throw new Error(`Only OpenAPI 3.x is supported (found openapi: ${JSON.stringify(spec.openapi)})`);
  }
  const ops = operations(spec);
  const files = {'index.md': renderIndex(spec, ops)};
  for (const entry of ops) files[`${entry.slug}.md`] = renderOperation(spec, entry);
  files['sidebar.json'] = `${JSON.stringify(buildSidebar(spec, ops), null, 2)}\n`;
  return files;
}
