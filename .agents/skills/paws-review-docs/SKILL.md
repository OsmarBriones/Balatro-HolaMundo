---
name: paws-review-docs
description: >-
  Read-only reviewer: checks that the documentation matches the change. Runs as a subagent and returns PASS or FAIL with findings.
  Use when asked to review documentation, or through paws-review-all: "revisa la documentación", "review the docs".
  Never edits files.
---

# paws-review-docs

Run as a read-only subagent with its own context. Scope: the diff of the branch against the base branch (or, on the base branch,
the diff since the last release tag) plus the call sites it affects.

**Find the documents yourself.** List the Markdown and text documents of the project (`git ls-files`, leaving out dependencies, generated and vendored folders, and the files PAWS manages under `.paws/`, `.agents/` and `.claude/`) and the ones `AGENTS.md` and `README.md` point to. Search all of them, the untouched ones included, for what the diff changes (names, commands, versions, behavior, settings, file paths), not only the documents the diff touches or a list you were given. Checks that belong to one document (below) keep their own rules.

Check, quoting the rule and `file:line` for each finding:

1. Documentation that describes architecture, contracts, commands, setup or business rules matches the code after the change.
2. `AGENTS.md` commands are real and runnable; `README` and the docs do not contradict each other.
3. `PLAN.md`, `PENDING.md`, `DEVIATIONS.md` are consistent: run `node .paws/bin/paws.mjs check`; every pinned file or rejected skill has a deviation row and vice versa. Only practices can be departed from: a `DEVIATIONS.md` row of another kind, or a pinned file or rejected skill, that is new in the diff against the base branch is a BLOCKER.
4. Each task that changed a contract or user-visible behavior without a `[spec: ...]` tag is flagged.
5. Deferred work is recorded in `PENDING.md`, not only in chat or code comments.
6. Required profile documents exist and are current; the project's own `docs/review/docs.md`, if present, is applied.
7. The product form (`docs/product/product.md`), the decision records (`docs/decisions/`), the standards and the code agree with each other: a built feature matches its module,
   a decision that was superseded is marked, and no document still describes a choice that a later decision reversed.
8. The documents satisfy the active practices (`node .paws/bin/paws.mjs practices`); cite the id in each finding. A departure without a `Kind: practice` row in `DEVIATIONS.md` is a BLOCKER for a MUST and a WARNING for a SHOULD. With nobody technical present (`technical` is not `true` in `node .paws/bin/paws.mjs user show`), a departure from a `SEC-nn` MUST that is new (in the diff against the base branch, by any route) is a BLOCKER even when recorded.
9. Every `[hypothesis: ...]` tag has its review item and was not removed before the item was resolved; the production release phase waits for the items. With `legal.md` active, section 17 of the product form and the legal texts agree with the data the product actually handles.

Return `PASS` or `FAIL`; each finding is a **BLOCKER** (a documented statement is now false, a required document is missing or stale) or a
**WARNING** (wording, small gaps). If the review cannot run, return `FAIL` with a BLOCKER explaining why. Never edit files.
