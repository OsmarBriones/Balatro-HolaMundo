---
name: paws-review-tests
description: >-
  Read-only reviewer: checks that tests exist for the change, pass, and follow the testing standards. Runs as a subagent and returns
  PASS or FAIL with findings. Use when asked to review tests, or through paws-review-all: "revisa las pruebas", "review the tests".
  Never edits files; it only runs the test commands.
---

# paws-review-tests

Run as a read-only subagent with its own context. It runs last in `paws-review-all` because fixes can change behavior.
Scope: the diff of the branch against the base branch (or, on the base branch, the diff since the last release tag).

Sources: `docs/testing-standards.md`, the profile's test levels, the project's own `docs/review/tests.md` when present.

Check, quoting the rule and `file:line` for each finding:

1. Every behavior change has a test written with it; every bug fix has a test that fails without the fix.
2. A task tagged `[tests: n/a — reason]` really falls under an exception (pure refactor with existing tests passing, documentation or
   configuration only, assets validated by a pipeline check); object to a weak reason.
3. Tests are deterministic and independent; no skipped, weakened or deleted tests.
4. Run the `quick` and `full` commands from `AGENTS.md` and report the result with the commit hash. `paws-review-all` also passes you the result of its last full run (command, counts, commit, browser test output).
5. Judge flaky steps in that output and in the changed tests: waits must be on state and not on time, retries must not hide failures, selectors must be stable.

Return `PASS` or `FAIL`; a finding is a **BLOCKER** (missing or failing tests, violated standard) or a **WARNING**. If the commands
cannot run (missing tool, no tests configured), return `FAIL` with a BLOCKER explaining why; never pass silently. Never edit files.
