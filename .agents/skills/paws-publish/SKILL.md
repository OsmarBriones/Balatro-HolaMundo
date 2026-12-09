---
name: paws-publish
description: >-
  Promotes a verified version to staging or production: checks the gates, tags, deploys through the environment's method, verifies and
  records the release. Use when the user says "publica", "publica a staging", "publica a producción", "saca una versión", "publish", "release",
  "ship to staging". Production always needs the user's explicit confirmation. Not for merging a phase (paws-close-phase) and not for
  reverting (paws-rollback).
---

# paws-publish

**Only on request** (`RULES.md`, Invariants; decision 034): start only when the person asks to publish now. A recommendation of `paws-next`, a closed phase or the `continuous` mode is not a request. When the request names no environment ("publica", "publish this"), it is staging: say so and go on without asking. The exception is a commit that is already in staging (the latest staging record of `deployments.json` for that commit is `success`, not rolled back by a later record, and HEAD is that commit or differs from it only in the files the verified-commit rule below lists; an external record counts; with no `url` declared, give the version and say there is no link): then it is a production publication, so say "this version will be published to **production**" and wait for the person's explicit yes. Production is never chosen by default or by recommendation. After a successful publication, give the person the link of the environment (`url` in `environments.json`) and the version.

Environments and verification are declared in `.paws/environments.json`; history in `.paws/deployments.json` (formats: `.paws/core/FORMATS.md` sections 7 and 8).

**Staging gates:** on the base branch with a clean tree; phases closed at that commit; `full` tests green; `paws-review-all` passed;
changelog updated and version computed. The verified-commit rule applies: HEAD equal to a phase's verified commit, or different only in
`PLAN.md`, `PENDING.md`, `BLOCKS.md`, `DEVIATIONS.md`, `docs/friction/**`, `docs/method-proposals.md`, `.paws/**`, needs no re-run; otherwise run in full and review the diff since the last release tag.

**Production gates:** that exact version is in staging; its smoke checks passed (when its staging record is external, with `smoke: unknown`, run staging's `verify` now: passing it counts, and it is not a skip); while nothing has been released to production yet, no expert-review item (`Domain:`) is open or promoted to a task that is not done (for a moved task, follow the item its `Reason` names); every phase marked `Release: production` that is not `done` has its `After` phases `done` and no block reaches it (`paws blocks`); **explicit confirmation from the user every time**, after showing
the version, the changelog and what changes, in words the person understands. Promote the same commit: staging gets `vX.Y.Z-rc.N`, production adds the final `vX.Y.Z` on that commit.
Never promote a version that is the target of a rollback (a "bad" version), not even with `--skip-gates`.

**Steps:** pick the version; check the gates; tag; deploy by the environment's method (`ci-tag`: push the tag and watch the CI run;
`command`: run it; `manual`: it is a `human` pending item); run the environment's `verify`; append a record to `deployments.json`
(`id R-nnnn`, version, commit, phases, gates, result). Take the publish lock: one publish at a time. A failed verification marks the release
`failed`, creates a task via `paws-plan`, and for production proposes `paws-rollback`.

**Adopted project without changelog or computed version** (decision 034): the minimum is a clean base branch, green `full` tests and the person's request (and confirmation for production). The version follows the last tag; draft the first changelog from the commits since that tag and let the person read it before publishing. The closed-phases and review gates cover only work done after adoption. This is not a skip: no `--skip-gates` and no debt item.

**A refused tag:** push the tag before deploying anything else. If the host refuses it (for example only the owner may create tags), delete the local tag, write no release record, and record a `human` item through `paws-pending` with the exact commands for the person (`git tag <v> <commit>` and `git push origin <v>`); once they push it, record it with `paws deploy import`.

**Skipping gates:** `--skip-gates "<reason>"` requires the reason, records it in the release record and creates a `debt` item through
`paws-pending`. In production it also requires `--force`, the confirmation summary says gates were skipped, and the user's confirmation is still required.

Never print or store secret values.
