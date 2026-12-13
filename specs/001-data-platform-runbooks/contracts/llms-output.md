# Contract: LLM-Readable Output

All paths are relative to the site base URL (`/runbook/`).

| Path | Content |
|------|---------|
| `llms.txt` | llmstxt.org format: `# <site title>`, `> <tagline>`, then `## <Capability>` sections with `- [Title](<abs url>.md): description`, `## API Reference` (one link per API page `.md` plus `openapi.json`), `## Release Notes`. |
| `llms-full.txt` | Every doc page (runbooks, home, contributing) in sidebar order. Each starts with `<!-- source: <abs url> -->` and holds the source Markdown, then `---`. Ends with an `## API Reference (OpenAPI)` section that embeds `openapi.json` in a `json` code block. |
| `<doc permalink>.md` | Source Markdown of the doc (front matter included). The root doc is `index.md`. |
| `<api page permalink>.md` | Source Markdown of each API page (`api.md` overview, `api/<operation>.md`), as made by `scripts/gen-api-docs.mjs`. |
| `openapi/<id>.json` | The OpenAPI document of each API in `openapi/apis.json`, as read by `npm run gen-api`. |

API pages are plain Markdown, so our plugin exports them like the runbooks. `llms-full.txt`
includes them after the runbooks.
