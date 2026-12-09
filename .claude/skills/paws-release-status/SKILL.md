---
name: paws-release-status
description: >-
  Read-only: shows the version deployed in each environment, the bad versions and the done phases not yet released. Use when the user
  asks "qué versión hay en producción", "qué falta por publicar", "estado de releases", "what is deployed", "release status".
---

# paws-release-status

Read `.paws/deployments.json` and `PLAN.md`; when `verify` allows, query the real environment (for example a version endpoint) and
report any difference from the file. Write nothing.
A version running in an environment that the file does not have is a release made outside `paws-publish`: never treat it as an error. Propose recording it with `node .paws/bin/paws.mjs deploy import --env <env> --version <v>` (decision 034), and say that its gates are unknown.
In a project that deploys by tag, also run `git fetch --tags` and `node .paws/bin/paws.mjs deploy unrecorded`: a version tag with no record is a release made outside PAWS; show it the same way and, with the person's yes, record it with the command it prints.

Report:

1. The version in `local` (if known), staging and production, with the date and the record id.
2. **Bad versions:** any version that is the `rollbackOf` target of a record.
3. **Unreleased phases:** `done` phases whose `Closed` commit is not contained in the last staging release, and those not contained in the last production release.
4. Anything in flight: a record with `result: failed`, or a staging version that has not been promoted.

`paws-next` uses this to fill the "Waiting on you" list.
