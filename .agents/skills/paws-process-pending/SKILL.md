---
name: paws-process-pending
description: >-
  Works through the pending list one item at a time, most urgent first: checks it still holds, has `paws-analyze` analyze it, lets the person decide and gathers what is approved into one batch phase they can build whenever they choose.
  Use when the user wants to go through the pending items or review the ideas: "revisemos los pendientes", "vamos de uno en uno con los pendientes", "analiza los pendientes", "convierte las ideas en fases",
  "go through the pending items", "analyze the pending ideas", "turn the ideas into phases". Not for analyzing one request (paws-analyze, also used for explicit orders by paws-plan) and not for just listing them (paws-pending).
---

# paws-process-pending

Spec: `.paws/core/DEFINITION.md` section 8. Read `PENDING.md`, `BLOCKS.md` and `PLAN.md`. Nothing is kept only in the conversation: the state is those files and the decision records, so a new session takes the next open item. Writes to `PENDING.md` and `BLOCKS.md` go through `paws-pending`, to `PLAN.md` through `paws-plan`.

**Which items.** Every open item except `human` ones, which are listed first with their steps and are not analyzed. A `blocked` item enters when there is a new way to solve it or the person asks. An item that has `Reviewed:` (deferred before) is skipped until the person asks to go over the deferred ones.
Before the first delivery, what changes the product goes to `paws-define` and the ideas for modules outside the MVP wait.

**Where.** Run the loop on the base branch (commit any work of yours in flight on its phase branch first; if it cannot be committed, or another agent works in this folder, use `git worktree add` for the base branch and never switch this checkout). `git fetch` and bring the base up to date, and record only in `PENDING.md`, `PLAN.md`, `BLOCKS.md`, `docs/decisions/` and `docs/research/` (`RULES.md`, Git).
The above is for `auto` without `ciRequired`. Otherwise nothing is recorded on the local base: work on a branch `phase/records-<date>` created from it (one whose records the base does not have yet is continued; after a squash merge start a new one), commit and push each record there, and when the loop stops, or before building,
integrate that branch as the mode says (`paws-close-phase`, Integration modes). Until it is integrated the batch phase cannot start; say so.
Also read `PENDING.md` and `PLAN.md` on every unmerged `phase/` branch, local and remote (`git show <ref>:<file>`): skip what is `promoted` or `dropped` there and take new ids after the highest used anywhere.

**Order.** `now`, then `soon`, then `later`. Inside a priority: what blocks a phase, then `debt`, then `blocked`, then ideas, oldest first. The person may name another item at any time. Say once how many are left.

**The loop, one item at a time.**

1. **Does it still hold?** Part or all of it may already be done. Check the code and the documents; if so, propose dropping or trimming it.
2. **Analyze it** with `paws-analyze` in its item mode: the problem, a better way, what it touches, effort and risks, and a recommended verdict in terms of the product, cost and risk, with no jargon: `do`, `do differently`, `defer` or `drop`.
3. **The person decides.** Their answer is the verdict.
4. **Record at once** what they decided:
   - `do` / `do differently`: tasks in the batch phase (below), or a phase of its own; the item becomes `promoted` (`pending promote --id --task`, after the `After` of any blocked phase is raised: it removes the block). A retried `blocked` item names the saved commit of its `Tried` in the task.
   - `defer`: `pending defer --id` leaves it open with `Reviewed: <date>`, and a lower `Priority` only if they agree.
   - `drop`: `pending drop --id --reason`.
   An item that has a block in `BLOCKS.md` never joins the batch: with work left it gets a phase of its own, which goes into the `After` of the blocked phases; then, or when it is dropped, its entry is removed (`RULES.md`, Blocks and unfinished work).
   `paws-analyze` writes a decision record only when there were real alternatives or the change affects how the project works. For ideas only: set `Analysis: done` with `Decision:`, or `Analysis: skipped` with the reason in the notes when no record was needed.
   Run `node .paws/bin/paws.mjs check`, commit and push at once (to the base branch or the records branch, see Where; never force; if the push is refused for being behind, `git pull --rebase` the commits not pushed yet and check again).
5. **Offer the two ways on:** the next item, or building the batch phase now. The loop also ends when no item is left.

**The batch phase.** One open at a time: the `planned` phase whose `Goal` starts with `Pending batch` and has no branch `phase/<id>-*`, local or remote (the base still says `planned` while it is being built). `paws-plan` creates it with the first approved item (`Kind: build`) and adds the tasks of each next one. Once it is `active` nothing is added: the next approval starts a new batch.
An item too large or too risky to share a phase, one that other work must wait for, or one that would block the whole batch gets a phase of its own; say why.

**When the person chooses to build**, or the list is done, show what the batch holds and hand off to `paws-work`, which activates it. The batch is never started otherwise, also in `continuous` mode.

Analysis phases (`Kind: analysis`) stay valid for research that is itself the work and for those from earlier versions: each `[analysis]` task still ends in a decision record, is marked `[x]` and the phase closes with `paws-close-phase`; what they approve joins the batch. An explicit order never goes through this list: `paws-plan` sends it through `paws-analyze` in its order mode and writes the phase or task.
