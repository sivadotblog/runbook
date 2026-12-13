---
title: Release process
description: How to publish a release note that shows in the RSS feed, with generated security fixes.
sidebar_position: 3
---

# Release process

Release notes are posts in `release-notes/`. They show on the
[Release Notes](/release-notes) page and in the
[RSS](pathname:///release-notes/rss.xml) and [Atom](pathname:///release-notes/atom.xml) feeds.

## Make a release

1. Open **Actions** > **Release** > **Run workflow**.
2. Type the version, for example `v1.1.0`, and start the workflow.

The workflow:

1. Generates `release-notes/<date>-<version>.md` with `npm run release`.
2. Builds the site to check it.
3. Commits the note, tags the version, and creates a GitHub release with the same text.
4. Starts CI, which deploys the site.

## What the release note contains

All sections are generated from the history since the last `v*` tag:

| Section | Source |
|---------|--------|
| Changes | Commit subjects, without merge, release, and bot commits. Use clear commit subjects. |
| Dependency updates | Dependabot commits ("Bump x from a to b"). |
| Security fixes | `security/fixes.json` records with `"release": null`, and Dependabot alerts fixed since the last tag. |

If there are no security fixes, the note says "No security fixes in this release."

## Preview locally

```bash
npm run release -- v1.1.0 --dry-run
```

To read Dependabot alerts locally, sign in with `gh auth login`. In the workflow, set the
repository secret `DEPENDABOT_ALERTS_TOKEN` to a fine-grained token with
**Dependabot alerts: read**. Without it, only `security/fixes.json` is used.

## Write a note by hand

For a release without the workflow, add `release-notes/YYYY-MM-DD-vX.Y.Z.md` with the front
matter `title`, `slug`, `date`, `tags: [release]`, and `authors: [platform-team]`. Keep the
`## Security fixes` section.
