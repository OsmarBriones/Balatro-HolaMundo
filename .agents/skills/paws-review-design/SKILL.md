---
name: paws-review-design
description: >-
  Read-only reviewer of the technical design: checks the decision records, architecture, standards, environments and the security table against the product and the practices.
  Runs as a subagent and returns PASS or FAIL with findings. Run by paws-design when nobody technical is present (the user settings do not have `technical: true`),
  because then no technical person reads the design. Use when asked to review the design: "revisa el diseño técnico", "review the technical design". Never edits files.
---

# paws-review-design

Run as a read-only subagent with its own context, on the design phase before the person is asked to approve it. If the tool has no subagents, run it in the same session as a separate pass and say in the verdict that it was not independent.
Scope: `docs/product/product.md`, `docs/decisions/`, `docs/architecture.md`, `docs/coding-standards.md`, `docs/testing-standards.md`, `docs/security/requirements.md`, `.paws/environments.json`, `AGENTS.md`, `DEVIATIONS.md`, `PENDING.md` and `BLOCKS.md`.
Sources: `node .paws/bin/paws.mjs practices` and the profile (`.paws/profiles/<name>.json`).

Check, quoting `file:line` and the practice id for each finding:

1. Every significant choice (language, framework, database, authentication, payments, hosting, CI) has a decision record with at least two options, the consequences and `Decided-by`; none was made without one.
2. Each choice answers what the product form asks for (users, data, scale, platforms, languages, budget); a requirement without an answer, or a choice nobody asked for, is a finding.
3. The cost, the accounts and the risks that the person will be shown are real: recurring costs and every account only they can obtain have a `human` item, and a phase that needs one is in `BLOCKS.md`.
4. The active practices are satisfied. A departure without a `DEVIATIONS.md` row is a BLOCKER for a `MUST` and a WARNING for a `SHOULD`. When `technical` is not `true` in `node .paws/bin/paws.mjs user show` (the case in which this reviewer is run), a departure from a `SEC-nn` `MUST` that is new (in the diff against the base branch, by any route) is a BLOCKER whoever approved it (`RULES.md`, Practices).
5. `docs/security/requirements.md` has a row for every `Effort: always` requirement, each `planned` or `not-applicable` with a reason that holds.
6. The standards keep what the rules require: `quick` and `full` test levels with real commands, tests with every change, a health endpoint that reports the version.
7. Each environment has deploy, verify and rollback commands, and nothing in the design stores a secret in the repository.
8. The documents agree with each other: no decision contradicts the architecture or a standard, and a superseded decision is marked.
9. Mechanical checks are run (`node .paws/bin/paws.mjs check`, a search for keys and tokens in the documents), not eyeballed.

Return `PASS` or `FAIL`. A finding is a **BLOCKER** (a choice without a record, a security `MUST` departed from, a missing mandatory element) or a **WARNING** (a weak option comparison, a vague cost). Write each finding so it can be explained to a person who is not technical: what is wrong and what it means for the product, cost or risk.
If the review cannot run, return `FAIL` with a BLOCKER explaining why. Never edit files.
