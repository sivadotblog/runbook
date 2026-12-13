---
title: Write a runbook
description: How to add or change a runbook so that it passes the checks and helps the on-call engineer.
sidebar_position: 1
---

# Write a runbook

Every runbook follows one structure, so an engineer can scan any runbook fast during an incident,
and tools and LLMs can parse it. The structure is modelled on
[runbooks.gitlab.com](https://runbooks.gitlab.com).

## Add a runbook

1. Copy `templates/runbook.md` to `docs/<capability>/<service>.md`.
   The capability folders are `databases`, `data-integration`, and `warehouse`.
2. Replace every `<...>` value. The front matter fields are:

   | Field | Rule |
   |-------|------|
   | `title` | Service name as people say it. |
   | `description` | One sentence. It shows on the capability page and in `llms.txt`. |
   | `service` | Kebab-case. Must equal the file name without `.md`. |
   | `capability` | `databases`, `data-integration`, or `warehouse`. Must equal the folder. |
   | `tier` | `tier-1`, `tier-2`, or `tier-3`. |
   | `owner` | The owning team. |
   | `tags` | Inline list, for example `[kafka, streaming]`. At least one. |
   | `last_reviewed` | `YYYY-MM-DD`. A warning shows after 180 days. |

3. Keep the six sections in this order: **Overview**, **Dependencies**, **Dashboards & Logs**,
   **Alerts**, **Troubleshooting**, **Escalation**. You can add more `##` sections between them.
4. Add one `###` heading for each alert, with the exact alert name. Each alert needs
   `**Severity**:`, `**Meaning**:`, and `**First actions**:`. If the service has no alerts,
   write `No alerts defined.` in the Alerts section.
5. Add the service to the catalog table on the [home page](../index.md).
6. Run the checks:

   ```bash
   npm run validate
   npm run build
   ```

## Write for 3 a.m.

- Put the most likely cause first.
- Write each step as one command or one check, in a numbered list.
- Give the exact command or query. Use `<placeholders>` for values that change.
- Before a step that loses data or affects users, write the risk and who must approve.
- Link to API operations in the [API Reference](../api/data-platform-operations-api.info.mdx)
  instead of copying request details.
- Write a time limit for escalation ("if not fixed in 30 minutes, escalate").

## Review

Every change goes through a pull request. CI runs `npm run validate`, `npm test`, the
vulnerability audit, and the build. Update `last_reviewed` when you check a runbook, even if
nothing changed.
