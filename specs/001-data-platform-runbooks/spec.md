# Feature Specification: Data Platform Runbooks Site

**Feature Branch**: `001-data-platform-runbooks`

**Created**: 2026-12-12

**Status**: Draft

**Input**: User description: "Docusaurus website that hosts data platform engineering runbooks, modelled on runbooks.gitlab.com (service-oriented runbooks with alerts, troubleshooting, escalation). Example runbooks cover data platform capabilities: database platforms (PostgreSQL, Oracle), data integration (Kafka, Fivetran, Airflow), and warehouse platforms (Snowflake, dbt). Requirements: 1) Release notes via the Docusaurus blog so they appear in an RSS feed. 2) Vulnerability management with Dependabot: automatic CVE scanning, upgrade to the latest non-vulnerable package version with maximum effort (direct upgrade, then overrides), and automatic summarization of vulnerability fixes into release notes. 3) LLM-readable runbooks: the build produces .md files (raw markdown per page plus llms.txt and llms-full.txt). 4) Keep everything as simple as possible. 5) API docs from an openapi.json spec of an API endpoint appear in the runbooks as a reference. Private GitHub repo with GitHub Pages deploy."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - On-call engineer resolves an alert with a runbook (Priority: P1)

An on-call data platform engineer receives an alert (for example "PostgreSQL replication lag
high"). They open the runbook site, find the service by capability (Databases, Data
Integration, Warehouse) or by search, and go to the alert entry. The entry tells them what the
alert means, how severe it is, what to check first, how to fix common causes, and whom to
escalate to.

**Why this priority**: This is the reason the site exists. Without browsable, consistent
runbooks, no other feature has value.

**Independent Test**: Open the site, go from the home page to the PostgreSQL runbook in two
clicks or fewer, and find the "replication lag" alert with severity, first actions, and an
escalation contact.

**Acceptance Scenarios**:

1. **Given** the site is published, **When** an engineer opens the home page, **Then** they see
   the capability groups (Databases, Data Integration, Warehouse) and each lists its services.
2. **Given** an engineer is on a service runbook, **When** they read it, **Then** it shows
   Overview, Dependencies, Dashboards & Logs, Alerts, Troubleshooting, and Escalation in that
   order.
3. **Given** an engineer searches for an alert name, **When** results show, **Then** the matching
   runbook is in the results.
4. **Given** a contributor adds a runbook that misses a required section or field, **When** the
   checks run, **Then** the checks fail and name the file and the missing item.

---

### User Story 2 - Engineer looks up the platform API during an incident (Priority: P2)

The data platform exposes an operations API (for example, to pause a pipeline, trigger a
backfill, or check job status). Runbooks link to the exact API operation. The engineer reads the
endpoint, parameters, and example responses in the same site.

**Why this priority**: Runbook steps often call the platform API. Reference docs in the same
place cut context switching during an incident.

**Independent Test**: Open the API Reference section, find the "pause pipeline" operation, and
see its method, path, parameters, and response schema. Follow a link from a runbook to it.

**Acceptance Scenarios**:

1. **Given** an API description file exists, **When** the site is built, **Then** each API
   operation has its own reference page grouped by tag.
2. **Given** the API description changes, **When** the site is rebuilt, **Then** the reference
   pages show the change with no manual edits.
3. **Given** a runbook links to an API operation, **When** the engineer selects the link, **Then**
   the reference page for that operation opens.

---

### User Story 3 - LLM agent reads runbooks as plain text (Priority: P2)

An AI assistant or automation script needs the runbooks as text. It fetches one index file that
lists all runbooks with links, or one file with all content, or the raw Markdown of one page.

**Why this priority**: Teams use AI assistants during incidents. Plain text access with no HTML
scraping makes answers accurate.

**Independent Test**: Fetch `/llms.txt` from the published site, follow a link from it, and
receive raw Markdown of a runbook.

**Acceptance Scenarios**:

1. **Given** the site is built, **When** a client fetches `/llms.txt`, **Then** it receives a
   Markdown index with the site summary and a link to every runbook and API page.
2. **Given** the site is built, **When** a client fetches `/llms-full.txt`, **Then** it receives
   the full text of all runbooks in one file.
3. **Given** a runbook page exists at a URL, **When** a client fetches the same path with `.md`,
   **Then** it receives the Markdown source of that page with no site navigation.

---

### User Story 4 - Reader follows release notes in a feed (Priority: P3)

A platform engineer or stakeholder subscribes to the release notes feed in a feed reader. Each
release appears as an entry with what changed, including security fixes.

**Why this priority**: Change visibility builds trust in the runbooks, but the site works
without it.

**Independent Test**: Subscribe to the release notes feed URL and see the latest release entry.

**Acceptance Scenarios**:

1. **Given** a release note is published, **When** a reader opens the feed, **Then** the release
   is an entry with title, date, and summary.
2. **Given** the site is open, **When** a reader goes to "Release Notes", **Then** they see the
   releases newest first.

---

### User Story 5 - Maintainer keeps dependencies free of known vulnerabilities (Priority: P3)

The site depends on third-party packages. Vulnerabilities are found automatically. Fixes are
proposed automatically, at the newest version that is not vulnerable. When a fix is applied, it
is recorded, and the next release note lists the fixed vulnerabilities with no manual writing.

**Why this priority**: Required for safe operation, but runbook value comes first.

**Independent Test**: Run the vulnerability check on the repository. If a vulnerable package
exists, the fix step upgrades it, records the fix, and the release note generator produces a
"Security fixes" section that names the advisory, package, and versions.

**Acceptance Scenarios**:

1. **Given** the repository is hosted, **When** a new advisory affects a dependency, **Then** an
   automated update proposal opens for that dependency.
2. **Given** a vulnerable dependency, **When** the automated fix step runs, **Then** it first
   tries a normal upgrade to the newest version, and if the vulnerable version stays, it pins the
   transitive package to the newest non-vulnerable version.
3. **Given** fixes are recorded since the last release, **When** a maintainer creates a release
   note, **Then** the note contains a generated "Security fixes" section with each advisory ID,
   severity, package, old version, and new version.
4. **Given** a change that adds a high or critical vulnerability, **When** checks run, **Then**
   the checks fail.

---

### Edge Cases

- The API description file is missing or invalid: the build fails with a clear message, and no
  half-built site is published.
- A vulnerability has no fixed version: the fix step reports it as "no fix available" and
  records it as open, not as fixed.
- No security fixes since the last release: the release note states "No security fixes in this
  release".
- A runbook has no alerts yet: the Alerts section states "No alerts defined" so the structure
  check still passes.
- Two runbooks share a title: both are listed; URLs come from file paths, so they do not collide.
- The site is hosted under a sub-path (not the domain root): all links, feed URLs, and LLM index
  links still resolve.

## Requirements *(mandatory)*

### Functional Requirements

**Runbooks**

- **FR-001**: The site MUST group runbooks by capability: Databases, Data Integration,
  Warehouse.
- **FR-002**: The site MUST include example runbooks for PostgreSQL, Oracle, Kafka, Fivetran,
  Airflow, Snowflake, and dbt.
- **FR-003**: Every service runbook MUST contain, in order: Overview, Dependencies,
  Dashboards & Logs, Alerts, Troubleshooting, Escalation.
- **FR-004**: Every runbook MUST declare metadata: title, description, service, capability,
  tier, owner, tags, last reviewed date.
- **FR-005**: An automated check MUST fail when a runbook misses a required section or
  metadata field, and MUST name the file and the item.
- **FR-006**: The site MUST include a contributor guide and a runbook template.
- **FR-007**: The site MUST provide full-text search over runbooks without an external service.

**API reference**

- **FR-008**: The site MUST generate API reference pages from one or more API description files
  in the OpenAPI format, with a page that lists all APIs.
- **FR-009**: Each API description source MUST be configurable as a local file or a URL.
- **FR-010**: Runbooks MUST be able to link to individual API operations.

**LLM-readable output**

- **FR-011**: The published site MUST include `/llms.txt` with a summary and links to all
  runbooks and to a Markdown rendering of the full API reference.
- **FR-012**: The published site MUST include `/llms-full.txt` with the full Markdown text of all
  runbooks.
- **FR-013**: Each runbook MUST be available as raw Markdown at its page path plus `.md`.

**Release notes**

- **FR-014**: The site MUST have a "Release Notes" section, newest first.
- **FR-015**: Release notes MUST be published as RSS and Atom feeds.
- **FR-016**: Each release note MUST include a "Security fixes" section, generated from recorded
  fixes.

**Vulnerability management**

- **FR-017**: The repository MUST scan dependencies and CI actions for known vulnerabilities on
  a schedule and open update proposals automatically.
- **FR-018**: An automated fix step MUST try, in order: upgrade to the newest version, then pin
  the transitive package to the newest non-vulnerable version. It MUST repeat until no fixable
  vulnerability remains or a retry limit is reached.
- **FR-019**: Each applied fix MUST be recorded with advisory ID, severity, package, old version,
  new version, and date.
- **FR-020**: Checks MUST fail on high or critical vulnerabilities in production dependencies.

**Publishing**

- **FR-021**: The site MUST be published as static files from the main branch automatically
  after checks pass.
- **FR-022**: The repository MUST be private.

### Key Entities

- **Runbook**: A page for one service. Metadata (title, service, capability, tier, owner, tags,
  last reviewed) and the six required sections.
- **Alert**: An entry inside a runbook. Name, severity, meaning, first actions.
- **Capability**: A group of services (Databases, Data Integration, Warehouse).
- **API Operation**: One endpoint from the API description. Method, path, parameters, responses.
- **Release Note**: A dated post. Version, changes, security fixes.
- **Security Fix Record**: Advisory ID, severity, package, old version, new version, date fixed,
  release it shipped in.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An engineer reaches any service runbook from the home page in 2 clicks or fewer.
- **SC-002**: 100% of runbooks pass the structure check.
- **SC-003**: Every API operation in the description file has a reference page (count of pages
  equals count of operations).
- **SC-004**: The LLM index links to 100% of runbook pages, and every link returns Markdown.
- **SC-005**: A new release note appears in the feed within one publish cycle.
- **SC-006**: Zero high or critical known vulnerabilities in production dependencies at each
  release.
- **SC-007**: The release note security section needs zero manual writing.
- **SC-008**: A new contributor adds a runbook by copying the template and passes all checks on
  the first try in under 15 minutes.

## Assumptions

- The runbook content is example content for a generic data platform. Owners, dashboards, and
  contacts are placeholders that the team replaces.
- The operations API does not exist yet. A sample API description file ("Data Platform
  Operations API") stands in. The same mechanism accepts the real URL later.
- Readers are internal engineers. The repository is private. Hosting of the published site
  depends on the hosting plan of the account (private repository pages may need a paid plan).
- Security fix records are kept as a data file in the repository, and the release note
  generator reads it.
- "Maximum effort" upgrade means repeated attempts with a retry limit of 5, not unbounded loops.
- Automatic merging of dependency updates is out of scope; a maintainer reviews each proposal.
- One language (English). No versioned docs.
