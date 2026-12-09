---
name: paws-next
description: >-
  Decides the next piece of work and shows where the project stands. Read-only: it never writes or executes anything.
  Use when the session opens without a concrete request ("hola", "seguimos", "hello") or when the user asks "next", "qué sigue",
  "dónde quedé", "what is next", "en qué estamos". Do not run it unprompted when the user arrives with a concrete request.
---

# paws-next

Read: `PLAN.md`, `PENDING.md`, `BLOCKS.md` (`node .paws/bin/paws.mjs blocks`), `.paws/deployments.json`, `.paws/setup.json` (`mode`), `docs/product/product.md`, `git status`, the current branch, `node .paws/bin/paws.mjs overlap`; on a phase branch also `PENDING.md` of the base branch (`git show <ref>:PENDING.md`).
Write: nothing, ever.

Apply these rules in order and stop at the first that matches. Per work context: on a phase branch answer for that phase; on the base branch cover every active phase and what can start.

0. **An adoption is pending** (a branch `adopt/paws` not yet in the base branch): recommend continuing it with `paws-adopt` and stop.
   **A phase is not fully integrated** (`paws blocks` says so): waiting in `ask` mode, recommend integrating it; with an open pull request, say it waits for the merge. Then go on with the rules below for work that does not depend on it, and never recommend starting it again.
1. **Work in flight:** uncommitted changes, a task marked `[~]`, or a failed gate that has no open `blocked` item. Recommend resuming it.
2. **A pre-development phase is open** (`Kind` definition, design or planning): recommend continuing it with `paws-define`, `paws-design` or `paws-roadmap`. For a definition,
   show how complete the form is with `node .paws/bin/paws.mjs status` (sections confirmed or deferred, `mvp` modules detailed, what is missing before it can close) and what the next round should ask.
3. **The active phase has open tasks:** if a block reaches the phase, recommend closing it with what can ship; otherwise the next task, by dependency (`[after: ...]` tags, then file order); when several are ready and parallel work is on (`node .paws/bin/paws.mjs waves --phase <id>`, first wave), say they can run as a wave (`paws waves`).
4. **All tasks done, gate not passed:** recommend running tests and `paws-review-all`.
5. **Gate passed:** recommend `paws-close-phase`.
6. **A `planned` phase can start** (`paws blocks` lists it as ready): recommend starting it; a `Pending batch` phase only as building it or adding more pending items (it is not started on its own, also in `continuous` mode). Never recommend a phase that a block reaches, directly or through another.
7. **Nothing can start:** every remaining phase is blocked. Say in plain words what has to be resolved and what each block stops.
8. **No phases left:** give the delivery report (see `paws-close-phase`) and propose going through the pending items one at a time (`paws-process-pending`) or new phases with `paws-plan`.

Answer with exactly three parts (plus the process pointer when it applies):

- **Recommended action:** one, in plain words, with the skill that would run it (name the skill only to a technical person).
- **Alternatives:** a few short ones, if any.
- **Process:** when the user seems to have lost the thread ("cómo era esto", "how does this work"), run `paws-overview` instead of explaining the process again here.
- **Waiting on you:** the current blocks and what each one stops, `human` pending items that are ready (run the item's `Verify` when it is a command; otherwise ask), `blocked` items that could be retried, open items that have not moved for three closed phases,
  open pending items not yet gone through (`paws-process-pending`) and the batch phase if one is open, and done phases not released to every environment, plus releases made outside PAWS that are not recorded yet (use `paws-release-status`).

In `step` mode, wait for the user's confirmation, then run the matching skill. In `continuous` mode, once the user approved starting the implementation, keep advancing through the phases without
asking between them; stop only when blocks leave nothing that can start, before any publication, staging too (only the person starts one), or when all phases are done. Stop too when only an unstarted `Pending batch` is left.
