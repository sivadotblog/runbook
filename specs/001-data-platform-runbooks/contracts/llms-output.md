# Contract: LLM-Readable Output

All paths are relative to the site base URL (`/runbook/`).

| Path | Content |
|------|---------|
| `llms.txt` | llmstxt.org format: `# <site title>`, `> <tagline>`, then `## <Capability>` sections with `- [Title](<abs url>.md): description`, `## API Reference` (one link per API page `.md` plus `openapi.json`), `## Release Notes`. |
| `llms-full.txt` | Every doc page (runbooks, home, contributing) in sidebar order. Each starts with `<!-- source: <abs url> -->` and holds the source Markdown, then `---`. Ends with an `## API Reference (OpenAPI)` section that embeds `openapi.json` in a `json` code block. |
| `<doc permalink>.md` | Source Markdown of the doc (front matter included). The root doc is `index.md`. |
| `<api page permalink>.md` | Written by `docusaurus-plugin-openapi-docs` (`markdownExport: true`): Markdown of each API info, tag, and operation page. |
| `openapi.json` | The OpenAPI document used for the build. |

Our plugin does not export the generated `.api.mdx` sources (they hold JSX); the OpenAPI plugin's
Markdown export covers them.
