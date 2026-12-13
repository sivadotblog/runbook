// Docusaurus plugin: LLM-readable output (no dependencies).
//
// After the build it writes, relative to the site base URL:
//   <page>.md       raw Markdown of every doc (runbooks and API pages) and release note
//   llms.txt        index in the llmstxt.org format
//   llms-full.txt   all docs and release notes in one file, plus the OpenAPI documents
//   openapi/<id>.json  the OpenAPI document of each API (from docs/api/_specs/, see gen-api)
//
// API pages are Markdown made by scripts/gen-api-docs.mjs, so they are exported like any doc.
// See specs/001-data-platform-runbooks/contracts/llms-output.md.

import fs from 'node:fs/promises';
import path from 'node:path';

const DOCS_PLUGIN = 'docusaurus-plugin-content-docs';
const BLOG_PLUGIN = 'docusaurus-plugin-content-blog';

/** Path of a built page's .md file, relative to outDir. `/runbook/` -> `index.md`. */
export function mdPathFor(permalink, baseUrl) {
  let rel = permalink.startsWith(baseUrl) ? permalink.slice(baseUrl.length) : permalink;
  rel = rel.replace(/^\/+/, '');
  if (rel === '' || rel.endsWith('/')) rel += 'index';
  return `${rel}.md`;
}

/** Absolute URL of a page's .md file. */
export function mdUrlFor(permalink, siteConfig) {
  return `${siteConfig.url}${siteConfig.baseUrl}${mdPathFor(permalink, siteConfig.baseUrl)}`;
}

/** Walk a sidebar and return [{label, docIds}] for top-level groups, in order. */
export function sidebarGroups(sidebar, fallbackLabel) {
  const groups = [];
  const loose = {label: fallbackLabel, docIds: []};
  const collect = (items, into) => {
    for (const item of items) {
      if (item.type === 'doc' || item.type === 'ref') into.push(item.id);
      if (item.type === 'category') {
        if (item.link?.type === 'doc') into.push(item.link.id);
        collect(item.items, into);
      }
    }
  };
  for (const item of sidebar ?? []) {
    if (item.type === 'category') {
      const group = {label: item.label, docIds: []};
      collect([item], group.docIds);
      groups.push(group);
    } else {
      collect([item], loose.docIds);
    }
  }
  if (loose.docIds.length) groups.unshift(loose);
  return groups;
}

/**
 * Make links in exported Markdown work outside the site:
 * - relative links to .md/.mdx sources -> absolute URL of the target's .md export
 * - pathname:///x links -> absolute URL under the site base URL
 */
export function rewriteLinks(markdown, sourceFile, sourceToPermalink, siteConfig) {
  const root = `${siteConfig.url}${siteConfig.baseUrl}`;
  return markdown.replace(/\]\(([^)\s]+)\)/g, (match, target) => {
    if (target.startsWith('pathname:///')) {
      return `](${root}${target.slice('pathname:///'.length)})`;
    }
    if (/^[a-z]+:/i.test(target) || target.startsWith('#') || target.startsWith('/')) {
      return match;
    }
    const [file, hash] = target.split('#');
    if (!/\.mdx?$/.test(file)) return match;
    const resolved = path.resolve(path.dirname(sourceFile), file);
    const permalink = sourceToPermalink.get(resolved);
    if (!permalink) return match;
    return `](${mdUrlFor(permalink, siteConfig)}${hash ? `#${hash}` : ''})`;
  });
}

/** @param {import('@docusaurus/types').LoadContext} context */
export default function llmsExport(context) {
  const {siteDir, siteConfig} = context;
  let docs = [];
  let sidebars = {};
  let posts = [];

  return {
    name: 'llms-export',

    async allContentLoaded({allContent}) {
      const version = allContent[DOCS_PLUGIN]?.default?.loadedVersions?.[0];
      docs = version?.docs ?? [];
      sidebars = version?.sidebars ?? {};
      posts = allContent[BLOG_PLUGIN]?.default?.blogPosts ?? [];
    },

    async postBuild({outDir}) {
      const toFile = (source) => path.join(siteDir, source.replace(/^@site\//, ''));
      const byId = new Map(docs.map((doc) => [doc.id, doc]));
      const sourceToPermalink = new Map(
        [...docs, ...posts.map((p) => p.metadata)].map((d) => [toFile(d.source), d.permalink]),
      );

      // 1. Raw .md for docs and release notes.
      const exported = [];
      const pages = [
        ...docs.filter((doc) => !doc.unlisted),
        ...posts.map((p) => p.metadata),
      ];
      for (const page of pages) {
        const file = toFile(page.source);
        const raw = await fs.readFile(file, 'utf8');
        const markdown = rewriteLinks(raw, file, sourceToPermalink, siteConfig);
        const target = path.join(outDir, mdPathFor(page.permalink, siteConfig.baseUrl));
        await fs.mkdir(path.dirname(target), {recursive: true});
        await fs.writeFile(target, markdown);
        exported.push({page, markdown});
      }
      const markdownByPermalink = new Map(exported.map((e) => [e.page.permalink, e.markdown]));

      // 2. OpenAPI documents, as copied by `npm run gen-api`.
      const apiDir = path.join(siteDir, 'docs', 'api');
      const apis = JSON.parse(await fs.readFile(path.join(apiDir, 'apis.json'), 'utf8'));
      await fs.mkdir(path.join(outDir, 'openapi'), {recursive: true});
      for (const api of apis) {
        api.text = await fs.readFile(path.join(apiDir, '_specs', `${api.id}.json`), 'utf8');
        await fs.writeFile(path.join(outDir, 'openapi', `${api.id}.json`), api.text);
      }

      // 3. llms.txt
      const root = `${siteConfig.url}${siteConfig.baseUrl}`;
      const line = (doc) =>
        `- [${doc.title}](${mdUrlFor(doc.permalink, siteConfig)})${doc.description ? `: ${doc.description}` : ''}`;
      const out = [
        `# ${siteConfig.title}`,
        '',
        `> ${siteConfig.tagline}`,
        '',
        'Every page is available as Markdown: add `.md` to the page URL.',
        `All content in one file: ${root}llms-full.txt`,
        '',
      ];
      const runbookGroups = sidebarGroups(sidebars.runbooks, 'Start here');
      for (const group of runbookGroups) {
        const groupDocs = group.docIds.map((id) => byId.get(id)).filter(Boolean);
        if (!groupDocs.length) continue;
        out.push(`## ${group.label}`, '', ...groupDocs.map(line), '');
      }
      const apiGroups = sidebarGroups(sidebars.api, 'API Reference');
      for (const group of apiGroups) {
        const api = apis.find((a) => group.docIds.includes(`api/${a.id}/index`));
        out.push(api ? `## API: ${group.label}` : `## ${group.label}`, '');
        if (api) out.push(`- [OpenAPI document](${root}openapi/${api.id}.json): machine-readable description of ${api.title}`);
        for (const doc of group.docIds.map((id) => byId.get(id)).filter(Boolean)) out.push(line(doc));
        out.push('');
      }
      out.push('## Release Notes', '', `- [RSS feed](${root}release-notes/rss.xml)`);
      for (const post of posts) out.push(line(post.metadata));
      out.push('');
      await fs.writeFile(path.join(outDir, 'llms.txt'), out.join('\n'));

      // 4. llms-full.txt: docs in sidebar order, then release notes, then the OpenAPI document.
      const ordered = [];
      const seen = new Set();
      for (const group of runbookGroups) {
        for (const id of group.docIds) {
          const doc = byId.get(id);
          if (doc && markdownByPermalink.has(doc.permalink) && !seen.has(doc.permalink)) {
            ordered.push(doc.permalink);
            seen.add(doc.permalink);
          }
        }
      }
      for (const {page} of exported) {
        if (!seen.has(page.permalink)) ordered.push(page.permalink);
      }
      const full = [`# ${siteConfig.title}`, '', `> ${siteConfig.tagline}`, ''];
      for (const permalink of ordered) {
        full.push(`<!-- source: ${root}${mdPathFor(permalink, siteConfig.baseUrl)} -->`, '');
        full.push(markdownByPermalink.get(permalink).trim(), '', '---', '');
      }
      for (const api of apis) {
        full.push(`## OpenAPI document: ${api.title}`, '', `<!-- source: ${root}openapi/${api.id}.json -->`, '');
        full.push('```json', api.text.trim(), '```', '');
      }
      await fs.writeFile(path.join(outDir, 'llms-full.txt'), full.join('\n'));

      console.log(
        `[llms-export] wrote llms.txt, llms-full.txt, ${apis.length} OpenAPI documents, ${exported.length} .md pages`,
      );
    },
  };
}
