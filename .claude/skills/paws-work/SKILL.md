---
name: paws-work
description: >-
  Executes one task of the active phase end to end: activates the phase, works in a worktree of its own when another phase is active, writes the spec when needed, writes tests,
  implements, updates docs, runs the quick tests, commits and marks the task. Use when the user confirms a recommendation or says
  "hazlo", "implementa", "dale", "continúa", "do it", "implement this", or names a task. Not for classifying new requests (paws-plan)
  and not for closing the phase (paws-close-phase).
---

# paws-work

1. **Pick the task:** the one the user named or `paws-next` recommended. Fetch and check the blocks (`RULES.md`, Blocks and unfinished work): an active phase that a block reaches closes with what can ship. Read its phase in `PLAN.md`. Tasks of the definition, design and planning phases belong to
   `paws-define`, `paws-design` and `paws-roadmap`; `[analysis]` tasks to `paws-process-pending` (the paragraph on analysis phases).
2. **Activate the phase** if it is `planned`: every `After` phase is `done` and `node .paws/bin/paws.mjs blocks` lists it as ready (`RULES.md`, Blocks and unfinished work). Create the branch `phase/<id>-<slug>` (or a worktree) from the up-to-date base branch, never from another phase branch,
   run `node .paws/bin/paws.mjs plan activate --phase <F> --branch <branch> --owner <agent>` (it refuses a phase whose `After` is not done). Push the new branch at once, so that the pending loop and other machines see that the phase is taken.
3. **Isolate and look.** Run `node .paws/bin/paws.mjs worktree needed --phase <id>`: when another phase is active, create a worktree for this phase (`worktree add --branch <phase branch>`) and work there with `--dir`. Run `node .paws/bin/paws.mjs overlap`: it lists the files other phases changed that you also change. It informs and refuses nothing; tell the person and, if the other phase can be integrated first, say so.
   For a `[screen]` task without an approved `[board: ...]`, design the board first (`RULES.md`, UI design) and ask the user to approve it; only if they ask to proceed without it, record `[board: none -> P-nnn]` with a pending item through `paws-pending`.
4. **Context:** read `AGENTS.md`, `docs/architecture.md`, `docs/coding-standards.md`, `docs/testing-standards.md`, the spec of the task if it has one, and
   `docs/definition-of-done.md` if present. UI tasks follow `docs/design/`; a screen that is not in the design goes through the design tool first (`RULES.md`, UI design).
   Read the active practices (`node .paws/bin/paws.mjs practices`) and follow those that touch the task; cite their ids in the spec, tests and commit when relevant. A departure goes through the user and `DEVIATIONS.md` (`RULES.md`, Practices).
   When the task implements a requirement of `docs/security/requirements.md`, update its row (`met` with Evidence) in the same commit.
5. **Spec:** decide yourself whether the task needs a Spec Kit spec (adds or changes user-visible behavior, a contract or the data model:
   yes; very small changes, fixes, refactors, chores: no). For phases that already have specs from planning, use them. Otherwise run the `speckit-*` pipeline and tag the task `[spec: NNN-name]`.
   Its questions about the product go to the person; `[technical]` ones, like the design choices of the implementation, follow `RULES.md`, Who decides.
6. **Check what else is affected,** before a bug fix or a change that is not trivial: find what else uses what you will touch (call sites, shared code, other copies of the same logic) and whether the fix belongs in a shared place. Decide it yourself, without technical questions; mention it only when the product changes. Write no document and ask no approval for it, and never widen the task: record whatever else you find through `paws-pending`.
7. **Implement with tests:** write the tests with the change (a bug fix needs a test that fails without the fix). If new tests do not apply,
   tag the task `[tests: n/a — reason]`. Update, in the same task, every document the change makes out of date, asked for or not (`RULES.md`, How work is organized).
8. **Verify:** run the `quick` tests (command in `AGENTS.md`). Fix failures; after the retry limit in `.paws/setup.json`
   (`limits.testFixAttempts`, default 5) the task cannot be finished (below).
9. **Commit** on the phase branch in logical commits; push when the `full` suite passes, without asking. Mark the task with `node .paws/bin/paws.mjs plan task --task <id> --status done` (`progress` while working).

**When a task cannot be finished** (it keeps failing, or the rest of it needs a person), follow `RULES.md`, Blocks and unfinished work, without asking. The item is `blocked` (`Tried`: what was attempted, the last error, the reference branch and the saved commit) or `human`
(`Unblock`, `Verify` and steps). When only part of a task needs a person, re-scope the task to what you can verify and move the rest. Say in plain words what it affects.

**Several tasks at once.** Run `node .paws/bin/paws.mjs waves --phase <id>`: the tasks of a wave declared `[after: none]` or with their needs done can run together, up to `agents.maxParallel` (3 by default; parallel work off means waves of one). When your tool has subagents and a wave has more than one task:
1. Give each task to a subagent in a worktree of its own, next to the project folder (`git worktree add -b task/<task id> <path> <phase branch>`; the `task/` name keeps `paws overlap` from reading it as another phase). It follows steps 4 to 9 for its task, commits there, and never edits `PLAN.md`, `PENDING.md`, `BLOCKS.md` or another record: it reports what it did, what failed and the items it found.
2. Join the task branches into the phase branch one at a time, run the `quick` tests after each, resolve conflicts yourself, and run the `full` suite before the next wave. Then tick the tasks and write whatever the subagents reported.
3. A task that fails or needs a person becomes a block or an item; only the tasks that depend on it wait.
Without subagents, or with one task in the wave, work in sequence as above.

When every task is done or moved, hand off to `paws-close-phase`.
