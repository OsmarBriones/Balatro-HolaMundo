---
name: paws-review-all
description: >-
  Runs the reviewers (docs, code, tests and, when they apply, security and UX) as read-only subagents, consolidates one verdict and applies the mechanical fixes.
  Use before closing a phase or publishing, or when the user says "revisa todo", "corre las revisiones", "run all reviews",
  "review everything". Called by paws-close-phase and paws-publish.
---

# paws-review-all

1. **Pre-flight:** not on the base branch with nothing to review; working tree clean (otherwise commit first, never stash silently).
2. **Review:** launch `paws-review-docs`, `paws-review-code` and `paws-review-tests` as read-only subagents. If `node .paws/bin/paws.mjs practices` lists `SEC-` ids,
   also launch `paws-review-security`. If `project.hasUi` is true in `.paws/setup.json`, also launch `paws-review-ux`. Docs, code, security and UX can run in parallel; tests run last because fixes can change behavior.
   **Project reviewers and checks:** run `node .paws/bin/paws.mjs extensions` (on the base branch add `--base <last release tag>`), and again after fixes, since they can touch other paths. Launch each `run reviewer` as a read-only subagent with its file as instructions, under the same PASS or FAIL and BLOCKER or WARNING contract,
   and run each `run check` command: a failing command is a BLOCKER, and a reviewer or check that cannot run is a FAIL. They only add to the core reviewers; removing one from `.paws/setup.json` needs the person's yes.
3. **Fix:** apply fixes that are mechanical and unambiguous (stale doc statements, a missing test for clear behavior, a naming slip) in small
   logical commits (`docs(review): ...`, `refactor(review): ...`, `test(review): ...`). Do not fix product decisions:
   present them to the person with options and a recommendation. `[technical]` Architecture decisions follow `RULES.md`, Who decides. **Re-review rule:** after fixes, re-run, in the same session, the reviewer of every dimension where a BLOCKER was fixed;
   fixed or remaining warnings are listed without a re-run. Skipping the re-review of a fixed blocker is not allowed. At most `limits.reviewRounds` rounds (default 3).
4. **Verdict:**

```
review-all: PASS | FAIL
  docs  : PASS|FAIL  (<n> blockers, <n> warnings, <n> fixed, re-reviewed: yes|no|n/a)
  code  : PASS|FAIL  (<n> blockers, <n> warnings, <n> fixed, re-reviewed: yes|no|n/a)
  security: PASS|FAIL|n/a  (<n> blockers, <n> warnings, <n> fixed, re-reviewed: yes|no|n/a)
  ux    : PASS|FAIL|n/a  (<n> blockers, <n> warnings, <n> fixed; list what could not be checked)
  tests : PASS|FAIL  (full <passed>/<total> @ <commit>, re-reviewed: yes|no|n/a)
  <project reviewer or check>: PASS|FAIL  (one line each; omit when there is none)
Open BLOCKERS: <file:line and the decision needed>
Warnings: <list>
```

The tests reviewer receives the result of the last full run as input (command, counts, commit and the browser test output) and judges flaky steps. A `re-reviewed: no` for a dimension with a fixed blocker is a FAIL; the Gate says why any other re-review was skipped.
FAIL if any BLOCKER remains. Never claim PASS without having run the `full` tests in this session. Never weaken or delete tests.
