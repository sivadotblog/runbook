// @ts-check
// Docusaurus configuration for the Data Platform Runbooks site.
// Keep this file small: stock classic preset + three plugins (OpenAPI, search, LLM export).

const {themes: prismThemes} = require('prism-react-renderer');

const siteUrl = process.env.SITE_URL || 'https://sivadotblog.github.io';
const baseUrl = process.env.BASE_URL || '/runbook/';
// Path or URL of the OpenAPI document that drives the API reference.
const openapiSpec = process.env.OPENAPI_SPEC || 'openapi/data-platform-ops.json';

const title = 'Data Platform Runbooks';
const tagline =
  'Operational runbooks for the data platform: databases, data integration, and the warehouse.';

/** @type {import('@docusaurus/types').Config} */
const config = {
  title,
  tagline,
  url: siteUrl,
  baseUrl,
  organizationName: 'sivadotblog',
  projectName: 'runbook',
  trailingSlash: false,

  onBrokenLinks: 'throw',
  onBrokenAnchors: 'throw',
  markdown: {
    // .md = CommonMark, .mdx = MDX. Runbooks and release notes are plain Markdown, so text
    // such as "<1.2.3" or "{id}" in them never breaks the build.
    format: 'detect',
    hooks: {onBrokenMarkdownLinks: 'throw'},
  },

  i18n: {defaultLocale: 'en', locales: ['en']},

  presets: [
    [
      'classic',
      /** @type {import('@docusaurus/preset-classic').Options} */
      ({
        docs: {
          routeBasePath: '/',
          sidebarPath: './sidebars.js',
          docItemComponent: '@theme/ApiItem',
          showLastUpdateTime: false,
        },
        blog: {
          path: 'release-notes',
          routeBasePath: 'release-notes',
          blogTitle: 'Release Notes',
          blogDescription: `Release notes for ${title}.`,
          blogSidebarTitle: 'All releases',
          blogSidebarCount: 'ALL',
          showReadingTime: false,
          onInlineAuthors: 'throw',
          onUntruncatedBlogPosts: 'ignore',
          feedOptions: {
            type: 'all',
            title: `${title} - Release Notes`,
            description: `Changes and security fixes in ${title}.`,
            copyright: `Copyright © ${new Date().getFullYear()} Data Platform Team`,
            limit: false,
          },
        },
        theme: {customCss: './src/css/custom.css'},
      }),
    ],
  ],

  plugins: [
    [
      'docusaurus-plugin-openapi-docs',
      {
        id: 'api',
        docsPluginId: 'classic',
        config: {
          ops: {
            specPath: openapiSpec,
            outputDir: 'docs/api',
            downloadUrl: `${baseUrl}openapi.json`,
            hideSendButton: true, // reference only: no live calls from the docs site
            markdownExport: true, // writes <page>.md for every API page
            sidebarOptions: {groupPathsBy: 'tag', categoryLinkSource: 'tag'},
          },
        },
      },
    ],
    [require.resolve('./plugins/llms-export.mjs'), {openapiSpec}],
  ],

  themes: [
    'docusaurus-theme-openapi-docs',
    [
      require.resolve('@easyops-cn/docusaurus-search-local'),
      {
        hashed: true,
        docsRouteBasePath: '/',
        blogDir: 'release-notes',
        blogRouteBasePath: '/release-notes',
        indexBlog: true,
        highlightSearchTermsOnTargetPage: true,
      },
    ],
  ],

  themeConfig:
    /** @type {import('@docusaurus/preset-classic').ThemeConfig} */
    ({
      colorMode: {respectPrefersColorScheme: true},
      navbar: {
        title,
        items: [
          {type: 'docSidebar', sidebarId: 'runbooks', position: 'left', label: 'Runbooks'},
          {type: 'docSidebar', sidebarId: 'api', position: 'left', label: 'API Reference'},
          {to: '/release-notes', label: 'Release Notes', position: 'left'},
          {href: 'https://github.com/sivadotblog/runbook', label: 'GitHub', position: 'right'},
        ],
      },
      footer: {
        style: 'dark',
        links: [
          {
            title: 'Runbooks',
            items: [
              {label: 'Databases', to: '/databases'},
              {label: 'Data Integration', to: '/data-integration'},
              {label: 'Warehouse', to: '/warehouse'},
              {label: 'Write a runbook', to: '/contributing/writing-runbooks'},
            ],
          },
          {
            title: 'For machines',
            items: [
              {label: 'llms.txt', href: `pathname://${baseUrl}llms.txt`},
              {label: 'llms-full.txt', href: `pathname://${baseUrl}llms-full.txt`},
              {label: 'openapi.json', href: `pathname://${baseUrl}openapi.json`},
            ],
          },
          {
            title: 'Feeds',
            items: [
              {label: 'Release notes (RSS)', href: `pathname://${baseUrl}release-notes/rss.xml`},
              {label: 'Release notes (Atom)', href: `pathname://${baseUrl}release-notes/atom.xml`},
            ],
          },
        ],
        copyright: `Copyright © ${new Date().getFullYear()} Data Platform Team.`,
      },
      prism: {
        theme: prismThemes.github,
        darkTheme: prismThemes.dracula,
        additionalLanguages: ['bash', 'sql', 'json', 'yaml'],
      },
    }),
};

module.exports = config;
