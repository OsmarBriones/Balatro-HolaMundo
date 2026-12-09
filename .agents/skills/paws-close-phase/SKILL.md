---
name: paws-close-phase
description: >-
  Verifies the gate of a phase, closes it and integrates its branch into the base branch as the project's integration mode says
  (never forcing). Does not publish. Use when all tasks of a phase are done or dropped, or when the user says "cierra la fase", "integra",
  "close the phase", "merge this phase". Not for releasing to staging or production (paws-publish).
---

# paws-close-phase

A phase that is already closed and waiting for integration (`node .paws/bin/paws.mjs blocks` lists it as waiting) is resumed at step 9.

1. **Preconditions:** every task of the phase is `[x]` or `[-]`; `After` phases are `done`; the working tree is clean. Fetch and read the blocks as `RULES.md`, Blocks and unfinished work, says.
2. **Verify** (order that avoids the verification loop: verify, record, push, CI, integrate): run the `full` test suite and `paws-review-all`. Record the **verified commit** (`git rev-parse HEAD`).
   A phase that changes only bookkeeping files (the list in step 8) is verified with `node .paws/bin/paws.mjs check`.
   If a BLOCKER remains after the review rounds limit (`limits.reviewRounds`, default 3), report what it affects; with a technical person, ask how to solve it. If it stays unsolved, what it affects cannot ship: handle it as `RULES.md`, Blocks and unfinished work, says, and verify again what remains. A definition, design or planning phase stays `active` instead.
3. **Security walk:** if `security.md` is active, walk the OWASP Top 10 against the phase, update `docs/security/requirements.md` and note the result in `Gate`.
4. **Spec check:** every `[x]` task tagged `[spec: ...]` has a converged spec (`speckit-converge`). Requirements that belong to moved tasks are left out and named in their pending item and in `Gate`.
5. **Boards:** list in `Gate` the `[screen]` tasks without a board (the warnings of `node .paws/bin/paws.mjs check`) so the gap is acknowledged.
6. **Leftovers:** anything cut or needing a person is already in `PENDING.md`, linked to its origin task, and `BLOCKS.md` lists every phase that needs the missing work. Remove this phase from every block through `paws-pending`.
7. **Record:** run `node .paws/bin/paws.mjs plan close --phase <F> --commit <verified commit> --gate "<result>"` (with what moved to Pending and which part of `Exit` is not met) in `PLAN.md`, in a docs-only commit; the command refuses open tasks. Phases of `Kind` definition, design and planning close with the
   user's explicit approval (their own skill asks for it) and `paws check` enforces what they must have produced.
8. **Push and CI:** push the phase branch, wait for CI and report the run you waited for (id and result). A later difference only in `PLAN.md`, `PENDING.md`, `BLOCKS.md`, `DEVIATIONS.md`, `docs/friction/**`, `docs/method-proposals.md` or `.paws/**` needs no new verification.
8b. **Introspect.** Launch `paws-introspect` as a read-only subagent for this phase. Record what it returns: the project findings with `paws pending add --here` and the method findings with `paws proposal add`; commit them on the phase branch before integrating. Read the user settings (`node .paws/bin/paws.mjs user show`; if `developer` is not set, run `paws-user`): only with `developer: true`, show each new proposal's text (`paws proposal send --id MP-n --repo <PAWS repository>`) and send it with `--yes` after the person's yes; otherwise nobody is asked.
9. **Integrate:** as the project's integration mode says (`node .paws/bin/paws.mjs extensions` shows it; Integration modes below). With `pull-request`, follow that section instead of this step and step 10. With `ask`, ask first, in plain words; on a no or no answer keep the branch and report the phase as closed but not integrated. Then
   `node .paws/bin/paws.mjs integration-lock acquire --phase <id> --agent <you>`. If the lock is held, wait.
   Fetch and merge the base branch into the phase branch (a merge, never a rebase: a pushed branch is not rewritten); if it brought new commits, repeat step 2 (skip it only if HEAD equals the verified commit or
   differs only in `PLAN.md`, `PENDING.md`, `BLOCKS.md`, `DEVIATIONS.md`, `docs/friction/**`, `docs/method-proposals.md`, `.paws/**`). If the merge brings a block that lists this phase, first remove the phase from it through `paws-pending` and commit, then repeat step 2 and record the new verified commit; what fails follows `RULES.md`, Blocks and unfinished work. Then, with a remote, push the phase branch and then the commit to the base branch (`git push origin HEAD:<base>`, never force) and only then update the local base with `git fetch` and `git merge --ff-only origin/<base>`, so a refused push leaves nothing behind; without a remote, `git merge --ff-only` into the base branch. With `ciRequired`, the commit passes its gate branch first. If a condition stops the integration (`RULES.md`, Purpose and authority), release the lock, keep the branch, and report the phase as closed but not integrated.
10. **Release:** release the integration lock, remove its worktree and delete the branches the base branch now holds completely, local and remote, without asking: `node .paws/bin/paws.mjs branches --prune` (the first time, show the list `branches` prints; it never touches `blocked/*`, branches PAWS did not create or work the base lacks).
11. **Report:** what closed, what was deferred and where it is recorded. Done does not mean released: mention `paws-release-status`.
   **Offer to try it** (in `step` mode after each phase; in `continuous` mode only in the delivery report, so the advance is not interrupted). When `environments.local.run` exists in `.paws/environments.json` and the phase changed something the person can see or use, ask in plain words whether they want to try it on their computer; on a yes run `paws-run` and give them the link (and the address for other devices when it prints one). Then ask whether they want to publish it (`paws-publish`); never publish without that yes. A plain yes means staging.
   When this was the last phase (or, in `step` mode, the current one), give the **delivery report**: what was built, pending items by type (waiting for the user, blocked, ideas, debt),
   what is not released, and ask how the user wants to continue (new phases, going through the pending items one at a time with `paws-process-pending`, publish).

## Integration modes

`integration` in `.paws/setup.json`; nothing configured is `auto`. The same rules apply to the branch of `paws-adopt` (`adopt` as the id) and to a records branch (`phase/records-<date>`, from `paws-process-pending` or `paws pending`).
For a records branch `records` is the id, and the work is done in a temporary `git worktree` of it, never by switching a checkout someone else uses; without a remote it waits until the base checkout is free.
A phase that is closed and not integrated keeps its branch; push the branch so other machines see it. Nothing that depends on it starts, and it is not started again (`paws blocks` lists it).

- **`auto`:** integrate without asking. **`ask`:** do everything else, then integrate only with the person's yes.
- **`ciRequired`** (the base branch requires a check on the exact commit): after that merge and its verification, `git push origin HEAD:refs/heads/gate/<id>-<short sha>` and wait for CI on that commit.
  Green: fetch; if the base branch moved, delete the gate branch, merge it, verify and use a new gate branch (never force). Otherwise integrate that same commit and delete the gate branch.
  A failing run is a failed gate: delete the gate branch, release the lock, set the phase back to `active`, commit and push that, and fix it. These gate branches are temporary and only this flow creates them.
  Setting `ciRequired` includes making the CI run on `gate/**` branches, in the same change. If no run starts and that cannot be added, release the lock and record a `blocked` item. Never weaken or bypass the protection.
- **`pull-request`:** take no lock. `git fetch` and `git merge origin/<base>` into the phase branch (a merge, so nothing pushed is rewritten); new commits repeat step 2, and a new block that names this phase is handled as in step 9. Push and open the pull request (`gh pr create`; without it, a `human` item with the steps).
  A person or the host merges it: never merge it yourself and never enable auto-merge. Report the phase as closed and waiting for the merge. Changes asked in the review are new commits followed by step 2.
  Once the base branch shows the phase `done`, update the local base and run `node .paws/bin/paws.mjs branches --prune`; a branch it keeps (a squash merge cannot be told from unmerged work) is left and said so.
- A push refused because the base branch moved: merge it and repeat step 9. If the host refuses it by a protection rule, never bypass it: release the lock, set what fits on the phase branch (`paws setup --change ciRequired --value true`, or `integration --value pull-request`), commit it and follow that mode. A mode that asks less than the current one needs the person's yes.

Run `node .paws/bin/paws.mjs check` before and after. The commits, pushes and the integration of these steps are routine: never ask for them (`RULES.md`, Who decides), except what `ask` mode or a missing authorization line asks. Never force-push, never skip hooks.
