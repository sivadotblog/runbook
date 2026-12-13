# Data Model: Data Platform Runbooks Site

## Runbook (`docs/<capability>/<service>.md`)

| Field | Type | Rule |
|-------|------|------|
| `title` | string | required, non-empty |
| `description` | string | required, one sentence |
| `service` | string | required, kebab-case, equals file name without `.md` |
| `capability` | enum | `databases` \| `data-integration` \| `warehouse`; equals parent dir |
| `tier` | enum | `tier-1` \| `tier-2` \| `tier-3` |
| `owner` | string | required (team name) |
| `tags` | string[] | required, inline array, at least 1 |
| `last_reviewed` | date | required, `YYYY-MM-DD`; warning if older than 180 days |

Body: H2 sections in this order (other H2 sections may appear between them):
`Overview`, `Dependencies`, `Dashboards & Logs`, `Alerts`, `Troubleshooting`, `Escalation`.

## Alert (H3 under `## Alerts`)

| Field | Form | Rule |
|-------|------|------|
| name | H3 heading text | alert name as in the alerting system |
| severity | `**Severity**: S1..S4` line | required |
| meaning | `**Meaning**:` line | required |
| first actions | `**First actions**:` line followed by a list | required |

If there are no alerts, the section body contains `No alerts defined.`

## Capability

Directory `docs/<capability>/` with `_category_.json` (label, position, generated index).

## API Operation

Comes from the OpenAPI document (`paths.<path>.<method>`): `operationId`, `summary`, `tags`,
`parameters`, `requestBody`, `responses`. Every operation MUST have an `operationId` and a tag.

## Release Note (`release-notes/YYYY-MM-DD-vX.Y.Z.md`)

Front matter: `title` ("vX.Y.Z"), `slug` (`vX.Y.Z`), `date`, `tags: [release]`,
`authors: [platform-team]`. Body: summary, `<!-- truncate -->`, `## Changes`,
`## Dependency updates`, `## Security fixes`.

## Security Fix Record (`security/fixes.json`)

Schema: [contracts/security-fixes.schema.json](./contracts/security-fixes.schema.json).

| Field | Type | Notes |
|-------|------|-------|
| `id` | string | GHSA ID (or advisory URL id) |
| `cve` | string \| null | CVE ID when known |
| `severity` | enum | low, moderate, high, critical |
| `package` | string | npm package name |
| `title` | string | advisory title |
| `url` | string | advisory URL |
| `from` | string[] | installed versions before |
| `to` | string[] | installed versions after |
| `method` | enum | `audit-fix` \| `override` \| `dependabot` |
| `fixed_on` | date | `YYYY-MM-DD` |
| `release` | string \| null | release version; `null` until released |

State: `release: null` (unreleased) to `release: "vX.Y.Z"` (set by the release script).
