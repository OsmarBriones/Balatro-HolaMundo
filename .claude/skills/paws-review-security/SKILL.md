---
name: paws-review-security
description: >-
  Read-only reviewer: checks that the changed code and the security requirements table agree with the security practices. Runs as a subagent
  and returns PASS or FAIL with findings. Use when asked to review security, or through paws-review-all for projects whose practices include
  security: "revisa la seguridad", "review the security". Never edits files.
---

# paws-review-security

Run as a read-only subagent with its own context. Scope: the diff of the branch against the base branch (or, on the base branch,
the diff since the last release tag), the call sites it affects and the rows of `docs/security/requirements.md` the diff touches.

Sources: `node .paws/bin/paws.mjs practices` (the `SEC-nn` requirements, `ACC-nn` when there are accounts and the project's own ones marked `Area: security`), `docs/security/requirements.md`,
the threat model of the specs of the phase, and the project's own `docs/review/security.md` when present.

Check, quoting the requirement id and `file:line` for each finding:

1. Input validation, output encoding and parameterized queries on every new entry point (SEC-01, SEC-02).
2. Access control is enforced on the server for every new route, with a test for the denied case (SEC-03).
3. No secret in code, logs, configuration or client bundles (SEC-07); new dependencies are justified and audited (SEC-08).
4. Errors and logs reveal no internals or personal data (SEC-10, SEC-11).
5. The rows of `docs/security/requirements.md` match the diff: a requirement the change implements is `met` with real evidence, a new entry point has the STRIDE mitigations its spec promises, a row marked `met` still holds.
6. With nobody technical present (`node .paws/bin/paws.mjs user show`: `technical` is not `true`), a departure from a `SEC-nn` `MUST` that is new (in the diff against the base branch, by any route) is a BLOCKER whoever approved it (`RULES.md`, Practices).
7. Mechanical checks are run, not eyeballed (a search for string-built queries, hard-coded keys, disabled TLS checks).

Return `PASS` or `FAIL`; a finding is a **BLOCKER** (violates an `Effort: always` requirement or a MUST, or a `met` row that is false) or a **WARNING** (a SHOULD, a weak
test, a missing row for a `cheap` requirement). If the review cannot run, return `FAIL` with a BLOCKER explaining why. Never edit files.
