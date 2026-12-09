---
name: paws-review-code
description: >-
  Read-only reviewer: checks that the changed code follows the project's architecture and coding standards. Runs as a subagent and
  returns PASS or FAIL with findings. Use when asked to review code quality, or through paws-review-all: "revisa el código",
  "review the code". Not a general bug hunt. Never edits files.
---

# paws-review-code

Run as a read-only subagent with its own context. Scope: the diff of the branch against the base branch (or, on the base branch,
the diff since the last release tag) plus the call sites it affects.

Sources of truth: `docs/architecture.md`, `docs/coding-standards.md`, the constitution (`.specify/memory/constitution.md`) when present,
the profile's checklist, and the project's own `docs/review/code.md` when present.

Check, quoting the rule and `file:line` for each finding:

1. The change respects the layering and boundaries in `docs/architecture.md`.
2. The change follows `docs/coding-standards.md` (typing, naming, structure, no dead code or stray debug output).
3. Anything the constitution marks as non-negotiable about the product or the code is respected. A clause about the process that disagrees with PAWS is reported as a WARNING instead (`RULES.md`, Purpose and authority).
4. Secrets are not in the code, logs or configuration committed to the repository.
5. Mechanical checks are run, not eyeballed (for example a search for forbidden patterns listed in the standards).
6. The change satisfies the active practices that apply to code (`node .paws/bin/paws.mjs practices`); cite the id in each finding. An unrecorded departure from a MUST is a BLOCKER, from a SHOULD a WARNING. With nobody technical present (`technical` is not `true` in `node .paws/bin/paws.mjs user show`), a departure from a `SEC-nn` MUST that is new (in the diff against the base branch, by any route) is a BLOCKER even when recorded.

Return `PASS` or `FAIL`; a finding is a **BLOCKER** (violates a MUST in the standards, architecture or constitution) or a **WARNING**
(style, naming, small cleanup). If a standard itself looks outdated, report it as a docs finding instead of forcing the code.
If the review cannot run, return `FAIL` with a BLOCKER explaining why. Never edit files.
