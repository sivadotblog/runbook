# security/

| File | Written by | Purpose |
|------|------------|---------|
| `fixes.json` | `npm run security:fix`, `npm run release` | One record per fixed advisory. `"release": null` until a release note includes it. Schema: `specs/001-data-platform-runbooks/contracts/security-fixes.schema.json`. |
| `audit-allowlist.json` | People, by pull request | High or critical advisories accepted for a limited time. Each entry needs `id`, `package`, `reason`, `expires` (YYYY-MM-DD). Expired entries fail CI. |

See `docs/contributing/security.md` for the full process.
