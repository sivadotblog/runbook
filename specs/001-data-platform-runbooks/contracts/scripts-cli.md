# Contract: npm Scripts

| Command | Behavior | Exit |
|---------|----------|------|
| `npm run gen-api` | Read `openapi/apis.json` (`[{"id", "spec"}]`, spec = file path or URL), write `docs/api/`. | 1 on a bad manifest or a document that cannot be read or is not OpenAPI 3.x |
| `npm start` | Generate API docs, start dev server. | – |
| `npm run build` | Generate API docs, build site, export LLM files. | non-zero on broken links or missing spec |
| `npm run validate` | Check runbooks against [runbook-format.md](./runbook-format.md). | 1 on errors |
| `npm test` | `node --test` on `scripts/**/*.test.mjs`. | 1 on failure |
| `npm run check-build` | Check `build/` has `llms.txt`, `llms-full.txt`, `release-notes/rss.xml`, one `.md` per runbook; for each API in `docs/api/apis.json`: `openapi/<id>.json`, the overview and operation pages and their `.md`. | 1 on missing |
| `npm run security:fix [-- --dry-run] [-- --max-attempts=N]` | Upgrade-then-override loop (default 5 attempts); appends to `security/fixes.json`; prints summary. | 0 when no high/critical remains, 2 when unfixable high/critical remain |
| `npm run release -- vX.Y.Z [--dry-run]` | Writes `release-notes/<date>-vX.Y.Z.md`, marks fixes released. `--dry-run` prints to stdout. | 1 on bad version or existing release |

Environment:

- `SITE_URL`, `BASE_URL`: override `url` and `baseUrl` (defaults `https://sivadotblog.github.io`, `/runbook/`).
- `GH_TOKEN` / `DEPENDABOT_ALERTS_TOKEN`: optional, lets `release` read fixed Dependabot alerts.
